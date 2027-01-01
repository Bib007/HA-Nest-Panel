"""Validation for reusable panels, deliberately separate from the legacy selection."""
import re
import math
from datetime import datetime

PANEL_ID = re.compile(r"[a-z0-9][a-z0-9-]{0,31}")
SECTIONS = ("Hjem", "Lys", "Klima", "Energi", "Musik", "Mere")
THEMES = ("warm", "night", "day", "forest", "dim", "ocean", "paper", "plum")
CARD_STYLES = ("outline", "tinted", "minimal", "accent")
APPEARANCE_LIMITS = {"rows":(2,6), "width":(120,1024), "height":(52,600), "text":(12,40), "button":(44,100), "graph":(48,240)}
CLOCK_TIME = re.compile(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]")
TOGGLE_DOMAINS = {"light", "switch", "fan", "input_boolean"}
BUTTON_DOMAINS = {"button", "input_button"}
TOGGLE_ICONS = {"light": "bulb", "switch": "switch", "fan": "fan", "input_boolean": "power"}
MAX_PANELS = 8
MAX_TILES = 24
MAX_LIGHTS = 48
LAYOUT_COLUMNS = (0, 2, 3, 4, 5, 6)
LAYOUT_GAPS = ("compact", "normal", "spacious")
TILE_SIZES = ("normal", "wide", "full", "span3", "span4", "span5", "span6")

def clean_text(value, maximum, *, empty=False):
    if not isinstance(value, str):
        raise ValueError("Invalid text")
    value = value.strip()
    if (not empty and not value) or len(value) > maximum or any(ord(c) < 32 or ord(c) == 127 for c in value):
        raise ValueError("Invalid text")
    return value

def clean_panels(raw, entity_pattern):
    if not isinstance(raw, list) or len(raw) > MAX_PANELS:
        raise ValueError("Invalid profiles")
    panels, ids = [], set()
    for profile in raw:
        if not isinstance(profile, dict) or not {"id", "name", "theme", "tiles"} <= profile.keys() <= {"id", "name", "theme", "tiles", "layout", "schedule", "sections", "clock", "header"}:
            raise ValueError("Invalid profile")
        slug, theme, tiles = (profile[k] for k in ("id", "theme", "tiles"))
        if (not isinstance(slug, str) or not PANEL_ID.fullmatch(slug) or slug in ids
                or theme not in THEMES or not isinstance(tiles, list) or len(tiles) > MAX_TILES):
            raise ValueError("Invalid profile")
        sections = SECTIONS
        if "sections" in profile:
            sections = profile["sections"]
            if not isinstance(sections, list) or not 1 <= len(sections) <= 10:
                raise ValueError("Invalid sections")
            sections = [clean_text(section,24) for section in sections]
            if len({section.casefold() for section in sections}) != len(sections):
                raise ValueError("Duplicate sections")
        clock = profile.get("clock",{})
        if "clock" in profile:
            if not isinstance(clock, dict) or not {"style"} <= clock.keys() <= {"style","night","size","night_style"} or clock["style"] not in ("digital","seconds","analog"):
                raise ValueError("Invalid clock")
            if "size" in clock and (clock["style"] != "analog" or clock["size"] not in ("small","normal","large")):
                raise ValueError("Invalid analog clock size")
            if "night_style" in clock and clock["night_style"] not in ("digital","seconds","analog"):
                raise ValueError("Invalid night clock")
            if "night" in clock:
                night = clock["night"]
                if (not isinstance(night, dict) or not {"start","end","timeout"} <= night.keys() <= {"start","end","timeout","style"}
                        or "style" in night and night["style"] not in ("digital","seconds","analog")
                        or any(not isinstance(night[k],str) or not CLOCK_TIME.fullmatch(night[k]) for k in ("start","end"))
                        or night["start"]==night["end"] or type(night["timeout"]) is not int or not 5 <= night["timeout"] <= 120):
                    raise ValueError("Invalid night screen")
        header = profile.get("header", {})
        if not isinstance(header, dict) or not header.keys() <= {"clock", "date", "note", "title"}:
            raise ValueError("Invalid top bar")
        if ("clock" in header and header["clock"] not in ("left", "center", "right", "hidden")
                or "date" in header and header["date"] not in ("numeric", "short", "long", "weekday", "iso")
                or "title" in header and type(header["title"]) is not bool):
            raise ValueError("Invalid top bar option")
        if "note" in header:
            header = {**header, "note": clean_text(header["note"], 32, empty=True)}
        layout = profile.get("layout")
        if "layout" in profile and (not isinstance(layout, dict) or not {"columns","gap"} <= layout.keys() <= {"columns","gap","compact_controls","button_height","rows"}
                or "compact_controls" in layout and type(layout["compact_controls"]) is not bool
                or "button_height" in layout and (type(layout["button_height"]) is not int or not 22 <= layout["button_height"] <= 44)
                or "rows" in layout and (type(layout["rows"]) is not int or not 1 <= layout["rows"] <= 6)
                or type(layout["columns"]) is not int or layout["columns"] not in LAYOUT_COLUMNS
                or layout["gap"] not in LAYOUT_GAPS):
            raise ValueError("Invalid panel layout")
        schedule = profile.get("schedule", [])
        if (not isinstance(schedule, list) or len(schedule) > 4
                or any(not isinstance(row, dict) or row.keys() != {"at", "theme"}
                       or not isinstance(row["at"], str) or not CLOCK_TIME.fullmatch(row["at"])
                       or row["theme"] not in THEMES for row in schedule)):
            raise ValueError("Invalid theme schedule")
        if len({row["at"] for row in schedule}) != len(schedule):
            raise ValueError("Duplicate schedule times")
        ids.add(slug)
        seen = set()
        actions = set()
        result = []
        for tile in tiles:
            size = tile.get("size", "normal") if isinstance(tile, dict) else "normal"
            if size not in TILE_SIZES:
                raise ValueError("Invalid tile size")
            geometry = {"size": size} if size != "normal" else {}
            if isinstance(tile, dict) and "placement" in tile:
                pos = tile["placement"]
                if (not isinstance(pos, dict) or pos.keys() != {"column", "row"}
                        or type(pos["column"]) is not int or not 1 <= pos["column"] <= 6
                        or type(pos["row"]) not in (int,float) or not 1 <= pos["row"] <= MAX_TILES
                        or pos["row"] * 4 % 1):
                    raise ValueError("Invalid card placement")
                geometry["placement"] = pos
            if isinstance(tile, dict) and "card_style" in tile:
                if tile["card_style"] not in CARD_STYLES:
                    raise ValueError("Invalid card style")
                geometry["card_style"] = tile["card_style"]
            if isinstance(tile,dict) and "appearance" in tile:
                appearance=tile["appearance"]
                if not isinstance(appearance,dict) or not appearance.keys() <= APPEARANCE_LIMITS.keys():
                    raise ValueError("Invalid card appearance")
                if any(not (key == "rows" and type(n) is float and n in (.25, .5, .75))
                       and (type(n) is not int or not (30 if key == "height" and tile.get("kind") == "panel_action" else APPEARANCE_LIMITS[key][0]) <= n <= APPEARANCE_LIMITS[key][1])
                       for key,n in appearance.items()):
                    raise ValueError("Card appearance outside limits")
                if "graph" in appearance and tile.get("kind")!="graph":
                    raise ValueError("Graph height requires a graph card")
                if appearance:
                    geometry["appearance"]=appearance
            if isinstance(tile, dict) and tile.get("kind") in ("lights", "light_group", "openings"):
                if not {"kind", "entity_ids", "section", "label"} <= tile.keys() <= {"kind", "entity_ids", "section", "label", "size", "name_limit", "group_control", "tab_alert", "appearance", "card_style", "placement"} or tile["section"] not in sections:
                    raise ValueError("Invalid light overview")
                group_control = tile.get("group_control", False)
                if type(group_control) is not bool:
                    raise ValueError("Invalid light group")
                if group_control and tile["kind"] == "openings":
                    raise ValueError("Invalid group control")
                kind = "light_group" if group_control else tile["kind"]
                prefixes = {"light_group":("light.", "switch."), "lights":("light.",), "openings":("binary_sensor.",)}[kind]
                entities = tile["entity_ids"]
                if (not isinstance(entities, list) or len(entities) > MAX_LIGHTS or
                        any(not isinstance(e,str) or not e.startswith(prefixes) or not entity_pattern.fullmatch(e) for e in entities)):
                    raise ValueError("Invalid light selection")
                tab_alert = tile.get("tab_alert", False)
                if type(tab_alert) is not bool or tab_alert and kind == "light_group":
                    raise ValueError("Invalid tab alert")
                name_limit = tile.get("name_limit", MAX_LIGHTS)
                if type(name_limit) is not int or not 0 <= name_limit <= MAX_LIGHTS:
                    raise ValueError("Invalid light name limit")
                result.append({"kind":kind, "entity_ids":list(dict.fromkeys(entities)), "section":tile["section"],
                               "label":clean_text(tile["label"],48,empty=True), **geometry,
                               **({"name_limit":name_limit} if kind == "lights" and name_limit != MAX_LIGHTS else {}),
                               **({"tab_alert":True} if tab_alert else {})})
                continue
            if isinstance(tile,dict) and tile.get("kind") == "panel_action":
                if not {"kind","action","label","section"} <= tile.keys() <= {"kind","action","label","section","size","appearance","card_style","placement"} or tile["section"] not in sections:
                    raise ValueError("Invalid panel action")
                action=tile["action"]
                if action not in ("lights_off","night") or action in actions:
                    raise ValueError("Duplicate or unknown panel action")
                actions.add(action)
                result.append({"kind":"panel_action","action":action,"section":tile["section"],
                               "label":clean_text(tile["label"],48,empty=True),**geometry})
                continue
            if not isinstance(tile, dict) or not {"entity_id", "label", "section"} <= tile.keys() <= {"entity_id", "label", "section", "kind", "visual", "size", "appearance", "card_style", "placement"}:
                raise ValueError("Invalid tile")
            entity, section = tile["entity_id"], tile["section"]
            if (not isinstance(entity, str) or not entity_pattern.fullmatch(entity)
                    or section not in sections or (entity, section) in seen):
                raise ValueError("Invalid tile")
            kind = tile.get("kind", "value")
            domain = entity.split(".", 1)[0]
            if (kind not in ("value", "graph", "toggle", "press")
                    or (kind == "graph" and domain != "sensor")
                    or (kind == "toggle" and domain not in TOGGLE_DOMAINS)
                    or (kind == "press" and domain not in BUTTON_DOMAINS)):
                raise ValueError("Invalid graph tile")
            if "visual" in tile and (kind != "toggle" or not isinstance(tile["visual"], str) or tile["visual"] not in TOGGLE_ICONS.values()):
                raise ValueError("Invalid toggle icon")
            seen.add((entity, section))
            item = {"entity_id": entity, "section": section, "label": clean_text(tile["label"], 48, empty=True), **geometry}
            if kind != "value":
                item["kind"] = kind
            if "visual" in tile:
                item["visual"] = tile["visual"]
            result.append(item)
        panels.append({"id": slug, "name": clean_text(profile["name"], 40), "theme": theme, "tiles": result, **({"clock":clock} if clock else {}), **({"header":header} if header else {}), **({"sections":sections} if "sections" in profile else {}), **({"layout": layout} if layout else {}), **({"schedule": sorted(schedule, key=lambda row: row["at"])} if schedule else {})})
    return panels

def tile_entities(tile):
    if tile.get("kind")=="panel_action":
        return ()
    return tile["entity_ids"] if tile.get("kind") in ("lights", "light_group", "openings") else (tile["entity_id"],)

def _local(lang, danish, english):
    return english if lang == "en" else danish


def lights_status(tile, current, label, lang="da"):
    on, unknown = [], 0
    for entity in tile["entity_ids"]:
        row = current.get(entity, {})
        state = row.get("state")
        if state == "on":
            on.append(label(row, entity))
        elif state != "off":
            unknown += 1
    total = len(tile["entity_ids"])
    if on:
        count=len(on)
        value = _local(lang,f"{count} lys mangler",f"{count} {'light is' if count == 1 else 'lights are'} still on")
    elif unknown:
        value = _local(lang,"Ikke alle lys svarer","Some lights are not responding")
    elif total:
        value = _local(lang,"Alle valgte lys er slukket","All selected lights are off")
    else:
        value = _local(lang,"Ingen lys valgt","No lights selected")
    return {"label":tile["label"] or _local(lang,"Lys der mangler at blive slukket","Lights left on"), "section":tile["section"],
            "value":value, "unit":"", "lights":{"on":on if len(on) <= tile.get("name_limit", MAX_LIGHTS) else [],"unknown":unknown},
            **({"tabAlert":True} if tile.get("tab_alert") and (on or unknown) else {})}


def overview_details(tile, current, label, kind):
    items = []
    for entity in tile["entity_ids"]:
        row = current.get(entity, {})
        raw = row.get("state")
        state = raw if raw in ("on","off") else "unknown"
        items.append({"name":label(row,entity),"state":state})
    return {"kind":kind,"items":items}

def openings_status(tile, current, label, lang="da"):
    detail = overview_details(tile,current,label,"openings")
    states = [item["state"] for item in detail["items"]]
    total, opened, unknown = len(states), states.count("on"), states.count("unknown")
    if not total:
        value = _local(lang,"Ingen sensorer valgt","No sensors selected")
    elif opened:
        value = _local(lang,f"{opened} af {total} åbne",f"{opened} of {total} open")
    elif unknown:
        value = _local(lang,"Ingen åbne bekræftet","None confirmed open")
    else:
        value = _local(lang,"Alle lukkede","All closed")
    if unknown:
        value += _local(lang,f" · {unknown} uden forbindelse",f" · {unknown} unavailable")
    return {"label":tile["label"] or _local(lang,"Vinduer og døre","Windows and doors"), "section":tile["section"], "unit":"", "value":value,
            "overview":detail, **({"tabAlert":True} if tile.get("tab_alert") and (opened or unknown) else {})}

def light_group_status(tile, current, lang="da"):
    states = [current.get(entity, {}).get("state") for entity in tile["entity_ids"]]
    total, on, off = len(states), states.count("on"), states.count("off")
    unknown = total - on - off
    if not total:
        return "unavailable", _local(lang,"Ingen lys valgt","No lights selected")
    if unknown == total:
        return "unavailable", _local(lang,"Lysene svarer ikke","The lights are not responding")
    if not unknown and on == total:
        return "on", _local(lang,f"Alle {total} tændt",f"All {total} on")
    if not unknown and off == total:
        return "off", _local(lang,f"Alle {total} slukket",f"All {total} off")
    return ("unknown" if unknown else "mixed",
            _local(lang,f"{on} af {total} tændt",f"{on} of {total} on") +
            (_local(lang,f" · {unknown} uden forbindelse",f" · {unknown} unavailable") if unknown else ""))

def level_for(tile, row):
    if tile.get("kind") != "toggle" or not isinstance(row,dict) or row.get("state") not in ("on","off"):
        return None
    attrs = row.get("attributes") or {}
    domain = tile["entity_id"].split(".",1)[0]
    if domain == "light":
        modes = attrs.get("supported_color_modes") or []
        if not isinstance(modes,list) or not any(mode in ("brightness","color_temp","hs","xy","rgb","rgbw","rgbww","white") for mode in modes):
            return None
        raw = attrs.get("brightness")
        value = round(raw*100/255) if type(raw) is int and 0 <= raw <= 255 else None
    elif domain == "fan":
        features = attrs.get("supported_features")
        if type(features) is not int or not features & 1:
            return None
        raw = attrs.get("percentage")
        value = raw if type(raw) is int and 0 <= raw <= 100 else None
        # HA publishes percentage_step for a fan with a fixed speed count;
        # normal 1% resolution and estimates without metadata stay in percent.
        count = attrs.get("speed_count")
        step = attrs.get("percentage_step")
        if type(count) is not int and type(step) in (int, float) and 1 < step <= 50:
            inferred = round(100 / step)
            if abs(step - 100 / inferred) <= 0.051:
                count = inferred
        if type(count) is int and 2 <= count < 100:
            return {"kind":"fan","value":0 if row["state"]=="off" else value,"speed_count":count}
    else:
        return None
    return {"kind":domain,"value":0 if row["state"]=="off" else value}

def dimmable_group_members(tile, current):
    result = {}
    for entity in tile["entity_ids"]:
        if not entity.startswith("light."):
            continue
        row = current.get(entity, {})
        # HA light-group helpers can forward commands to on/off-only members.
        # Only send brightness directly to the configured, dimmable lamps.
        if (row.get("attributes") or {}).get("entity_id"):
            continue
        level = level_for({"kind":"toggle","entity_id":entity}, row)
        if level is not None:
            result[entity] = level["value"]
    return result

def display_payload(profile, current, label, history=None, *, controls=False, history_until=None, lang="da"):
    tiles = []
    for slot, tile in enumerate(profile["tiles"]):
        geometry = {key:tile[key] for key in ("size","appearance","card_style","placement") if key in tile}
        if tile.get("kind") == "panel_action":
            action=tile["action"]
            tiles.append({"label":tile["label"] or (_local(lang,"Godnat","Goodnight") if action=="night" else _local(lang,"Sluk alt","Turn off all")),
                          "section":tile["section"],"value":"","unit":"","panelAction":action,**geometry})
            continue
        if tile.get("kind") == "lights":
            tiles.append({**lights_status(tile, current, label, lang), **geometry,
                          "overview":overview_details(tile, current, label, "lights")})
            continue
        if tile.get("kind") == "openings":
            tiles.append({**openings_status(tile,current,label,lang), **geometry})
            continue
        if tile.get("kind") == "light_group":
            state, status = light_group_status(tile, current, lang)
            item = {"label":tile["label"] or _local(lang,"Lysgruppe","Light group"), "section":tile["section"], "unit":"",
                    "value":status, "control":"light_group", "groupState":state, **geometry}
            adjustable = dimmable_group_members(tile, current)
            if adjustable:
                levels = set(adjustable.values())
                item["level"] = {"kind":"light","value":next(iter(levels)) if len(levels)==1 else None}
            if controls and tile["entity_ids"]:
                item["slot"] = slot
            tiles.append(item)
            continue
        row = current.get(tile["entity_id"], {})
        attrs = row.get("attributes") or {}
        item = {
            "label": tile["label"] or label(row, tile["entity_id"]),
            "section": tile["section"],
            "value": str(row.get("state", "unavailable"))[:96],
            "unit": str(attrs.get("unit_of_measurement") or "")[:24],
            **geometry,
        }
        if tile.get("kind") == "graph":
            item["graph"] = (history or {}).get(tile["entity_id"], [])
            if history_until is not None:
                item["graphUntil"] = history_until
        if tile.get("kind") in ("toggle", "press"):
            item["control"] = tile["kind"]
            if tile["kind"] == "toggle":
                item["icon"] = tile.get("visual") or TOGGLE_ICONS[tile["entity_id"].split(".",1)[0]]
                level = level_for(tile,row)
                if level is not None:
                    item["level"] = level
            if controls:
                item["slot"] = slot
        tiles.append(item)
    # Wire data contains no entity IDs, internal URLs, tokens or control grants.
    return {"version": 1, "name": profile["name"], "theme": profile["theme"], "tiles": tiles, **({"clock":profile["clock"]} if "clock" in profile else {}), **({"header":profile["header"]} if "header" in profile else {}), **({"sections":profile["sections"]} if "sections" in profile else {}), **({"layout": profile["layout"]} if "layout" in profile else {}), **({"schedule": profile["schedule"]} if "schedule" in profile else {})}

def compact_history(groups, ids, start, end):
    """Use 30 equal time buckets, with one observed finite value per bucket."""
    result = {}
    for series in groups:
        if not isinstance(series, list) or not series:
            continue
        if not isinstance(series[0], dict) or series[0].get("entity_id") not in ids:
            continue
        buckets = {}
        for record in series:
            if not isinstance(record, dict):
                continue
            try:
                t = datetime.fromisoformat(record["last_changed"]).timestamp()
                v = float(record["state"])
            except (TypeError, ValueError, OSError, OverflowError, KeyError):
                continue
            if math.isfinite(v) and start <= t <= end:
                b = min(29, int((t - start) / (end - start) * 30))
                if b not in buckets or t >= buckets[b][0]:
                    buckets[b] = (t, v)
        result[series[0]["entity_id"]] = [[round((t-start)/(end-start), 4), v] for t,v in sorted(buckets.values())]
    return result
