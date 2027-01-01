import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "nest_panel"))
import server
from panel_profiles import level_for

class PanelLevelTest(unittest.TestCase):
    def test_only_supported_toggle_on_this_panel_is_adjustable(self):
        fan={"kind":"toggle","entity_id":"fan.bedroom"}
        row={"state":"on","attributes":{"supported_features":1,"percentage":44}}
        panel={"id":"p","tiles":[fan,{"kind":"value","entity_id":"fan.other"}]}
        self.assertEqual(level_for(fan,row),{"kind":"fan","value":44})
        with patch.object(server,"stored_panels",return_value=[panel]),patch.object(server,"ha",return_value=row) as ha:
            self.assertEqual(server.perform_level("p",1,60,lambda:True),403)
            self.assertEqual(server.perform_level("p",0,101,lambda:True),403)
            self.assertEqual(server.perform_level("p",0,60,lambda:False),429)
            self.assertEqual(server.perform_level("p",0,60,lambda:True),204)
            ha.assert_called_with("services/fan/set_percentage",{"entity_id":"fan.bedroom","percentage":60})
        self.assertIsNone(level_for(fan,{"state":"on","attributes":{"supported_features":0}}))

    def test_discrete_fans_expose_steps_without_guessing_from_percentage(self):
        fan={"kind":"toggle","entity_id":"fan.bedroom"}
        for step in (100 / 3, 33.3):
            row={"state":"on","attributes":{"supported_features":1,"percentage":67,"percentage_step":step}}
            self.assertEqual(level_for(fan,row),{"kind":"fan","value":67,"speed_count":3})
            row["state"]="off"
            self.assertEqual(level_for(fan,row),{"kind":"fan","value":0,"speed_count":3})
        self.assertEqual(level_for(fan,{"state":"on","attributes":
            {"supported_features":1,"percentage":50,"speed_count":4}}),
            {"kind":"fan","value":50,"speed_count":4})
        for step in (1, 21, True, float("nan")):
            row={"state":"on","attributes":{"supported_features":1,"percentage":50,"percentage_step":step}}
            self.assertEqual(level_for(fan,row),{"kind":"fan","value":50})

    def test_on_off_only_light_has_no_level(self):
        light={"kind":"toggle","entity_id":"light.wall"}
        self.assertIsNone(level_for(light,{"state":"off","attributes":{"supported_color_modes":["onoff"]}}))
        self.assertEqual(level_for(light,{"state":"off","attributes":{"supported_color_modes":["color_temp"]}}),
                         {"kind":"light","value":0})
