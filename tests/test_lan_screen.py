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
        self.enterContext(patch.object(server, "OFF_LIGHTS", server.OPTIONS.with_name("lights-off.json")))
        self.enterContext(patch.object(server, "NIGHT_SETTINGS", server.OPTIONS.with_name("godnat.json")))
        screen.sessions, screen.payload, screen.root = sessions, server.display_for, server.ROOT
        screen.enabled, screen.profile_lock = server.lan_enabled, server.PROFILE_LOCK
        screen.perform_action, screen.read_toggle = server.perform_action, server.read_toggle
        screen.perform_lights_off, screen.perform_night = server.perform_lights_off, server.perform_night
        worker = threading.Thread(target=screen.serve_forever)
        worker.start()
        self.addCleanup(worker.join)
        self.addCleanup(screen.server_close)
        self.addCleanup(screen.shutdown)
        return screen.server_port, now

    def lan_request(self, port, path, key="", method="GET", body=None, headers=None):
        with_client = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
        try:
            with_client.request(method, path, None if body is None else json.dumps(body),
                                headers={"X-Nest-Screen": key, "Content-Type": "application/json", **(headers or {})})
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

    def test_controls_require_both_profile_and_session_permission(self):
        port, now = self.start_fixture()
        server.OPTIONS.write_text('{"lan_display": true}')
        self.ha.return_value.append({"entity_id":"input_button.test","state":"unknown","attributes":{}})
        cfg = json.loads(self.call("GET", "/api/panels")[1])
        headers = {"X-Panel-CSRF": cfg["csrf"]}
        panel = {"id":"controls","name":"Fiktivt panel","theme":"warm","tiles":[
            {"entity_id":"light.bedroom","label":"Testlys","section":"Lys","kind":"toggle"},
            {"entity_id":"fan.bedroom","label":"Kun visning","section":"Lys"},
            {"entity_id":"input_button.test","label":"Testtryk","section":"Lys","kind":"press"}]}
        self.assertEqual(self.call("POST", "/api/panels", {"panels":[panel],"revision":cfg["revision"]}, headers)[0],200)
        make = lambda controls: json.loads(self.call("POST","/api/lan",{"panel":"controls","action":"start","controls":controls},headers)[1])["key"]
        action = lambda key, slot, intent, **extra: self.lan_request(port,"/api/screen/action",key,"POST",{"slot":slot,"action":intent},extra)[0]
        read_key = make(False)
        self.assertNotIn("slot", json.loads(self.lan_request(port,"/api/screen",read_key)[1])["tiles"][0])
        self.assertEqual(action(read_key,0,"turn_on"),403)
        key = make(True)
        projection = json.loads(self.lan_request(port,"/api/screen",key)[1])
        self.assertEqual(projection["tiles"][0]["slot"],0)
        self.assertNotIn("slot",projection["tiles"][1])
        self.assertEqual(projection["tiles"][2]["slot"],2)
        self.assertNotIn("light.bedroom",json.dumps(projection))
        self.assertEqual(self.lan_request(port,"/api/screen/state?slot=0",read_key)[0],403)
        self.assertEqual(self.lan_request(port,"/api/screen/state?slot=1",key)[0],403)
        self.assertEqual(self.lan_request(port,"/api/screen/state?slot=2",key)[0],403)
        self.assertEqual(self.lan_request(port,"/api/screen/state?slot=0&entity=light.any",key)[0],400)
        with patch.object(server,"ha",return_value={"state":"on","entity_id":"light.bedroom"}) as state_read:
            state, body = self.lan_request(port,"/api/screen/state?slot=0",key)
            self.assertEqual((state,json.loads(body)),(200,{"value":"on"}))
            state_read.assert_called_once_with("states/light.bedroom")
        self.ha.reset_mock()
        self.assertEqual(action(key,1,"turn_on"),403)
        self.assertEqual(action(key,2,"turn_on"),403)
        self.assertEqual(action(key,0,"press"),403)
        self.assertEqual(action(key,True,"turn_on"),400)
        self.assertEqual(action(key,0,"turn_off",**{"Sec-Fetch-Site":"cross-site"}),403)
        self.ha.assert_not_called()
        self.assertEqual(action(key,0,"turn_off"),204)
        self.assertEqual(action(key,0,"turn_off"),429)
        self.ha.assert_called_once_with("services/light/turn_off", {"entity_id":"light.bedroom"})
        now[0] += 1
        self.assertEqual(action(key,0,"turn_on"),204)
        self.assertEqual(action(key,2,"press"),204)
        self.assertEqual(action(key,2,"press"),429)
        self.assertEqual(sum(call.args[0]=="services/input_button/press" for call in self.ha.call_args_list),1)
        self.assertEqual(self.call("POST","/api/lan",{"panel":"controls","action":"stop"},headers)[0],200)
        self.assertEqual(action(key,0,"turn_off"),403)

    def test_sluk_alt_requires_configured_lights_permission_and_confirmation(self):
        port, _now = self.start_fixture()
        server.OPTIONS.write_text('{"lan_display": true}')
        cfg = json.loads(self.call("GET", "/api/panels")[1])
        headers = {"X-Panel-CSRF": cfg["csrf"]}
        panel = {"id":"p","name":"Panel","theme":"warm","tiles":[]}
        self.assertEqual(self.call("POST", "/api/panels", {"panels":[panel],"revision":cfg["revision"]}, headers)[0],200)
        configure = lambda ids: self.call("POST","/api/lan/lights-off",{"panel":"p","lights":ids},headers)[0]
        self.assertEqual(configure(["switch.bad"]),400)
        self.assertEqual(configure(["light.bedroom"]),200)
        start = lambda yes: json.loads(self.call("POST","/api/lan",{"panel":"p","action":"start","controls":yes},headers)[1])["key"]
        readonly = start(False)
        endpoint = "/api/screen/lights-off"
        self.assertEqual(self.lan_request(port,endpoint,readonly,"POST",{"confirm":True})[0],403)
        self.assertNotIn("lightsOff",json.loads(self.lan_request(port,"/api/screen",readonly)[1]))
        allowed = start(True)
        self.assertEqual(json.loads(self.lan_request(port,"/api/screen",allowed)[1])["lightsOff"],["Bedroom"])
        self.ha.reset_mock()
        self.assertEqual(self.lan_request(port,endpoint,allowed,"POST",{"confirm":False})[0],400)
        self.assertEqual(self.lan_request(port,endpoint,allowed,"POST",{"confirm":True,"lights":["light.other"]})[0],400)
        self.ha.assert_not_called()
        self.assertEqual(self.lan_request(port,endpoint,allowed,"POST",{"confirm":True})[0],200)
        self.ha.assert_called_once_with("services/light/turn_off",{"entity_id":["light.bedroom"]})
        self.assertEqual(configure([]),200)
        self.assertEqual(self.lan_request(port,endpoint,allowed,"POST",{"confirm":True})[0],403)

    def test_night_action_only_runs_the_saved_automation_with_conditions(self):
        port, _now = self.start_fixture()
        server.OPTIONS.write_text('{"lan_display": true}')
        self.ha.return_value.append({"entity_id":"automation.test_night","state":"on","attributes":{"friendly_name":"Testnat"}})
        cfg = json.loads(self.call("GET", "/api/panels")[1])
        headers = {"X-Panel-CSRF": cfg["csrf"]}
        panel = {"id":"p","name":"Panel","theme":"warm","tiles":[]}
        self.assertEqual(self.call("POST", "/api/panels", {"panels":[panel],"revision":cfg["revision"]}, headers)[0],200)
        configure = lambda mode,entity: self.call("POST","/api/lan/night",{"panel":"p","mode":mode,"automation":entity},headers)[0]
        self.assertEqual(configure("automation","light.bad"),400)
        self.assertEqual(configure("lights",""),409)
        self.assertEqual(configure("automation","automation.test_night"),200)
        start = lambda yes: json.loads(self.call("POST","/api/lan",{"panel":"p","action":"start","controls":yes},headers)[1])["key"]
        readonly = start(False)
        endpoint = "/api/screen/night"
        self.assertEqual(self.lan_request(port,endpoint,readonly,"POST",{"confirm":True})[0],403)
        self.assertNotIn("night",json.loads(self.lan_request(port,"/api/screen",readonly)[1]))
        allowed = start(True)
        self.assertEqual(json.loads(self.lan_request(port,"/api/screen",allowed)[1])["night"],{"mode":"automation","names":["Testnat"]})
        self.ha.reset_mock()
        rows = self.ha.return_value
        self.ha.side_effect = lambda path,data=None: {"state":"on"} if path == "states/automation.test_night" else rows
        self.assertEqual(self.lan_request(port,endpoint,allowed,"POST",{"confirm":False})[0],400)
        self.assertEqual(self.lan_request(port,endpoint,allowed,"POST",{"confirm":True,"automation":"automation.other"})[0],400)
        self.ha.assert_not_called()
        self.assertEqual(self.lan_request(port,endpoint,allowed,"POST",{"confirm":True})[0],200)
        self.ha.assert_any_call("services/automation/trigger",{"entity_id":"automation.test_night","skip_condition":False})
        self.assertEqual(configure("off",""),200)
        self.assertEqual(self.lan_request(port,endpoint,allowed,"POST",{"confirm":True})[0],403)

# Reuse the fixture, but do not run the inherited suite a second time.
for name in vars(Base):
    if name.startswith("test_"):
        setattr(LanScreenTest, name, None)
del Base
