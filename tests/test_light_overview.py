import re
import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "nest_panel"))
from panel_profiles import clean_panels, display_payload

class LightOverviewTest(unittest.TestCase):
    def setUp(self):
        self.ids = [f"light.sample_{i}" for i in range(10)]
        self.tile = {"kind":"lights","entity_ids":self.ids,"label":"","section":"Lys"}
        self.profile = {"id":"p","name":"Panel","theme":"warm","tiles":[self.tile]}
        self.current = {e:{"state":"off"} for e in self.ids}
        self.pattern = re.compile(r"(light|switch)\.[a-z_0-9]+")
    def render(self):
        parsed = clean_panels([self.profile],self.pattern)[0]
        return display_payload(parsed,self.current,lambda row,entity:row.get("name",entity.rsplit(".",1)[-1]),controls=True)["tiles"][0]
    def test_selected_lights_report_count_names_and_offline_separately(self):
        self.current[self.ids[3]] = {"state":"on","name":"Stue væg"}
        self.current["light.not_selected"] = {"state":"on","name":"Må ikke vises"}
        self.current[self.ids[4]] = {"state":"unavailable"}
        tile=self.render()
        self.assertEqual(tile["value"],"1 lys mangler")
        self.assertEqual(tile["lights"], {"on":["Stue væg"],"unknown":1})
        self.assertNotIn("slot",tile)
        self.assertNotIn("light.",str(tile))
        self.current[self.ids[3]] = {"state":"off"}
        self.assertEqual(self.render()["value"],"Ikke alle lys svarer")
        self.current[self.ids[4]] = {"state":"off"}
        self.assertEqual(self.render()["value"],"Alle valgte lys er slukket")
    def test_name_limit_preserves_count_and_unavailable_warning(self):
        self.current[self.ids[0]] = {"state":"on","name":"Stue"}
        self.current[self.ids[1]] = {"state":"on","name":"Køkken"}
        self.current[self.ids[2]] = {"state":"unavailable"}
        self.tile["name_limit"] = 2
        self.assertEqual(self.render()["lights"],{"on":["Stue","Køkken"],"unknown":1})
        for limit in (1, 0):
            self.tile["name_limit"] = limit
            tile = self.render()
            self.assertEqual(tile["value"],"2 lys mangler")
            self.assertEqual(tile["lights"],{"on":[],"unknown":1})
        for limit in (-1, 49, True, 1.5):
            self.tile["name_limit"] = limit
            with self.assertRaises(ValueError):
                self.render()

    def test_duplicate_lights_are_counted_once_and_other_domains_rejected(self):
        self.current[self.ids[0]] = {"state":"on","name":"Stue væg"}
        self.tile["entity_ids"] += [self.ids[0]]
        self.assertEqual(self.render()["lights"]["on"],["Stue væg"])
        self.tile["entity_ids"].append("switch.not_a_light")
        with self.assertRaises(ValueError):
            self.render()

    def test_english_payload_uses_english_defaults_but_not_for_custom_names(self):
        current = {self.ids[0]:{"state":"on"}}
        def label(_row,_entity):
            return "Stue væg"
        self.tile["label"] = "Aftenlys"
        tile = display_payload(self.profile,current,label,lang="en")["tiles"][0]
        self.assertEqual(tile["label"],"Aftenlys")
        self.assertEqual(tile["value"],"1 light is still on")
        self.assertEqual(tile["lights"]["on"],["Stue væg"])
        self.tile["label"] = ""
        tile = display_payload(self.profile,current,label,lang="en")["tiles"][0]
        self.assertEqual(tile["label"],"Lights left on")

    def test_openings_keep_separate_status_and_no_control_slots(self):
        pattern=re.compile(r"(light|switch|binary_sensor)\.[a-z_0-9]+")
        self.profile["tiles"]=[{"kind":"openings","section":"Lys","label":"Vinduer","tab_alert":True,
                                "entity_ids":["binary_sensor.front","binary_sensor.back","binary_sensor.porch"]}]
        parsed=clean_panels([self.profile],pattern)[0]
        states={"binary_sensor.front":{"state":"on"}, "binary_sensor.back":{"state":"off"}}
        tile=display_payload(parsed,states,lambda row,entity:entity.split(".")[-1],controls=True)["tiles"][0]
        self.assertEqual(tile["value"],"1 af 3 åbne · 1 uden forbindelse")
        self.assertTrue(tile["tabAlert"])
        self.assertNotIn("slot",tile)
        self.assertEqual([x["state"] for x in tile["overview"]["items"]],["on","off","unknown"])
        self.profile["tiles"][0]["entity_ids"].append("switch.garage")
        with self.assertRaises(ValueError):
            clean_panels([self.profile],pattern)
