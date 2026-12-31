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
        self.assertEqual(json.loads(action("status")[1]), {"rendered": False, "stage": "data"})
        self.assertEqual(self.lan_request(port, "/api/screen/rendered", key, "POST")[0], 204)
        self.assertEqual(json.loads(action("status")[1]), {"rendered": True, "stage": "data"})
        self.ha.return_value[0]["state"] = "off"
        self.assertEqual(json.loads(self.lan_request(port, "/api/screen", key)[1])["tiles"][0]["value"], "off")
        now[0] = 31
        self.assertEqual(json.loads(action("status")[1]), {"rendered": False, "stage": "data"})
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

    def test_cast_discovery_validates_target_and_reports_receiver_progress(self):
        port, _now = self.start_fixture()
        server.OPTIONS.write_text('{"lan_display": true}')
        cfg = json.loads(self.call("GET", "/api/panels")[1])
        headers = {"X-Panel-CSRF": cfg["csrf"]}
        panel = {"id": "test", "name": "Fiktivt panel", "theme": "night", "tiles": []}
        self.assertEqual(self.call("POST", "/api/panels", {"panels": [panel], "revision": cfg["revision"]}, headers)[0], 200)
        sent = []
        enabled = True
        players = [{"entity_id": "media_player.ready", "state": "idle", "attributes": {"friendly_name": "Nest Test"}},
                   {"entity_id": "media_player.busy", "state": "playing"},
                   {"entity_id": "media_player.other", "state": "idle"},
                   {"entity_id": "media_player.audio", "state": "idle", "attributes": {"device_class": "speaker"}}]
        def ha(path, data=None):
            if path == "services":
                return [{"domain": "dash_cast", "services": {"load_url": {}}}] if enabled else []
            if path == "template":
                self.assertEqual(data, {"template": server.CAST_ENTITIES})
                return ["media_player.ready", "media_player.busy", "media_player.audio"]
            if path == "states":
                return players
            if path == "services/dash_cast/load_url":
                sent.append(data)
                return []
            self.fail(path)
        self.ha.side_effect = ha
        status, response = self.call("GET", "/api/lan/devices")
        self.assertEqual(status, 200)
        by_id = {d["id"]: d for d in json.loads(response)["devices"]}
        self.assertEqual(set(by_id), {"media_player.ready", "media_player.busy"})
        self.assertFalse(by_id["media_player.busy"]["ready"])
        body = {"device": "media_player.ready", "address": "192.168.10.123:8100", "panel": "test"}
        self.assertEqual(self.call("POST", "/api/lan/cast", body)[0], 403)
        for address in ("127.0.0.1:8100", "8.8.8.8:80", "192.168.1.1:70000", "192.168.1.1:8100/api/config", "010.1.1.1:8100"):
            self.assertEqual(self.call("POST", "/api/lan/cast", {**body,"address":address}, headers)[0], 400)
        for device in ("media_player.busy", "media_player.other", "media_player.audio"):
            self.assertEqual(self.call("POST", "/api/lan/cast", {**body,"device":device}, headers)[0], 409)
        enabled = False
        self.assertEqual(self.call("POST", "/api/lan/cast", body, headers)[0], 424)
        self.assertEqual(sent, [])
        enabled = True
        self.assertEqual(self.call("POST", "/api/lan/cast", body, headers)[0], 202)
        self.assertEqual(len(sent), 1)
        self.assertEqual(sent[0]["entity_id"], "media_player.ready")
        self.assertFalse(sent[0]["force"])
        self.assertRegex(sent[0]["url"], r"^http://192\.168\.10\.123:8100/display\.html\?attempt=[A-Za-z0-9_-]{16}#screen=[A-Za-z0-9_-]{43}$")
        self.assertEqual(json.loads(self.call("POST", "/api/lan", {"panel": "test", "action": "status"}, headers)[1]), {"rendered": False, "stage": "sent"})
        from urllib.parse import urlsplit
        cast = urlsplit(sent[0]["url"])
        self.assertEqual(self.lan_request(port, cast.path + "?" + cast.query)[0], 200)
        result = lambda: json.loads(self.call("POST", "/api/lan", {"panel": "test", "action": "status"}, headers)[1])
        self.assertEqual(result(), {"rendered": False, "stage": "page"})
        self.assertEqual(self.lan_request(port, "/api/screen", cast.fragment[7:])[0], 200)
        self.assertEqual(result(), {"rendered": False, "stage": "data"})
        self.assertEqual(self.lan_request(port, "/api/screen/rendered", cast.fragment[7:], "POST")[0], 204)
        self.assertEqual(result(), {"rendered": True, "stage": "data"})
        self.assertEqual(self.call("POST", "/api/lan/cast", {**body,"force":True}, headers)[0], 202)
        self.assertTrue(sent[-1]["force"])

# Reuse the fixture, but do not run the inherited suite a second time.
for name in vars(Base):
    if name.startswith("test_"):
        setattr(LanScreenTest, name, None)
del Base
