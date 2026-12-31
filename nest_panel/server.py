"""Ingress-only HA-Nest-Panel service."""
import hmac
import json
import os
import re
import secrets
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from tempfile import NamedTemporaryFile

ROOT = Path(__file__).resolve().parent
OPTIONS = Path("/data/options.json")
SETTINGS = Path("/data/panel.json")
INGRESS_IP = "172.30.32.2"
CSRF = secrets.token_urlsafe(32)
ENTITY = re.compile(r"(sensor|binary_sensor|light|fan|climate|cover|media_player|weather)\.[a-z0-9_]+")
CONTROL = {"light", "fan"}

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

def configured():
    options = read_json(OPTIONS)
    try:
        return normalize(read_json(SETTINGS).get("entities", options.get("entities", [])))
    except ValueError:
        return []

def persist(entities):
    with NamedTemporaryFile(mode="w", dir=SETTINGS.parent, delete=False) as handle:
        temp = Path(handle.name)
        try:
            json.dump({"entities": entities}, handle)
            handle.flush()
            os.fsync(handle.fileno())
            os.replace(temp, SETTINGS)
        finally:
            temp.unlink(missing_ok=True)

def ha(path, payload=None):
    token = os.environ.get("SUPERVISOR_TOKEN")
    if not token:
        raise RuntimeError("Supervisor token missing")
    request = urllib.request.Request(
        "http://supervisor/core/api/" + path,
        data=None if payload is None else json.dumps(payload).encode(),
        headers={"Authorization": "Bearer " + token, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=5) as response:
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
        path = self.path.partition("?")[0]
        if path in ("/", "/index.html", "/setup.html", "/setup.js"):
            target = "index.html" if path == "/" else path.lstrip("/")
            kind = "text/javascript" if target.endswith(".js") else "text/html"
            return self.send_data(200, (ROOT / target).read_bytes(), kind + "; charset=utf-8")
        try:
            if path == "/api/config":
                return self.reply(200, {"entities": configured(), "csrf": CSRF})
            if path == "/api/entities":
                return self.reply(200, {"entities": [
                    {"entity_id": entity, "name": label(row, entity)}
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
        if self.path not in ("/api/config", "/api/control"):
            return self.reply(404, {"error": "Not found"})
        if (self.headers.get("Sec-Fetch-Site") not in (None, "same-origin")
                or not hmac.compare_digest(self.headers.get("X-Panel-CSRF", "").encode(), CSRF.encode())):
            return self.reply(403, {"error": "Invalid session"})
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 8192 or self.headers.get_content_type() != "application/json":
                raise ValueError("Invalid request")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict):
                raise ValueError("Invalid request")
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
    ThreadingHTTPServer(("0.0.0.0", 8099), Handler).serve_forever()
