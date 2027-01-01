"""Local screen projection with narrowly scoped, explicitly granted controls."""
import hmac
import ipaddress
import json
import re
import secrets
import time
from dataclasses import dataclass, field
from http.server import BaseHTTPRequestHandler
from threading import Lock
from urllib.parse import urlsplit, parse_qs

KEY = re.compile(r"[A-Za-z0-9_-]{43}")
LAN = tuple(map(ipaddress.ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8")))

@dataclass
class Session:
    key: str
    expiry: float
    attempt: str | None
    controls: bool = False
    rendered: float | None = None
    stage: str = "sent"
    presses: dict = field(default_factory=dict)

class ScreenSessions:
    def __init__(self, clock=time.monotonic):
        self.clock, self.lock = clock, Lock()
        self.sessions = {}

    def start(self, panel, *, cast=False, controls=False):
        key = secrets.token_urlsafe(32)
        attempt = secrets.token_urlsafe(12) if cast else None
        with self.lock:
            self.sessions = {p: v for p, v in self.sessions.items() if v.expiry > self.clock()}
            self.sessions[panel] = Session(key, self.clock() + 86400, attempt, controls)
        return (key, attempt) if cast else key

    def stop(self, panel):
        with self.lock:
            self.sessions.pop(panel, None)

    def revoke(self, key):
        with self.lock:
            for panel, session in self.sessions.items():
                if hmac.compare_digest(session.key, key):
                    del self.sessions[panel]
                    return

    def _find(self, key):
        if not KEY.fullmatch(key):
            return None, None
        for panel, session in self.sessions.items():
            if session.expiry > self.clock() and hmac.compare_digest(session.key, key):
                return panel, session
        return None, None

    def match(self, key, *, acknowledge=False, data=False):
        with self.lock:
            panel, session = self._find(key)
            if session:
                if acknowledge:
                    session.rendered = self.clock()
                if acknowledge or data:
                    session.stage = "data"
            return panel

    def can_control(self, key):
        with self.lock:
            _, session = self._find(key)
            return bool(session and session.controls)

    def claim(self, key, slot, action):
        with self.lock:
            _, session = self._find(key)
            if not session or not session.controls:
                return False
            now = self.clock()
            command = (slot, action)
            if now - session.presses.get(command, float("-inf")) < 0.8:
                return False
            session.presses[command] = now
            return True

    def page_opened(self, attempt):
        if not re.fullmatch(r"[A-Za-z0-9_-]{16}", attempt):
            return
        with self.lock:
            for session in self.sessions.values():
                if session.attempt == attempt and session.expiry > self.clock() and session.stage == "sent":
                    session.stage = "page"
                    return

    def cast_watch(self, panel, attempt):
        with self.lock:
            session = self.sessions.get(panel)
            if session and session.expiry > self.clock() and session.attempt == attempt:
                return session.key, session.rendered
            return None

    def status(self, panel):
        with self.lock:
            session = self.sessions.get(panel)
            now = self.clock()
            if not session or session.expiry <= now:
                return {"rendered": False, "stage": "idle"}
            return {"rendered": session.rendered is not None and now - session.rendered < 30, "stage": session.stage}

class ScreenHandler(BaseHTTPRequestHandler):
    assets = {"/display.html": "text/html", "/display.js": "text/javascript", "/render-panel.js": "text/javascript",
              "/panel.css": "text/css", "/i18n.js":"text/javascript", "/panel-header.js":"text/javascript", "/goodnight-message.js":"text/javascript"}

    def log_message(self, _format, *_args):
        return

    def send_data(self, status, data=b"", mime="application/json"):
        self.send_response(status)
        self.send_header("Content-Type", mime + "; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Content-Type-Options", "nosniff")
        # DashCast's non-forced receiver embeds the display in a frame.
        # Only the read-only HTML shell may be framed; its data still requires a screen key.
        csp = "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'"
        if mime != "text/html":
            csp += "; frame-ancestors 'none'"
        self.send_header("Content-Security-Policy", csp)
        self.end_headers()
        if data:
            self.wfile.write(data)

    def allowed(self):
        peer = ipaddress.ip_address(self.client_address[0])
        return self.server.enabled() and any(peer in network for network in LAN)

    def do_GET(self):
        if not self.allowed():
            return self.send_data(403)
        url = urlsplit(self.path)
        if url.path in self.assets:
            if url.path == "/display.html" and url.query:
                try:
                    query = parse_qs(url.query, max_num_fields=1)
                    self.server.sessions.page_opened(query.get("attempt", [""])[0])
                except ValueError:
                    return self.send_data(400)
            name = url.path[1:]
            mime = self.assets[url.path]
            if mime == "text/html":
                from ui_locale import html_asset
                lang = getattr(self.server, "language", lambda: "da")()
                data = html_asset(self.server.root, name, lang)
            else:
                data = (self.server.root / name).read_bytes()
            return self.send_data(200, data, mime)
        if url.path == "/api/screen/state":
            return self.toggle_state(url.query)
        if self.path != "/api/screen":
            return self.send_data(404)
        key = self.headers.get("X-Nest-Screen", "")
        with self.server.profile_lock:
            panel = self.server.sessions.match(key)
            if not panel:
                return self.send_data(403)
        try:
            payload = self.server.payload(panel, controls=self.server.sessions.can_control(key))
        except (OSError, ValueError, RuntimeError, KeyError):
            return self.send_data(503)
        with self.server.profile_lock:
            if self.server.sessions.match(key) != panel:
                return self.send_data(403)
            if payload is None:
                return self.send_data(404)
            self.server.sessions.match(key, data=True)
            return self.send_data(200, json.dumps(payload).encode())

    def toggle_state(self, query):
        match = re.fullmatch(r"slot=([0-9]|1[0-9]|2[0-3])", query)
        if not match:
            return self.send_data(400)
        key = self.headers.get("X-Nest-Screen", "")
        with self.server.profile_lock:
            panel = self.server.sessions.match(key)
            if not panel or not self.server.sessions.can_control(key):
                return self.send_data(403)
        try:
            state = self.server.read_toggle(panel, int(match[1]))
        except (OSError, ValueError, RuntimeError, KeyError):
            return self.send_data(503)
        with self.server.profile_lock:
            if state is None or self.server.sessions.match(key) != panel or not self.server.sessions.can_control(key):
                return self.send_data(403)
            return self.send_data(200,json.dumps({"value":state}).encode())

    def do_POST(self):
        if not self.allowed():
            return self.send_data(403)
        if self.path in ("/api/screen/action", "/api/screen/level"):
            return self.control(level=self.path=="/api/screen/level")
        if self.path in ("/api/screen/lights-off", "/api/screen/night"):
            return self.panel_action(night=self.path=="/api/screen/night")
        if self.path != "/api/screen/rendered":
            return self.send_data(404)
        if self.headers.get("Content-Length") not in (None, "0"):
            return self.send_data(400)
        key = self.headers.get("X-Nest-Screen", "")
        with self.server.profile_lock:
            if self.server.sessions.match(key, acknowledge=True):
                return self.send_data(204)
        return self.send_data(403)

    def control(self, *, level=False):
        if self.headers.get("Sec-Fetch-Site") not in (None, "same-origin"):
            return self.send_data(403)
        key = self.headers.get("X-Nest-Screen", "")
        if not self.server.sessions.can_control(key):
            return self.send_data(403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 512 or self.headers.get_content_type() != "application/json":
                return self.send_data(400)
            body = json.loads(self.rfile.read(size))
            field = "level" if level else "action"
            if (not isinstance(body, dict) or body.keys() != {"slot", field}
                    or type(body["slot"]) is not int or not 0 <= body["slot"] < 24):
                return self.send_data(400)
            if level and (type(body["level"]) is not int or not 0 <= body["level"] <= 100):
                return self.send_data(400)
            if not level and body["action"] not in ("turn_on", "turn_off", "press"):
                return self.send_data(400)
        except (ValueError, UnicodeError):
            return self.send_data(400)
        with self.server.profile_lock:
            panel = self.server.sessions.match(key)
            if not panel or not self.server.sessions.can_control(key):
                return self.send_data(403)
            try:
                perform = self.server.perform_level if level else self.server.perform_action
                command = "level" if level else body["action"]
                status = perform(panel, body["slot"], body[field],
                    lambda: self.server.sessions.claim(key, body["slot"], command))
                return self.send_data(status)
            except (OSError, ValueError, RuntimeError, KeyError):
                return self.send_data(503)

    def panel_action(self, *, night=False):
        if self.headers.get("Sec-Fetch-Site") not in (None, "same-origin"):
            return self.send_data(403)
        key = self.headers.get("X-Nest-Screen", "")
        if not self.server.sessions.can_control(key):
            return self.send_data(403)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 128 or self.headers.get_content_type() != "application/json":
                return self.send_data(400)
            body = json.loads(self.rfile.read(size))
            if not isinstance(body,dict) or body.keys() != {"confirm"} or body["confirm"] is not True:
                return self.send_data(400)
        except (ValueError, UnicodeError):
            return self.send_data(400)
        with self.server.profile_lock:
            panel = self.server.sessions.match(key)
            if not panel or not self.server.sessions.can_control(key):
                return self.send_data(403)
            try:
                handler = self.server.perform_night if night else self.server.perform_lights_off
                status, count = handler(panel,
                    lambda: self.server.sessions.claim(key, -2 if night else -1, "night" if night else "lights_off"))
                return self.send_data(status,json.dumps({"count":count}).encode() if status == 200 else b"")
            except (OSError, ValueError, RuntimeError, KeyError):
                return self.send_data(503)
