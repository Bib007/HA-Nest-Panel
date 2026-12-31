"""Separate read-only display endpoint. No Ingress or HA credentials."""
import hmac
import ipaddress
import json
import re
import secrets
import time
from http.server import BaseHTTPRequestHandler
from threading import Lock

KEY = re.compile(r"[A-Za-z0-9_-]{43}")
LAN = tuple(map(ipaddress.ip_network, ("10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "127.0.0.0/8")))

class ScreenSessions:
    def __init__(self, clock=time.monotonic):
        self.clock, self.lock = clock, Lock()
        self.sessions = {}

    def start(self, panel):
        key = secrets.token_urlsafe(32)
        with self.lock:
            self.sessions = {p: v for p, v in self.sessions.items() if v[1] > self.clock()}
            self.sessions[panel] = (key, self.clock() + 86400, None)
        return key

    def stop(self, panel):
        with self.lock:
            self.sessions.pop(panel, None)

    def revoke(self, key):
        with self.lock:
            for panel, (candidate, _, _) in self.sessions.items():
                if hmac.compare_digest(candidate, key):
                    del self.sessions[panel]
                    return

    def match(self, key, *, acknowledge=False):
        if not KEY.fullmatch(key):
            return None
        with self.lock:
            now = self.clock()
            for panel, (candidate, expiry, rendered) in self.sessions.items():
                if expiry > now and hmac.compare_digest(candidate, key):
                    if acknowledge:
                        self.sessions[panel] = (candidate, expiry, now)
                    return panel
        return None

    def rendered(self, panel):
        with self.lock:
            _, expiry, rendered = self.sessions.get(panel, (None, 0, None))
            now = self.clock()
            return expiry > now and rendered is not None and now - rendered < 30

class ScreenHandler(BaseHTTPRequestHandler):
    assets = {"/display.html": "text/html", "/display.js": "text/javascript", "/panel.css": "text/css"}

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
        if self.path in self.assets:
            return self.send_data(200, (self.server.root / self.path[1:]).read_bytes(), self.assets[self.path])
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
