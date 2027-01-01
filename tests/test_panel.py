import http.client
import json
import sys
import tempfile
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "nest_panel"))
import server

class PanelTest(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        options = Path(temp.name) / "options.json"
        options.write_text(json.dumps({"entities": ["light.bedroom"], "control_key": "test-key-not-a-secret"}))
        for name, value in {"OPTIONS": options, "SETTINGS": options.with_name("panel.json"),
                            "PROFILES": options.with_name("panels.json"),
                            "LANGUAGE_SETTINGS": options.with_name("language.json")}.items():
            self.enterContext(patch.object(server, name, value))
        self.ha = self.enterContext(patch.object(server, "ha", return_value=[
            {"entity_id": "light.bedroom", "state": "on", "attributes": {"friendly_name": "Bedroom"}},
            {"entity_id": "fan.bedroom", "state": "off", "attributes": {}},
        ]))
        self.httpd = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        worker = threading.Thread(target=self.httpd.serve_forever)
        worker.start()
        self.addCleanup(worker.join)
        self.addCleanup(self.httpd.server_close)
        self.addCleanup(self.httpd.shutdown)

    def call(self, method, url, data=None, headers=None):
        with_connection = http.client.HTTPConnection("127.0.0.1", self.httpd.server_port, timeout=3)
        try:
            with_connection.request(method, url, None if data is None else json.dumps(data),
                                    {"Content-Type": "application/json", **(headers or {})})
            response = with_connection.getresponse()
            return response.status, response.read()
        finally:
            with_connection.close()

    def ingress(self):
        self.enterContext(patch.object(server, "INGRESS_IP", "127.0.0.1"))

    def test_direct_access_denied_even_with_forwarded_address(self):
        headers = {"X-Forwarded-For": "172.30.32.2", "X-Panel-CSRF": server.CSRF}
        for path in ("/", "/api/states", "/api/entities", "/setup.html", "/api/config", "/api/panels", "/api/display?panel=bedroom"):
            self.assertEqual(self.call("GET", path, headers=headers)[0], 403)
        self.assertEqual(self.call("POST", "/api/config", {"entities": []}, headers)[0], 403)
        self.ha.assert_not_called()

    def test_graphical_config_can_change_selection_without_yaml(self):
        self.ingress()
        self.assertIn(b"setup.js", self.call("GET", "/setup.html")[1])
        self.assertIn(b"fan.bedroom", self.call("GET", "/api/entities")[1])
        self.assertNotIn(b"fan.bedroom", self.call("GET", "/api/states")[1])
        cfg = json.loads(self.call("GET", "/api/config")[1])
        self.assertEqual(set(cfg), {"entities", "csrf"})
        headers = {"X-Panel-CSRF": cfg["csrf"], "Sec-Fetch-Site": "same-origin"}
        self.assertEqual(self.call("POST", "/api/config", {"entities": ["fan.bedroom"]}, headers)[0], 200)
        self.assertEqual(server.read_json(server.SETTINGS), {"entities": ["fan.bedroom"]})
        self.assertNotIn(b"light.bedroom", self.call("GET", "/api/states")[1])
        self.assertIn(b"fan.bedroom", self.call("GET", "/api/states")[1])

    def test_config_changes_fail_closed(self):
        self.ingress()
        body = {"entities": ["fan.bedroom"]}
        self.assertEqual(self.call("POST", "/api/config", body)[0], 403)
        headers = {"X-Panel-CSRF": server.CSRF, "Sec-Fetch-Site": "cross-site"}
        self.assertEqual(self.call("POST", "/api/config", body, headers)[0], 403)
        self.assertEqual(self.call("POST", "/api/config", {"entities": ["light.unknown"]},
                                   {"X-Panel-CSRF": server.CSRF})[0], 400)
        self.assertFalse(server.SETTINGS.exists())

    def test_locale_defaults_to_english_and_rejects_untrusted_writes(self):
        self.ingress()
        self.assertIn(b'<html lang="en">',self.call("GET","/builder.html")[1])
        self.assertEqual(self.call("POST","/api/language",{"language":"da"})[0],403)
        headers = {"X-Panel-CSRF":server.CSRF,"Sec-Fetch-Site":"same-origin"}
        self.assertEqual(self.call("POST","/api/language",{"language":"fr"},headers)[0],400)
        self.assertEqual(self.call("POST","/api/language",{"language":"da"},headers)[0],200)
        self.assertIn(b'<html lang="da">',self.call("GET","/settings.html")[1])
        self.assertEqual(self.call("POST","/api/language",{"language":"en"},headers)[0],200)
        self.assertIn(b'<html lang="en">',self.call("GET","/display.html")[1])

    def test_control_requires_both_key_and_configured_entity(self):
        self.ingress()
        self.ha.reset_mock()
        full = {"X-Panel-CSRF": server.CSRF, "X-Panel-Key": "test-key-not-a-secret"}
        self.assertEqual(self.call("POST", "/api/control", {"entity_id": "light.bedroom", "action": "turn_off"},
                                   {"X-Panel-CSRF": server.CSRF})[0], 403)
        self.assertEqual(self.call("POST", "/api/control", {"entity_id": "fan.bedroom", "action": "turn_off"}, full)[0], 403)
        self.ha.assert_not_called()
        self.assertEqual(self.call("POST", "/api/control", {"entity_id": "light.bedroom", "action": "turn_off"}, full)[0], 200)
        self.ha.assert_called_once_with("services/light/turn_off", {"entity_id": "light.bedroom"})

    def test_multiple_profiles_do_not_change_original_panel_or_export_entity_ids(self):
        self.ingress()
        setup = json.loads(self.call("GET", "/api/panels")[1])
        headers = {"X-Panel-CSRF": setup["csrf"], "Sec-Fetch-Site": "same-origin"}
        body = {"revision": setup["revision"], "panels": [
            {"id": "bedroom", "name": "Bedroom", "theme": "warm", "tiles":[
                {"entity_id": "light.bedroom", "label": "Lamp", "section":"Lys"}]},
            {"id": "air", "name": "Air", "theme": "night", "tiles":[
                {"entity_id":"fan.bedroom", "label":"Fan", "section":"Klima"}]}]}
        status, response = self.call("POST", "/api/panels", body, headers)
        self.assertEqual(status, 200)
        self.assertNotEqual(json.loads(response)["revision"], setup["revision"])
        self.assertEqual(self.call("POST", "/api/panels", body, headers)[0], 409)
        self.assertEqual(json.loads(self.call("GET", "/api/panels")[1])["panels"], body["panels"])
        self.assertEqual(server.configured(), ["light.bedroom"])
        self.assertEqual(self.call("GET", "/api/display?panel=unknown")[0], 404)
        self.assertEqual(self.call("GET", "/api/display?panel=bedroom&panel=air")[0], 400)
        self.assertEqual(self.call("GET", "/cast.html")[0], 404)
        status, response = self.call("GET", "/api/display?panel=air")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(response), {"version":1,"name":"Air","theme":"night","lang":"en","tiles":[
            {"label":"Fan","section":"Klima","value":"off","unit":""}]})
        self.assertNotIn(b"fan.bedroom", response)

    def test_unknown_entities_and_duplicate_profile_ids_fail_closed(self):
        self.ingress()
        setup = json.loads(self.call("GET", "/api/panels")[1])
        headers = {"X-Panel-CSRF": setup["csrf"]}
        panel = {"id":"bedroom","name":"Panel","theme":"night","tiles":[
            {"entity_id":"sensor.unknown","label":"","section":"Klima"}]}
        self.assertEqual(self.call("POST","/api/panels",{"panels":[panel],"revision":setup["revision"]},headers)[0],400)
        panel["tiles"] = []
        self.assertEqual(self.call("POST","/api/panels",{"panels":[panel,panel],"revision":setup["revision"]},headers)[0],400)
        self.assertFalse(server.PROFILES.exists())

if __name__ == "__main__":
    unittest.main()
