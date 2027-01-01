"""HA-Nest-Panel administration and opt-in LAN screen listener."""
import hashlib
import hmac
import math
import json
import os
import re
import secrets
import urllib.request
from datetime import datetime, timedelta, timezone
from time import monotonic, sleep
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import NamedTemporaryFile
from threading import Lock, Thread
from urllib.parse import parse_qs, urlencode, urlsplit

from lan_screen import ScreenHandler, ScreenSessions
from cast_watchdog import QuietHours, Watch, RestartButton, button_stamp, STALE_AFTER
from quiet_cast import quiet_cast

from ipaddress import IPv4Address, IPv4Network

from panel_profiles import BUTTON_DOMAINS, TOGGLE_DOMAINS, PANEL_ID, clean_panels, compact_history, display_payload, tile_entities, light_group_status, level_for, dimmable_group_members, THEMES, clean_text

from ui_locale import LANGUAGES, html_asset

ROOT = Path(__file__).resolve().parent
OPTIONS = Path("/data/options.json")
SETTINGS = Path("/data/panel.json")
PROFILES = Path("/data/panels.json")
CAST_SETTINGS = Path("/data/cast-settings.json")
OFF_LIGHTS = Path("/data/lights-off.json")
NIGHT_SETTINGS = Path("/data/godnat.json")
LANGUAGE_SETTINGS = Path("/data/language.json")
AUTOMATION = re.compile(r"automation\.[a-z0-9_]+")
HISTORY_CACHE = {}
HISTORY_LOCK = Lock()
PROFILE_LOCK = Lock()
INGRESS_IP = "172.30.32.2"
CSRF = secrets.token_urlsafe(32)
ENTITY = re.compile(r"(sensor|binary_sensor|light|fan|climate|cover|media_player|weather|switch|input_boolean|button|input_button)\.[a-z0-9_]+")
CONTROL = {"light", "fan"}
SCREENS = ScreenSessions()
SCREEN_PORT = 8100
CAST_LOCK = Lock()
CAST_WATCHES = {}
CAST_BUTTONS = {}
CAST_BUTTON_ENTITY = re.compile(r"input_button\.[a-z0-9_]+")
PRIVATE_LAN = tuple(IPv4Network(net) for net in ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16"))
CAST_ENTITIES = "{{ integration_entities('cast') | list | to_json }}"
CAST_PLAYER = re.compile(r"media_player\.[a-z0-9_]+")
DASHCAST_APP_ID = "84912283"
CAST_BACKDROP_APP_ID = "E8C28D3C"

def dashcast_open(row):
    return (isinstance(row, dict) and row.get("state") in ("idle", "on", "playing", "paused", "buffering")
            and (row.get("attributes") or {}).get("app_id") == DASHCAST_APP_ID)

def free_dashcast(device):
    # Recheck the exact Cast entity immediately before quitting its receiver.
    row = ha("states/" + device)
    if not dashcast_open(row):
        return False
    ha("services/media_player/turn_off", {"entity_id":device})
    for _ in range(8):
        sleep(0.35)
        row = ha("states/" + device)
        if not isinstance(row, dict):
            return False
        if not dashcast_open(row):
            attrs = row.get("attributes") or {}
            return row.get("state") in ("idle", "off") and attrs.get("app_id") in (None, "", CAST_BACKDROP_APP_ID)
    return False

def screen_address(value):
    if not isinstance(value, str) or not re.fullmatch(r"[0-9.]{7,15}:[1-9][0-9]{0,4}", value):
        raise ValueError("Invalid local display address")
    host, port = value.split(":")
    host = IPv4Address(host)
    if int(port) > 65535 or not any(host in network for network in PRIVATE_LAN):
        raise ValueError("Invalid local display address")
    return f"{host}:{port}"

def cast_devices():
    services = ha("services")
    ready = any(isinstance(row, dict) and row.get("domain") == "dash_cast"
                and "load_url" in row.get("services", {}) for row in services)
    if not ready:
        return None
    ids = ha("template", {"template": CAST_ENTITIES})
    if not isinstance(ids, list):
        raise ValueError("Unexpected Cast entity list")
    states = available()
    devices = {}
    for entity in ids:
        if not isinstance(entity, str) or not CAST_PLAYER.fullmatch(entity) or entity not in states:
            continue
        row = states[entity]
        if (row.get("attributes") or {}).get("device_class") in ("speaker", "receiver"):
            continue
        replacing = dashcast_open(row)
        devices[entity] = {"id": entity, "name": label(row, entity),
                           "ready": row.get("state") in ("idle", "off") and not replacing,
                           **({"replaceable":True} if replacing else {})}
    return devices


def send_cast(device, address, force, key, attempt):
    ha("services/dash_cast/load_url", {"entity_id": device, "force": force,
        "url": f"http://{address}/display.html?attempt={attempt}#screen={key}"})

def send_with_sound_option(panel, device, address, force, key, attempt, quiet_sound):
    if not quiet_sound:
        send_cast(device, address, force, key, attempt)
        return "unchanged"
    stamp = SCREENS.clock()

    def received_after_start():
        state = SCREENS.cast_watch(panel, attempt)
        return state is not None and state[1] is not None and state[1] >= stamp

    return quiet_cast(ha, device, lambda: send_cast(device, address, force, key, attempt),
                      sleep, received_after_start)

def restart_buttons_once(now):
    if not CAST_LOCK.acquire(blocking=False):
        return
    try:
        if not lan_enabled():
            CAST_BUTTONS.clear()
            return
        for device, binding in list(CAST_BUTTONS.items()):
            session = SCREENS.cast_watch(binding.panel, binding.attempt)
            if session is None:
                del CAST_BUTTONS[device]
                continue
            stamp = button_stamp(ha("states/" + binding.entity))
            if not binding.consume(stamp):
                continue
            if binding.quiet and binding.quiet.includes(now):
                continue
            target = (cast_devices() or {}).get(device, {})
            with PROFILE_LOCK:
                session = SCREENS.cast_watch(binding.panel, binding.attempt)
                if session is None or session[1] is None:
                    continue
                if not target.get("ready"):
                    # Replace only a known DashCast receiver with a recent receipt for this exact session.
                    if not target.get("replaceable") or SCREENS.clock() - session[1] >= STALE_AFTER or not free_dashcast(device):
                        continue
                send_with_sound_option(binding.panel, device, binding.address, binding.force,
                                       session[0], binding.attempt, binding.quiet_sound)
    finally:
        CAST_LOCK.release()

def watch_casts_once(now):
    if not CAST_LOCK.acquire(blocking=False):
        return
    try:
        if not lan_enabled():
            CAST_WATCHES.clear()
            return
        devices = None
        for device, watch in list(CAST_WATCHES.items()):
            state = SCREENS.cast_watch(watch.panel, watch.attempt)
            if state is None:
                del CAST_WATCHES[device]
                continue
            if not watch.can_recast(state[1], SCREENS.clock(), now):
                continue
            if devices is None:
                devices = cast_devices() or {}
            target = devices.get(device, {})
            replacing = not target.get("ready") and watch.replace_stalled and target.get("replaceable")
            if not target.get("ready") and not replacing:
                watch.outcome = "busy"
                continue
            with PROFILE_LOCK:
                # A stop, panel edit or a new receipt may have arrived during the HA lookup.
                state = SCREENS.cast_watch(watch.panel, watch.attempt)
                if state is not None and watch.can_recast(state[1], SCREENS.clock(), datetime.now(timezone.utc)):
                    # One attempt per interruption, including uncertain service results.
                    watch.recovered_after = SCREENS.clock()
                    watch.outcome = "retry-failed"
                    try:
                        if replacing and not free_dashcast(device):
                            continue
                        if watch.quiet.includes(datetime.now(timezone.utc)):
                            continue
                        watch.outcome = "retrying"
                        if watch.quiet_sound:
                            sound = send_with_sound_option(watch.panel, device, watch.address,
                                                           watch.force, state[0], watch.attempt, True)
                            if sound == "unconfirmed":
                                print("Cast: could not confirm volume after reconnecting", flush=True)
                        else:
                            send_cast(device, watch.address, watch.force, state[0], watch.attempt)
                    except (OSError, ValueError, RuntimeError):
                        watch.outcome = "retry-failed"
    finally:
        CAST_LOCK.release()

def watchdog_status(panel):
    for watch in tuple(CAST_WATCHES.values()):
        if watch.panel == panel:
            state = SCREENS.cast_watch(panel, watch.attempt)
            if state is not None:
                return watch.report(state[1], SCREENS.clock(), datetime.now(timezone.utc))
    return "disabled"

def watch_casts():
    while True:
        sleep(15)
        now = datetime.now(timezone.utc)
        for check in (restart_buttons_once,watch_casts_once):
            try:
                check(now)
            except (OSError, ValueError, RuntimeError):
                pass

def lan_enabled():
    return read_json(OPTIONS).get("lan_display") is True

def ha_light_group(entity, row):
    members=(row.get("attributes") or {}).get("entity_id")
    return (entity.startswith("light.") and isinstance(members,list) and bool(members)
            and all(isinstance(item,str) and item.startswith("light.") and ENTITY.fullmatch(item) for item in members))

def numeric_sensor(entity, row):
    try:
        return entity.startswith("sensor.") and math.isfinite(float(row.get("state")))
    except (ValueError, TypeError):
        return False

def off_settings():
    settings = read_json(OFF_LIGHTS)
    return {p: ids for p, ids in settings.items() if PANEL_ID.fullmatch(p)
            and isinstance(ids, list) and len(ids) <= 48
            and all(isinstance(e, str) and e.startswith("light.") and ENTITY.fullmatch(e) for e in ids)}

def night_ids(ids, prefix):
    if (not isinstance(ids,list) or len(ids)>48 or any(not isinstance(e,str) or not e.startswith(prefix)
                                                       or not ENTITY.fullmatch(e) for e in ids)):
        raise ValueError("Invalid Godnat entities")
    return list(dict.fromkeys(ids))

def clean_night(plan):
    common = {"mode","note","theme","sensors"}
    mode = plan.get("mode") if isinstance(plan,dict) else None
    if mode not in ("lights","custom","automation","notice"):
        raise ValueError("Invalid Godnat mode")
    extra = {"automation","name"} if mode == "automation" else {"light_ids"} if mode == "custom" else set()
    if not extra <= plan.keys() <= common | extra:
        raise ValueError("Invalid Godnat fields")
    clean = {"mode":mode}
    if mode == "custom":
        clean["light_ids"] = night_ids(plan["light_ids"],"light.")
        if not clean["light_ids"]:
            raise ValueError("No Godnat lights")
    if mode == "automation":
        if not isinstance(plan["automation"],str) or not AUTOMATION.fullmatch(plan["automation"]):
            raise ValueError("Invalid Godnat automation")
        clean.update(automation=plan["automation"],name=clean_text(plan["name"],120))
    note = plan.get("note","")
    if not isinstance(note, str):
        raise ValueError("Invalid Godnat message")
    note = note.replace("\r\n", "\n").strip()
    if len(note)>240 or note.count("\n")>4 or any((ord(char)<32 and char!="\n") or ord(char)==127 for char in note):
        raise ValueError("Invalid Godnat message")
    theme = plan.get("theme","")
    sensors = night_ids(plan.get("sensors",[]),"binary_sensor.")
    if theme and theme not in THEMES:
        raise ValueError("Invalid Godnat theme")
    if note:
        clean["note"]=note
    if theme:
        clean["theme"]=theme
    if sensors:
        clean["sensors"]=sensors
    return clean

def night_settings():
    settings = {}
    for panel, raw in read_json(NIGHT_SETTINGS).items():
        if PANEL_ID.fullmatch(panel):
            try:
                settings[panel]=clean_night(raw)
            except ValueError:
                continue
    return settings

def night_choices():
    return [{"id":row["entity_id"], "name":label(row,row["entity_id"])}
            for row in ha("states") if isinstance(row,dict) and isinstance(row.get("entity_id"),str)
            and AUTOMATION.fullmatch(row["entity_id"])]

def perform_night(panel_id, claim):
    plan = night_settings().get(panel_id)
    if not plan or not any(p["id"] == panel_id for p in stored_panels()):
        return 403, 0
    if plan["mode"] == "lights":
        return perform_lights_off(panel_id, claim)
    if plan["mode"] in ("custom","notice"):
        if not claim():
            return 429, 0
        ids = plan.get("light_ids",[])
        if ids:
            ha("services/light/turn_off", {"entity_id":ids})
        return 200,len(ids)
    entity = plan["automation"]
    current = ha("states/" + entity)
    if not isinstance(current,dict) or current.get("state") != "on":
        return 409, 0
    if not claim():
        return 429, 0
    ha("services/automation/trigger", {"entity_id":entity, "skip_condition":False})
    return 200, 1

def display_for(panel_id, *, controls=False):
    panel = next((p for p in stored_panels() if p["id"] == panel_id), None)
    if panel is None:
        return None
    ids = off_settings().get(panel_id, []) if controls else []
    current = available()
    result = render_profile(panel, screen_label, controls=controls, current=current)
    if ids:
        result["lightsOff"] = [screen_label(current.get(e,{}), e) for e in ids]
    plan = night_settings().get(panel_id) if controls else None
    if plan and (plan["mode"]!="lights" or ids):
        mode=plan["mode"]
        names = [plan["name"]] if mode=="automation" else result.get("lightsOff",[]) if mode=="lights" else [
            screen_label(current.get(e,{}),e) for e in plan.get("light_ids",[])]
        statuses=[{"name":screen_label(current.get(e,{}),e),
                   "state":"open" if current.get(e,{}).get("state")=="on" else "unknown"}
                  for e in plan.get("sensors",[]) if current.get(e,{}).get("state")!="off"]
        result["night"]={"mode":mode,"names":names,**{key:plan[key] for key in ("note","theme") if key in plan},
                         **({"contacts":statuses} if plan.get("sensors") else {})}
    return result

def perform_lights_off(panel_id, claim):
    ids = off_settings().get(panel_id, [])
    if not ids or not any(p["id"] == panel_id for p in stored_panels()):
        return 403, 0
    if not claim():
        return 429, 0
    ha("services/light/turn_off", {"entity_id": ids})
    return 200, len(ids)

def read_toggle(panel_id, slot):
    panel = next((p for p in stored_panels() if p["id"] == panel_id), None)
    if panel is None or slot >= len(panel["tiles"]):
        return None
    tile = panel["tiles"][slot]
    if tile.get("kind") == "light_group":
        return light_group_status(tile, available())[0]
    if tile.get("kind") != "toggle":
        return None
    entity = tile["entity_id"]
    row = ha("states/" + entity)
    state = row.get("state") if isinstance(row, dict) else None
    return state if state in ("on", "off", "unavailable") else "unknown"

def perform_action(panel_id, slot, action, claim):
    panel = next((p for p in stored_panels() if p["id"] == panel_id), None)
    if panel is None or slot >= len(panel["tiles"]):
        return 403
    tile = panel["tiles"][slot]
    kind = tile.get("kind")
    if kind == "light_group" and tile["entity_ids"] and action in ("turn_on", "turn_off"):
        if not claim():
            return 429
        domains = {entity.split(".",1)[0] for entity in tile["entity_ids"]}
        if not domains <= {"light", "switch"}:
            return 403
        domain = next(iter(domains)) if len(domains) == 1 else "homeassistant"
        ha(f"services/{domain}/{action}", {"entity_id": tile["entity_ids"]})
        return 204
    if kind not in ("toggle", "press"):
        return 403
    entity = tile["entity_id"]
    domain = entity.split(".", 1)[0]
    if not ((kind == "toggle" and domain in TOGGLE_DOMAINS and action in ("turn_on", "turn_off")) or
            (kind == "press" and domain in BUTTON_DOMAINS and action == "press")):
        return 403
    if not claim():
        return 429
    ha(f"services/{domain}/{action}", {"entity_id": entity})
    return 204

def perform_level(panel_id, slot, value, claim):
    panel = next((p for p in stored_panels() if p["id"] == panel_id), None)
    if panel is None or not 0 <= slot < len(panel["tiles"]) or type(value) is not int or not 0 <= value <= 100:
        return 403
    tile = panel["tiles"][slot]
    if tile.get("kind") == "light_group":
        targets = list(dimmable_group_members(tile, available()))
        if not targets:
            return 403
        if not claim():
            return 429
        if value == 0:
            ha("services/light/turn_off", {"entity_id":targets})
        else:
            ha("services/light/turn_on", {"entity_id":targets,"brightness_pct":value})
        return 204
    if tile.get("kind") != "toggle" or not tile["entity_id"].startswith(("light.","fan.")):
        return 403
    entity = tile["entity_id"]
    level = level_for(tile, ha("states/" + entity))
    if level is None:
        return 403
    if not claim():
        return 429
    if level["kind"] == "fan":
        ha("services/fan/set_percentage", {"entity_id":entity,"percentage":value})
    elif value == 0:
        ha("services/light/turn_off", {"entity_id":entity})
    else:
        ha("services/light/turn_on", {"entity_id":entity,"brightness_pct":value})
    return 204

def panel_can_control(panel):
    return bool(off_settings().get(panel["id"])) or night_settings().get(panel["id"],{}).get("mode") in ("automation","notice","custom") or any(t.get("kind") in ("toggle", "press") or (t.get("kind") == "light_group" and t["entity_ids"]) for t in panel["tiles"])

def graphs_for(panel):
    ids = tuple(sorted({t["entity_id"] for t in panel["tiles"] if t.get("kind") == "graph"}))
    if not ids:
        return {}, None
    now = monotonic()
    with HISTORY_LOCK:
        cached = HISTORY_CACHE.get(ids)
        if cached and cached[0] > now:
            return cached[1:]
    end = datetime.now(timezone.utc)
    start = end - timedelta(hours=6)
    try:
        raw = ha("history/period/" + start.isoformat(timespec="seconds").replace("+00:00", "Z") + "?" +
                 urlencode({"filter_entity_id": ",".join(ids), "end_time": end.isoformat(), "minimal_response": "true", "no_attributes": "true"}))
        result = compact_history(raw if isinstance(raw, list) else [], ids, start.timestamp(), end.timestamp())
    except (OSError, ValueError, RuntimeError, TypeError):
        result = {}
    with HISTORY_LOCK:
        if len(HISTORY_CACHE) >= 32:
            HISTORY_CACHE.clear()
        HISTORY_CACHE[ids] = (now + (120 if result else 30), result, end.timestamp())
    return result, end.timestamp()

def render_profile(panel, friendly_name, *, controls=False, current=None):
    if current is None:
        current = available()
    history, until = graphs_for(panel)
    lang = app_language()
    return {**display_payload(panel, current, friendly_name, history, controls=controls, history_until=until, lang=lang), "lang":lang}

def screen_label(row, _entity):
    return str((row.get("attributes") or {}).get("friendly_name") or ("Felt" if app_language()=="da" else "Card"))[:120]

def read_json(path):
    try:
        value = json.loads(path.read_text())
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}

def normalize(values):
    if (not isinstance(values, list) or len(values) > 48
            or any(not isinstance(item, str) or not ENTITY.fullmatch(item) for item in values)):
        raise ValueError("Invalid entities")
    return list(dict.fromkeys(values))

def app_language():
    return "da" if read_json(LANGUAGE_SETTINGS).get("language") == "da" else "en"


def configured():
    options = read_json(OPTIONS)
    try:
        return normalize(read_json(SETTINGS).get("entities", options.get("entities", [])))
    except ValueError:
        return []

def persist(entities):
    persist_json(SETTINGS, {"entities": entities})

def persist_json(target, value):
    with NamedTemporaryFile(mode="w", dir=target.parent, delete=False) as handle:
        temp = Path(handle.name)
        try:
            json.dump(value, handle)
            handle.flush()
            os.fsync(handle.fileno())
            os.replace(temp, target)
        finally:
            temp.unlink(missing_ok=True)

def stored_panels():
    return clean_panels(read_json(PROFILES).get("panels", []), ENTITY)

def panel_revision(panels):
    return hashlib.sha256(json.dumps(panels, sort_keys=True).encode()).hexdigest()

def ha(path, payload=None):
    token = os.environ.get("SUPERVISOR_TOKEN")
    if not token:
        raise RuntimeError("Supervisor token missing")
    request = urllib.request.Request(
        "http://supervisor/core/api/" + path,
        data=None if payload is None else json.dumps(payload).encode(),
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=2 if path.startswith(("history/period/", "states/")) else 5) as response:
        return json.load(response)

def available():
    return {
        row["entity_id"]: row for row in ha("states")
        if isinstance(row, dict) and isinstance(row.get("entity_id"), str)
        and ENTITY.fullmatch(row["entity_id"])
    }

def label(row, entity):
    attrs = row.get("attributes") or {}
    return str(attrs.get("friendly_name") or entity)[:120]

class Handler(BaseHTTPRequestHandler):
    def log_message(self, _format, *_args):
        # Do not log request URLs, headers, keys or entity names.
        return

    def ingress(self):
        # Check the TCP peer, not an address supplied in a proxy header.
        return self.client_address[0] == INGRESS_IP

    def send_data(self, status, data, kind):
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(data)

    def reply(self, status, value):
        self.send_data(status, json.dumps(value).encode(), "application/json")

    def do_GET(self):
        if not self.ingress():
            return self.reply(403, {"error": "Ingress required"})
        url = urlsplit(self.path)
        path = url.path
        static = {"/", "/index.html", "/setup.html", "/setup.js", "/builder.html", "/builder.js",
                  "/display.html", "/display.js", "/render-panel.js", "/panel.css", "/settings.html", "/settings.js", "/legacy.html",
                  "/i18n.js", "/cast-link.js", "/panel-header.js", "/goodnight-message.js"}
        if path in static:
            target = "builder.html" if path in ("/", "/index.html") else path.lstrip("/")
            kind = {".js": "text/javascript", ".css": "text/css"}.get(Path(target).suffix, "text/html")
            return self.send_data(200, html_asset(ROOT,target,app_language()) if kind=="text/html" else (ROOT / target).read_bytes(), kind + "; charset=utf-8")
        try:
            if path == "/api/config":
                return self.reply(200, {"entities": configured(), "csrf": CSRF})
            if path == "/api/lan/status":
                return self.reply(200, {"enabled": lan_enabled(), **read_json(CAST_SETTINGS), "offLights": off_settings(), "nightPlans": {p:{**v} for p,v in night_settings().items()}})
            if path == "/api/lan/night-options":
                return self.reply(200, {"automations": night_choices()})
            if path == "/api/lan/restart-buttons":
                return self.reply(200, {"buttons":[{"id":e,"name":label(row,e)}
                    for e,row in sorted(available().items()) if CAST_BUTTON_ENTITY.fullmatch(e)]})
            if path == "/api/lan/devices":
                if not lan_enabled():
                    return self.reply(403, {"error": "LAN screens disabled"})
                devices = cast_devices()
                return self.reply(200, {"available": devices is not None, "devices":
                    sorted((devices or {}).values(), key=lambda row: (row["name"].casefold(), row["id"]))})
            if path == "/api/panels":
                panels = stored_panels()
                return self.reply(200, {"panels": panels, "revision": panel_revision(panels), "csrf": CSRF})
            if path == "/api/display":
                try:
                    query = parse_qs(url.query, max_num_fields=1)
                except ValueError:
                    return self.reply(400, {"error": "Invalid panel"})
                ids = query.get("panel", [])
                if len(ids) != 1 or not PANEL_ID.fullmatch(ids[0]):
                    return self.reply(400, {"error": "Invalid panel"})
                panel = next((p for p in stored_panels() if p["id"] == ids[0]), None)
                if panel is None:
                    return self.reply(404, {"error": "Panel not found"})
                return self.reply(200, render_profile(panel, label))
            if path == "/api/entities":
                return self.reply(200, {"entities": [
                    {"entity_id": entity, "name": label(row, entity), "numeric": numeric_sensor(entity, row),
                     "device_class":str((row.get("attributes") or {}).get("device_class") or "")[:40],
                     "light_group":ha_light_group(entity,row)}
                    for entity, row in sorted(available().items())
                ]})
            if path == "/api/states":
                current = available()
                return self.reply(200, {"entities": [
                    {"entity_id": entity, "state": str(current[entity]["state"]),
                     "name": label(current[entity], entity),
                     "unit": str((current[entity].get("attributes") or {}).get("unit_of_measurement", ""))}
                    for entity in configured() if entity in current
                ]})
        except (OSError, ValueError, RuntimeError, KeyError):
            return self.reply(503, {"error": "Home Assistant unavailable"})
        return self.reply(404, {"error": "Not found"})

    def do_POST(self):
        if not self.ingress():
            return self.reply(403, {"error": "Ingress required"})
        if self.path not in ("/api/config", "/api/control", "/api/panels", "/api/panels/import", "/api/lan", "/api/lan/cast", "/api/lan/settings", "/api/preview", "/api/lan/lights-off", "/api/lan/night", "/api/language"):
            return self.reply(404, {"error": "Not found"})
        if (self.headers.get("Sec-Fetch-Site") not in (None, "same-origin")
                or not hmac.compare_digest(self.headers.get("X-Panel-CSRF", "").encode(), CSRF.encode())):
            return self.reply(403, {"error": "Invalid session"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            max_bytes = 65536 if self.path in ("/api/panels", "/api/panels/import") else 8192
            if not 0 < size <= max_bytes or self.headers.get_content_type() != "application/json":
                raise ValueError("Invalid request")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError("Invalid request")
            if self.path == "/api/language":
                if data.keys() != {"language"} or data["language"] not in LANGUAGES:
                    raise ValueError("Invalid language")
                persist_json(LANGUAGE_SETTINGS, {"language":data["language"]})
                return self.reply(200, {"language":data["language"]})
            if self.path == "/api/preview":
                if data.keys() != {"panel"}:
                    raise ValueError("Invalid preview")
                panel = clean_panels([data["panel"]], ENTITY)[0]
                return self.reply(200, render_profile(panel, label))
            if self.path == "/api/lan/night":
                if not {"panel","mode","automation"} <= data.keys() <= {"panel","mode","automation","light_ids","note","theme","sensors"} or not isinstance(data["panel"],str) or not PANEL_ID.fullmatch(data["panel"]):
                    raise ValueError("Invalid night plan")
                panel = data["panel"]
                mode = data["mode"]
                if mode not in ("off","lights","custom","automation","notice"):
                    raise ValueError("Invalid night mode")
                selected = {k:data[k] for k in ("mode","note","theme","sensors") if k in data} if mode != "off" else None
                if mode=="custom":
                    selected["light_ids"]=data.get("light_ids",[])
                if mode == "automation":
                    entity = data["automation"]
                    if not isinstance(entity,str) or not AUTOMATION.fullmatch(entity):
                        raise ValueError("Invalid automation")
                    option = next((item for item in night_choices() if item["id"] == entity),None)
                    if option is None:
                        return self.reply(404, {"error":"Automation not found"})
                    selected.update(automation=entity,name=option["name"])
                if selected:
                    selected=clean_night(selected)
                    ids=selected.get("light_ids",[])+selected.get("sensors",[])
                    if ids:
                        visible=available()
                        if any(e not in visible for e in ids):
                            return self.reply(404, {"error":"Godnat entity not found"})
                with PROFILE_LOCK:
                    if not any(p["id"] == panel for p in stored_panels()):
                        return self.reply(404, {"error":"Panel not found"})
                    if mode == "lights" and not off_settings().get(panel):
                        return self.reply(409, {"error":"No lights selected"})
                    settings = night_settings()
                    if settings.get(panel) != selected:
                        if selected:
                            settings[panel] = selected
                        else:
                            settings.pop(panel,None)
                        persist_json(NIGHT_SETTINGS,settings)
                        SCREENS.stop(panel)
                return self.reply(200, {"plan":selected})
            if self.path == "/api/lan/lights-off":
                if data.keys() != {"panel","lights"} or not isinstance(data["panel"], str) or not PANEL_ID.fullmatch(data["panel"]):
                    raise ValueError("Invalid light list")
                ids = data["lights"]
                if (not isinstance(ids,list) or len(ids) > 48 or any(not isinstance(e,str) or not e.startswith("light.") or not ENTITY.fullmatch(e) for e in ids)):
                    raise ValueError("Invalid lights")
                ids = list(dict.fromkeys(ids))
                known = available() if ids else {}
                panel = data["panel"]
                with PROFILE_LOCK:
                    if not any(p["id"] == panel for p in stored_panels()):
                        return self.reply(404, {"error":"Panel not found"})
                    settings = off_settings()
                    if any(e not in known and e not in settings.get(panel, []) for e in ids):
                        raise ValueError("Unknown light")
                    if ids != settings.get(panel, []):
                        if ids:
                            settings[panel] = ids
                        else:
                            settings.pop(panel, None)
                        persist_json(OFF_LIGHTS, settings)
                        SCREENS.stop(panel)
                return self.reply(200, {"lights": ids})
            if self.path == "/api/lan/settings":
                if data.keys() != {"address", "force"} or not isinstance(data["force"], bool):
                    raise ValueError("Invalid display settings")
                settings = {"address": screen_address(data["address"]), "force": data["force"]}
                persist_json(CAST_SETTINGS, settings)
                return self.reply(200, settings)
            if self.path == "/api/lan/cast":
                if not {"panel", "device", "address"} <= data.keys() <= {"panel", "device", "address", "force", "controls", "watchdog", "quiet_sound", "replace_dashcast", "restart_button"} or any(type(data.get(k, False)) is not bool for k in ("force", "controls", "quiet_sound", "replace_dashcast")):
                    raise ValueError("Invalid cast request")
                panel = data["panel"]
                device = data["device"]
                if not isinstance(panel, str) or not PANEL_ID.fullmatch(panel) or not isinstance(device, str) or not CAST_PLAYER.fullmatch(device):
                    raise ValueError("Invalid cast target")
                address = screen_address(data["address"])
                quiet = None
                replace_stalled = False
                if "watchdog" in data:
                    settings = data["watchdog"]
                    if not isinstance(settings, dict) or type(settings.get("replace_stalled", False)) is not bool:
                        raise ValueError("Invalid watchdog settings")
                    replace_stalled = settings.get("replace_stalled", False)
                    quiet = QuietHours.parse({k:v for k,v in settings.items() if k != "replace_stalled"})
                button = data.get("restart_button")
                stamp = None
                if button is not None:
                    if not isinstance(button, str) or not CAST_BUTTON_ENTITY.fullmatch(button):
                        raise ValueError("Invalid restart button")
                    row = ha("states/" + button)
                    if not isinstance(row, dict) or row.get("entity_id") != button or row.get("state") == "unavailable":
                        raise ValueError("Unknown or unavailable restart button")
                    stamp = button_stamp(row)
                if not lan_enabled():
                    return self.reply(403, {"error": "LAN screens disabled"})
                if not CAST_LOCK.acquire(blocking=False):
                    return self.reply(409, {"error": "Cast request in progress"})
                try:
                    devices = cast_devices()
                    if devices is None:
                        return self.reply(424, {"error": "DashCast unavailable"})
                    target = devices.get(device, {})
                    if not target.get("ready"):
                        if not data.get("replace_dashcast") or not target.get("replaceable"):
                            return self.reply(409, {"error": "Cast screen unavailable or in use"})
                        with PROFILE_LOCK:
                            if not any(p["id"] == panel for p in stored_panels()):
                                return self.reply(404, {"error": "Panel not found"})
                            if not free_dashcast(device):
                                return self.reply(409, {"error": "DashCast screen did not become idle"})
                    with PROFILE_LOCK:
                        profile = next((p for p in stored_panels() if p["id"] == panel), None)
                        if profile is None:
                            return self.reply(404, {"error": "Panel not found"})
                        key, attempt = SCREENS.start(panel, cast=True,
                            controls=data.get("controls", False) and panel_can_control(profile))
                    try:
                        sound = send_with_sound_option(panel, device, address, data.get("force", False),
                                                      key, attempt, data.get("quiet_sound", False))
                    except (OSError, RuntimeError, ValueError):
                        SCREENS.revoke(key)
                        return self.reply(503, {"error": "Cast request not confirmed"})
                    CAST_WATCHES.pop(device, None)
                    CAST_BUTTONS.pop(device, None)
                    if button is not None:
                        for old_device, binding in list(CAST_BUTTONS.items()):
                            if binding.entity == button or binding.panel == panel:
                                del CAST_BUTTONS[old_device]
                        CAST_BUTTONS[device] = RestartButton(panel, attempt, button, address,
                            data.get("force", False), data.get("quiet_sound", False), quiet, max(stamp or datetime.min.replace(tzinfo=timezone.utc),datetime.now(timezone.utc)))
                    if quiet:
                        CAST_WATCHES[device] = Watch(panel, device, attempt, address, data.get("force", False),
                                                     quiet, quiet_sound=data.get("quiet_sound", False), replace_stalled=replace_stalled)
                    return self.reply(202, {"sent": True, "sound": sound, "restart_button":button is not None})
                finally:
                    CAST_LOCK.release()
            if self.path == "/api/lan":
                if not {"panel","action"} <= data.keys() <= {"panel","action","controls"} or not isinstance(data.get("controls", False), bool) or not isinstance(data["panel"], str) or not PANEL_ID.fullmatch(data["panel"]):
                    raise ValueError("Invalid panel")
                panel = data["panel"]
                if data["action"] == "stop":
                    with PROFILE_LOCK:
                        SCREENS.stop(panel)
                    return self.reply(200, {"ok": True})
                if data["action"] == "status":
                    if not lan_enabled():
                        return self.reply(200, {"rendered": False, "stage": "idle"})
                    status = SCREENS.status(panel)
                    recovery = watchdog_status(panel)
                    if recovery != "disabled":
                        status["watchdog"] = recovery
                    return self.reply(200, status)
                if data["action"] != "start":
                    raise ValueError("Invalid action")
                if not lan_enabled():
                    return self.reply(403, {"error": "LAN screens disabled"})
                with PROFILE_LOCK:
                    profile = next((p for p in stored_panels() if p["id"] == panel), None)
                    if profile is None:
                        return self.reply(404, {"error": "Panel not found"})
                    key = SCREENS.start(panel, controls=data.get("controls", False) and panel_can_control(profile))
                return self.reply(200, {"key": key})
            if self.path == "/api/panels/import":
                if data.keys() != {"format", "version", "panel"} or data["format"] != "nest-panel" or type(data["version"]) is not int or data["version"] != 1:
                    raise ValueError("Invalid panel file")
                source = data["panel"]
                if not isinstance(source, dict) or "id" in source:
                    raise ValueError("Invalid panel file")
                panel = clean_panels([{**source, "id":"panel-"+secrets.token_hex(8)}], ENTITY)[0]
                present = available()
                missing = sorted({entity for tile in panel["tiles"] for entity in tile_entities(tile) if entity not in present})
                return self.reply(200, {"panel":panel,"missing":missing})
            if self.path == "/api/panels":
                if data.keys() != {"panels", "revision"}:
                    raise ValueError("Invalid panels")
                panels = clean_panels(data["panels"], ENTITY)
                current = available()
                with PROFILE_LOCK:
                    previous = stored_panels()
                    if data["revision"] != panel_revision(previous):
                        return self.reply(409, {"error": "Panels were changed elsewhere"})
                    old = {e for p in previous for t in p["tiles"] for e in tile_entities(t)}
                    if any(e not in current and e not in old
                           for panel in panels for t in panel["tiles"] for e in tile_entities(t)):
                        raise ValueError("Unknown entity")
                    persist_json(PROFILES, {"panels": panels})
                    current_profiles = {p["id"]: p for p in panels}
                    for old_panel in previous:
                        if current_profiles.get(old_panel["id"]) != old_panel:
                            SCREENS.stop(old_panel["id"])
                return self.reply(200, {"revision": panel_revision(panels)})
            if self.path == "/api/config":
                if data.keys() != {"entities"}:
                    raise ValueError("Invalid settings")
                chosen = normalize(data["entities"])
                old, visible = set(configured()), available()
                if any(entity not in visible and entity not in old for entity in chosen):
                    raise ValueError("Unknown entity")
                persist(chosen)
                return self.reply(200, {"entities": chosen})
            key = read_json(OPTIONS).get("control_key")
            if not isinstance(key, str) or len(key) < 16 or not hmac.compare_digest(
                    self.headers.get("X-Panel-Key", "").encode(), key.encode()):
                return self.reply(403, {"error": "Control key required"})
            if data.keys() != {"entity_id", "action"}:
                raise ValueError("Invalid control")
            entity, action = data["entity_id"], data["action"]
            if (not isinstance(entity, str) or entity not in configured()
                    or entity.split(".")[0] not in CONTROL or action not in ("turn_on", "turn_off")):
                return self.reply(403, {"error": "Not allowed"})
            ha("services/" + entity.split(".")[0] + "/" + action, {"entity_id": entity})
            return self.reply(200, {"ok": True})
        except ValueError:
            return self.reply(400, {"error": "Invalid request"})
        except (OSError, RuntimeError):
            return self.reply(503, {"error": "Home Assistant unavailable"})

if __name__ == "__main__":
    if lan_enabled():
        screen = ThreadingHTTPServer(("0.0.0.0", SCREEN_PORT), ScreenHandler)
        screen.sessions, screen.payload, screen.root = SCREENS, display_for, ROOT
        screen.enabled, screen.profile_lock = lan_enabled, PROFILE_LOCK
        screen.language = app_language
        screen.perform_action, screen.read_toggle = perform_action, read_toggle
        screen.perform_level = perform_level
        screen.perform_lights_off, screen.perform_night = perform_lights_off, perform_night
        Thread(target=screen.serve_forever, daemon=True).start()
        Thread(target=watch_casts, daemon=True).start()
    ThreadingHTTPServer(("0.0.0.0", 8099), Handler).serve_forever()
