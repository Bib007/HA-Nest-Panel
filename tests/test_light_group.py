import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "nest_panel"))
import server
from panel_profiles import clean_panels, display_payload

class LightGroupTest(unittest.TestCase):
    def setUp(self):
        lights = ["light.hall","light.wall","light.hall"]
        self.panel = {"id":"p","name":"Panel","theme":"warm","tiles":[
            {"kind":"lights","entity_ids":lights,"section":"Lys","label":"Aftenlys","group_control":True},
            {"kind":"lights","entity_ids":["light.other"],"section":"Lys","label":"Kun status"}]}
        self.panel = clean_panels([self.panel],server.ENTITY)[0]  # Migrate former beta group cards.
        self.assertEqual(self.panel["tiles"][0]["kind"],"light_group")
        self.assertEqual(self.panel["tiles"][1]["kind"],"lights")

    def test_only_saved_group_members_and_only_with_grant(self):
        with patch.object(server,"stored_panels",return_value=[self.panel]), patch.object(server,"ha") as ha:
            self.assertEqual(server.perform_action("p",0,"turn_on",lambda:False),429)
            self.assertEqual(server.perform_action("p",1,"turn_on",lambda:True),403)
            self.assertEqual(server.perform_action("p",0,"press",lambda:True),403)
            ha.assert_not_called()
            self.assertEqual(server.perform_action("p",0,"turn_on",lambda:True),204)
            ha.assert_called_once_with("services/light/turn_on",{"entity_id":["light.hall","light.wall"]})
        with patch.object(server,"off_settings",return_value={}),patch.object(server,"night_settings",return_value={}):
            self.assertTrue(server.panel_can_control(self.panel))

    def test_mixed_light_and_switch_use_shared_home_assistant_action(self):
        self.panel["tiles"][0]["entity_ids"].append("switch.kitchen")
        self.panel=clean_panels([self.panel],server.ENTITY)[0]
        with patch.object(server,"stored_panels",return_value=[self.panel]),patch.object(server,"ha") as ha:
            self.assertEqual(server.perform_action("p",0,"turn_off",lambda:True),204)
            ha.assert_called_once_with("services/homeassistant/turn_off",
                                       {"entity_id":["light.hall","light.wall","switch.kitchen"]})
        self.panel["tiles"][0]["entity_ids"].append("fan.not_allowed")
        with self.assertRaises(ValueError):
            clean_panels([self.panel],server.ENTITY)

    def test_brightness_only_changes_available_dimmable_saved_lights(self):
        tile = self.panel["tiles"][0]
        tile["entity_ids"].extend(("switch.kitchen","light.offline","light.group"))
        dimmable = {"state":"on","attributes":{"supported_color_modes":["brightness"],"brightness":102}}
        current = {"light.wall":dimmable,
                   "light.hall":{"state":"on","attributes":{"supported_color_modes":["onoff"]}},
                   "light.offline":{**dimmable,"state":"unavailable"},
                   "light.other":dimmable,
                   "light.group":{**dimmable,"attributes":{**dimmable["attributes"],"entity_id":["light.other"]}},
                   "switch.kitchen":dimmable}
        shown = display_payload(self.panel,current,lambda r,e:"Lampe")["tiles"][0]
        self.assertEqual(shown["level"],{"kind":"light","value":40})
        self.assertNotIn("slot",shown)
        with patch.object(server,"stored_panels",return_value=[self.panel]),patch.object(server,"available",return_value=current),patch.object(server,"ha") as ha:
            self.assertEqual(server.perform_level("p",0,70,lambda:False),429)
            ha.assert_not_called()
            self.assertEqual(server.perform_level("p",0,70,lambda:True),204)
            ha.assert_called_once_with("services/light/turn_on",{"entity_id":["light.wall"],"brightness_pct":70})
            ha.reset_mock()
            self.assertEqual(server.perform_level("p",0,0,lambda:True),204)
            ha.assert_called_once_with("services/light/turn_off",{"entity_id":["light.wall"]})
            current.pop("light.wall")
            ha.reset_mock()
            self.assertEqual(server.perform_level("p",0,70,lambda:True),403)
            ha.assert_not_called()

    def test_mixed_does_not_confirm_all_and_no_id_on_display(self):
        current = {"light.wall":{"state":"on"},"light.hall":{"state":"off"}}
        with patch.object(server,"stored_panels",return_value=[self.panel]),patch.object(server,"available",return_value=current):
            self.assertEqual(server.read_toggle("p",0),"mixed")
            current["light.hall"]["state"]="on"
            self.assertEqual(server.read_toggle("p",0),"on")
            current["light.hall"]["state"]="unavailable"
            self.assertEqual(server.read_toggle("p",0),"unknown")
        shown=display_payload(self.panel,current,lambda r,e:"Lampe")["tiles"][0]
        self.assertEqual(shown["control"],"light_group")
        self.assertEqual(shown["groupState"],"unknown")
        self.assertEqual(shown["value"],"1 af 2 tændt · 1 uden forbindelse")
        self.assertNotIn("lights",shown)
        self.assertNotIn("slot",shown)
        self.assertNotIn("light.wall",str(shown))
        allowed=display_payload(self.panel,current,lambda r,e:"Lampe",controls=True)["tiles"][0]
        self.assertEqual(allowed["slot"],0)
