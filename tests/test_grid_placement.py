import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "nest_panel"))
from panel_profiles import clean_panels, display_payload


class GridPlacementTest(unittest.TestCase):
    def setUp(self):
        self.card = {"entity_id": "sensor.test", "label": "Test", "section": "Hjem",
                     "kind": "graph", "size": "span4", "appearance": {"rows": 5},
                     "placement": {"column": 2, "row": 4}}
        self.panel = {"id": "test", "name": "Test", "theme": "warm", "tiles": [self.card],
                      "layout": {"columns": 6, "gap": "normal", "rows": 6}}
        self.pattern = re.compile(r"[a-z_]+\.[a-z_]+")

    def test_round_trip_and_legacy_card(self):
        clean = clean_panels([self.panel], self.pattern)[0]
        self.assertEqual(clean["tiles"][0], self.card)
        public = display_payload(clean, {}, "Test")["tiles"][0]
        for key in ("size", "appearance", "placement"):
            self.assertEqual(public[key], self.card[key])
        self.card.pop("placement")
        self.assertNotIn("placement", clean_panels([self.panel], self.pattern)[0]["tiles"][0])

    def test_out_of_range_and_malformed_placement(self):
        for value in (None, {}, {"column": 0, "row": 1}, {"column": 7, "row": 1},
                      {"column": True, "row": 1}, {"column": 1, "row": 25},
                      {"column": 1, "row": 1, "x": 3}):
            with self.subTest(value=value):
                self.card["placement"] = value
                with self.assertRaisesRegex(ValueError, "Invalid card placement"):
                    clean_panels([self.panel], self.pattern)

    def test_fractional_rows_round_trip_and_reject_other_fractions(self):
        for rows in (.25, .5, .75, 4):
            self.card["appearance"]["rows"] = rows
            self.card["placement"]["row"] = 1.75
            [profile] = clean_panels([self.panel], self.pattern)
            tile = display_payload(profile, {}, "Test")["tiles"][0]
            self.assertEqual(tile["appearance"]["rows"], rows)
            self.assertEqual(tile["placement"]["row"], 1.75)
        for rows in (.1, 1.25, 4.5, True, "0.5"):
            with self.subTest(rows=rows), self.assertRaisesRegex(ValueError, "Card appearance"):
                self.card["appearance"]["rows"] = rows
                clean_panels([self.panel], self.pattern)
        self.card["appearance"]["rows"] = .25
        self.card["placement"]["row"] = 1.4
        with self.assertRaisesRegex(ValueError, "Invalid card placement"):
            clean_panels([self.panel], self.pattern)
