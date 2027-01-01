import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "nest_panel"))
from panel_profiles import clean_panels, display_payload
from server import clean_night

class GoodnightPreviewTest(unittest.TestCase):
    def test_notice_supports_multiline_and_rejects_bad_input(self):
        plan = {"mode":"notice", "note":"  Sov godt!\r\nVi ses i morgen.  "}
        self.assertEqual(clean_night(plan)["note"],"Sov godt!\nVi ses i morgen.")
        self.assertEqual(clean_night({"mode":"notice","note":"Legacy note"}),{"mode":"notice","note":"Legacy note"})
        for value in (33, "x"*241, "\n".join(["a"]*6), "Bad\x00note", "Bad\tspace"):
            with self.assertRaises(ValueError):
                clean_night({"mode":"notice","note":value})

    def test_only_panel_action_cards_accept_30px_height(self):
        pattern=re.compile(r"light\.[a-z_]+")
        item={"kind":"panel_action","action":"night","label":"Godnat","section":"Hjem","appearance":{"height":30}}
        profile={"id":"p","name":"Panel","theme":"warm","tiles":[item]}
        actual=clean_panels([profile],pattern)[0]
        self.assertEqual(display_payload(actual,{},lambda _,e:e)["tiles"][0]["appearance"],{"height":30})
        item["appearance"]["height"]=29
        with self.assertRaises(ValueError):
            clean_panels([profile],pattern)
        profile["tiles"]=[{"entity_id":"light.test","label":"Light","section":"Hjem","appearance":{"height":30}}]
        with self.assertRaises(ValueError):
            clean_panels([profile],pattern)
