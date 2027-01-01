import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "nest_panel"))
from panel_profiles import clean_panels, compact_history, display_payload

class GraphHistoryTest(unittest.TestCase):
    def test_screen_rows_are_optional_and_bounded(self):
        pattern = re.compile(r"[a-z_]+\.[a-z_]+")
        profile = {"id":"p","name":"Panel","theme":"warm","tiles":[],
                   "layout":{"columns":4,"gap":"normal","rows":6}}
        self.assertEqual(clean_panels([profile],pattern)[0],profile)
        for invalid in (0,7,True,2.5):
            profile["layout"]["rows"]=invalid
            with self.assertRaises(ValueError):
                clean_panels([profile],pattern)
        del profile["layout"]["rows"]
        self.assertEqual(clean_panels([profile],pattern)[0],profile)

    def test_compact_layout_preserves_numeric_button_height(self):
        pattern = re.compile(r"^[a-z_]+\.[a-z_]+$")
        profile = {"id":"p","name":"Panel","theme":"warm","tiles":[],
                   "layout":{"columns":6,"gap":"compact","compact_controls":True,"button_height":22}}
        self.assertEqual(clean_panels([profile],pattern)[0],profile)
        for invalid in (21,45,True,22.5):
            profile["layout"]["button_height"]=invalid
            with self.assertRaises(ValueError):
                clean_panels([profile],pattern)

    def test_separate_night_clock_is_preserved_without_enabling_night_mode(self):
        pattern = re.compile(r"^[a-z_]+\.[a-z_]+$")
        profile = {"id":"p","name":"Panel","theme":"warm","tiles":[],
                   "clock":{"style":"digital","night_style":"analog"}}
        self.assertEqual(clean_panels([profile],pattern)[0],profile)
        profile["clock"]["night_style"] = "alien"
        with self.assertRaises(ValueError):
            clean_panels([profile],pattern)

    def test_analog_clock_size(self):
        pattern = re.compile(r"^[a-z_]+\.[a-z_]+$")
        profile = {"id":"p","name":"Panel","theme":"warm","tiles":[]}
        for size in ("small","normal","large"):
            profile["clock"] = {"style":"analog","size":size}
            self.assertEqual(clean_panels([profile],pattern)[0]["clock"], profile["clock"])
        for invalid in ({"style":"digital","size":"large"},{"style":"analog","size":"enormous"}):
            profile["clock"] = invalid
            with self.assertRaises(ValueError):
                clean_panels([profile],pattern)

    def test_profile_keeps_custom_graph_height_and_enforces_range(self):
        pattern = re.compile(r"sensor\.[a-z_]+")
        item = {"entity_id":"sensor.test","section":"Klima","label":"Test","kind":"graph","appearance":{"graph":126}}
        profile = {"id":"p","name":"Panel","theme":"warm","tiles":[item]}
        self.assertEqual(clean_panels([profile],pattern)[0],profile)
        for height in (47,241,True):
            item["appearance"]["graph"] = height
            with self.assertRaises(ValueError):
                clean_panels([profile],pattern)
        item["appearance"]["graph"] = 126
        item["kind"] = "value"
        with self.assertRaises(ValueError):
            clean_panels([profile],pattern)

    def test_card_rows_and_style_are_optional_bounded_and_projected(self):
        pattern = re.compile(r"light\.[a-z_]+")
        item = {"entity_id":"light.test","section":"Hjem","label":"Test","size":"wide",
                "appearance":{"rows":3,"height":120},"card_style":"tinted"}
        profile = {"id":"p","name":"Panel","theme":"warm","tiles":[item]}
        parsed = clean_panels([profile],pattern)[0]
        self.assertEqual(parsed,profile)
        tile = display_payload(parsed,{},lambda _,e:e)["tiles"][0]
        self.assertEqual((tile["size"],tile["appearance"]["rows"],tile["card_style"]),("wide",3,"tinted"))
        for invalid in (1,4,True,"2"):
            item["appearance"]["rows"] = invalid
            with self.assertRaises(ValueError):
                clean_panels([profile],pattern)
        item["appearance"]["rows"]=2
        item["card_style"]="unsupported"
        with self.assertRaises(ValueError):
            clean_panels([profile],pattern)

    def test_graph_is_optional_and_old_tiles_are_kept(self):
        pattern = re.compile(r"(sensor|light)\.[a-z_]+")
        item = {"entity_id":"sensor.test","section":"Klima","label":"Test"}
        profile = {"id":"p","name":"Panel","theme":"warm","tiles":[item]}
        self.assertEqual(clean_panels([profile],pattern),[profile])
        profile["tiles"] = [{**item,"kind":"graph"}]
        parsed = clean_panels([profile],pattern)[0]
        self.assertEqual(display_payload(parsed,{},lambda _,e:e,{"sensor.test":[[0.5, 14]]})["tiles"][0]["graph"],[[0.5,14]])
        profile["tiles"][0]["entity_id"] = "light.test"
        with self.assertRaises(ValueError):
            clean_panels([profile], pattern)

    def test_history_is_time_resolved_and_omits_nonfinite_or_unselected(self):
        result = compact_history([
            [{"entity_id":"sensor.test","state":"21.2","last_changed":"1970-01-01T00:00:20Z"},
             {"state":"23.1","last_changed":"1970-01-01T00:00:20.1Z"},
             {"state":"NaN","last_changed":"1970-01-01T00:00:25Z"},
             {"state":"24.5","last_changed":"1970-01-01T00:00:30Z"}],
            [{"entity_id":"sensor.private","state":"123","last_changed":"1970-01-01T00:00:15Z"}]
        ], ["sensor.test"], 0, 60)
        self.assertEqual(result, {"sensor.test":[[0.335,23.1],[0.5,24.5]]})

    def test_toggle_icons_are_domain_specific_and_override_is_optional(self):
        pattern = re.compile(r"(light|switch|fan|input_boolean)\.[a-z_]+")
        item = {"entity_id":"switch.test","section":"Hjem","label":"Kontakt","kind":"toggle"}
        profile = {"id":"p","name":"Panel","theme":"warm","tiles":[item]}
        parsed = clean_panels([profile],pattern)[0]
        self.assertEqual(parsed,profile)
        self.assertEqual(display_payload(parsed,{},lambda _,e:e)["tiles"][0]["icon"],"switch")
        item["visual"] = "bulb"
        parsed = clean_panels([profile],pattern)[0]
        self.assertEqual(display_payload(parsed,{},lambda _,e:e)["tiles"][0]["icon"],"bulb")
        item["kind"] = "value"
        with self.assertRaises(ValueError):
            clean_panels([profile],pattern)

    def test_layout_and_card_size_are_validated_and_projected(self):
        pattern = re.compile(r"light\.[a-z_]+")
        item = {"entity_id":"light.test","section":"Hjem","label":"Lys","size":"wide"}
        profile = {"id":"p","name":"Panel","theme":"warm","tiles":[item],
                   "layout":{"columns":4,"gap":"spacious"}}
        parsed = clean_panels([profile],pattern)[0]
        display = display_payload(parsed,{},lambda _,e:e)
        self.assertEqual(display["layout"],{"columns":4,"gap":"spacious"})
        self.assertEqual(display["tiles"][0]["size"],"wide")
        profile["layout"]["columns"] = True
        with self.assertRaises(ValueError):
            clean_panels([profile],pattern)

    def test_schedule_is_sorted_and_rejects_duplicate_or_invalid_times(self):
        pattern = re.compile(r"light\.[a-z_]+")
        item = {"entity_id":"light.test","section":"Hjem","label":"Lys"}
        profile = {"id":"p","name":"Panel","theme":"warm","tiles":[item],
                   "schedule":[{"at":"22:00","theme":"dim"},{"at":"07:00","theme":"day"}]}
        parsed = clean_panels([profile],pattern)[0]
        self.assertEqual(display_payload(parsed,{},lambda _,e:e)["schedule"][0],{"at":"07:00","theme":"day"})
        profile["schedule"][0]["at"] = "07:00"
        with self.assertRaises(ValueError):
            clean_panels([profile],pattern)
        profile["schedule"][0]["at"] = "24:00"
        with self.assertRaises(ValueError):
            clean_panels([profile],pattern)
