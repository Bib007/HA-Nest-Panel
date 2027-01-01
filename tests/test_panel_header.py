import re
import sys
import unittest
from pathlib import Path

sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "nest_panel"))
from panel_profiles import clean_panels, display_payload

class PanelHeaderTest(unittest.TestCase):
    def setUp(self):
        self.profile={"id":"p","name":"Panel","theme":"warm","tiles":[]}
        self.pattern=re.compile(r"light\.[a-z_]+")

    def test_optional_header_and_projection(self):
        self.assertEqual(clean_panels([self.profile],self.pattern),[self.profile])
        self.assertNotIn("header",display_payload(self.profile,{},lambda _,e:e))
        for clock in ("left","center","right","hidden"):
            self.profile["header"]={"clock":clock,"date":"iso","note":" Local note ","title":False}
            saved=clean_panels([self.profile],self.pattern)[0]
            self.assertEqual(saved["header"],{"clock":clock,"date":"iso","note":"Local note","title":False})
            self.assertEqual(display_payload(saved,{},lambda _,e:e)["header"],saved["header"])

    def test_rejects_bad_options_and_text(self):
        for header in ([], {"clock":"floating"},{"date":"invalid"},{"note":"x"*33},{"title":1},{"bogus":True}):
            self.profile["header"]=header
            with self.assertRaises(ValueError):
                clean_panels([self.profile],self.pattern)
