"""Separate read-only display endpoint. No Ingress or HA credentials."""
import hmac
import ipaddress
import json
import re
import secrets
import time
from http.server import BaseHTTPRequestHandler
from threading import Lock
from urllib.parse import urlsplit, parse_qs

KEY = re.compile(r"[A-Za-z0-9_-]{43}")
LAN = tuple(map(ipaddress.ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8")))

class ScreenSessions:
    def __init__(self, clock=time.monotonic):
        self.clock, self.lock = clock, Lock()
        self.sessions = {}

    def start(self, panel, *, cast=False):
        key = secrets.token_urlsafe(32)
        attempt = secrets.token_urlsafe(12) if cast else None
        with self.lock:
            self.sessions = {p: v for p, v in self.sessions.items() if v[1] > self.clock()}
            self.sessions[panel] = (key, self.clock() + 86400, None, attempt, "sent")
        return (key, attempt) if cast else key

    def stop(self, panel):
        with self.lock:
            self.sessions.pop(panel, None)

    def revoke(self, key):
        with self.lock:
            for panel, (candidate, *_) in self.sessions.items():
                if hmac.compare_digest(candidate, key):
                    del self.sessions[panel]
                    return

    def match(self, key, *, acknowledge=False, data=False):
        if not KEY.fullmatch(key):
            return None
        with self.lock:
            now = self.clock()
            for panel, (candidate, expiry, rendered, attempt, stage) in self.sessions.items():
                if expiry > now and hmac.compare_digest(candidate, key):
                    if acknowledge:
                        self.sessions[panel] = (candidate, expiry, now, attempt, "data")
                    elif data:
                        self.sessions[panel] = (candidate, expiry, rendered, attempt, "data")
                    return panel
        return None

    def page_opened(self, attempt):
        if not re.fullmatch(r"[A-Za-z0-9_-]{16}", attempt):
            return
        with self.lock:
            for panel, (key, expiry, rendered, expected, stage) in self.sessions.items():
                if expected == attempt and expiry > self.clock() and stage == "sent":
                    self.sessions[panel] = (key, expiry, rendered, expected, "page")
                    return

    def status(self, panel):
        with self.lock:
            _, expiry, rendered, _, stage = self.sessions.get(panel, (None, 0, None, None, "idle"))
            now = self.clock()
            if expiry <= now:
                return {"rendered": False, "stage": "idle"}
            return {"rendered": rendered is not None and now - rendered < 30, "stage": stage}

class ScreenHandler(BaseHTTPRequestHandler):
    assets = {"/display.html": "text/html", "/display.js": "text/javascript", "/render-panel.js": "text/javascript", "/panel.css": "text/css"}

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
            return self.send_data(200, (self.server.root / url.path[1:]).read_bytes(), self.assets[url.path])
        if self.path != "/api/screen":
            return self.send_data(404)
        key = self.headers.get("X-Nest-Screen", "")
        with self.server.profile_lock:
            panel = self.server.sessions.match(key)
            if not panel:
                return self.send_data(403)
        try:
            payload = self.server.payload(panel)
        except (OSError, ValueError, RuntimeError, KeyError):
            return self.send_data(503)
        with self.server.profile_lock:
            if self.server.sessions.match(key) != panel:
                return self.send_data(403)
            if payload is None:
                return self.send_data(404)
            self.server.sessions.match(key, data=True)
            return self.send_data(200, json.dumps(payload).encode())

    def do_POST(self):
        if not self.allowed():
            return self.send_data(403)
        if self.path != "/api/screen/rendered":
            return self.send_data(404)
        if self.headers.get("Content-Length") not in (None, "0"):
            return self.send_data(400)
        key = self.headers.get("X-Nest-Screen", "")
        with self.server.profile_lock:
            if self.server.sessions.match(key, acknowledge=True):
                return self.send_data(204)
        return self.send_data(403)
