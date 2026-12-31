import http.client
import json
import threading
from unittest.mock import patch

from test_panel import PanelTest as Base
import server


class LanScreenTest(Base):
    def start_fixture(self):
        self.ingress()
        screen = server.ThreadingHTTPServer(("127.0.0.1", 0), server.ScreenHandler)
        now = [0]
        sessions = server.ScreenSessions(clock=lambda: now[0])
        self.enterContext(patch.object(server, "SCREENS", sessions))
        screen.sessions, screen.payload, screen.root = sessions, server.display_for, server.ROOT
        screen.enabled, screen.profile_lock = server.lan_enabled, server.PROFILE_LOCK
        worker = threading.Thread(target=screen.serve_forever)
        worker.start()
        self.addCleanup(worker.join)
        self.addCleanup(screen.server_close)
        self.addCleanup(screen.shutdown)
        return screen.server_port, now

    def lan_request(self, port, path, key="", method="GET"):
        with_client = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        try:
            with_client.request(method, path, headers={"X-Nest-Screen": key})
            response = with_client.getresponse()
            return response.status, response.read()
        finally:
            with_client.close()

    def test_local_screen_replay_expiry_and_only_saved_projection(self):
        port, now = self.start_fixture()
        cfg = json.loads(self.call("GET", "/api/panels")[1])
        headers = {"X-Panel-CSRF": cfg["csrf"]}
        panel = {"id": "test", "name": "Fiktivt panel", "theme": "night",
                 "tiles": [{"entity_id": "light.bedroom", "section": "Lys", "label": "Lampetest"}]}
        payload = {"panels": [panel], "revision": cfg["revision"]}
        status, saved = self.call("POST", "/api/panels", payload, headers)
        self.assertEqual(status, 200)
        action = lambda command: self.call("POST", "/api/lan", {"panel": "test", "action": command}, headers)
        self.assertEqual(action("start")[0], 403)
        self.assertEqual(self.lan_request(port, "/display.html")[0], 403)
        server.OPTIONS.write_text('{"lan_display": true}')
        self.assertEqual(self.call("POST", "/api/lan", {"panel": "test", "action": "start"})[0], 403)
        status, response = action("start")
        self.assertEqual(status, 200)
        key = json.loads(response)["key"]
        for path in ("/api/config", "/api/entities", "/api/panels", "/api/display", "/builder.html"):
            self.assertEqual(self.lan_request(port, path, key)[0], 404)
        self.assertEqual(self.lan_request(port, "/api/control", key, "POST")[0], 404)
        for supplied in ("", "a" * 43):
            self.assertEqual(self.lan_request(port, "/api/screen", supplied)[0], 403)
        self.assertEqual(self.lan_request(port, "/display.html")[0], 200)
        status, data = self.lan_request(port, "/api/screen", key)
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(data)["tiles"], [{"label": "Lampetest", "section": "Lys", "value": "on", "unit": ""}])
        self.assertNotIn(b"light.bedroom", data)
        self.assertEqual(json.loads(action("status")[1]), {"rendered": False})
        self.assertEqual(self.lan_request(port, "/api/screen/rendered", key, "POST")[0], 204)
        self.assertEqual(json.loads(action("status")[1]), {"rendered": True})
        self.ha.return_value[0]["state"] = "off"
        self.assertEqual(json.loads(self.lan_request(port, "/api/screen", key)[1])["tiles"][0]["value"], "off")
        now[0] = 31
        self.assertEqual(json.loads(action("status")[1]), {"rendered": False})
        self.assertEqual(action("stop")[0], 200)
        self.assertEqual(self.lan_request(port, "/api/screen", key)[0], 403)
        expired = json.loads(action("start")[1])["key"]
        now[0] += 86400
        self.assertEqual(self.lan_request(port, "/api/screen", expired)[0], 403)
        edited = json.loads(action("start")[1])["key"]
        panel["name"] = "Skiftet navn"
        payload["revision"] = json.loads(saved)["revision"]
        self.assertEqual(self.call("POST", "/api/panels", payload, headers)[0], 200)
        self.assertEqual(self.lan_request(port, "/api/screen", edited)[0], 403)

# Reuse the fixture, but do not run the inherited suite a second time.
for name in vars(Base):
    if name.startswith("test_"):
        setattr(LanScreenTest, name, None)
del Base
