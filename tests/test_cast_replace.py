import sys
import unittest
from pathlib import Path
from unittest.mock import patch
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "nest_panel"))
import server
DASH = {"state":"playing","attributes":{"app_id":"84912283"}}
OTHER = {"state":"playing","attributes":{"app_id":"other-app"}}
OFF = {"state":"off","attributes":{}}
BACKDROP = {"state":"idle","attributes":{"app_id":"E8C28D3C"}}

class CastReplaceTest(unittest.TestCase):
    def test_refuses_to_stop_other_app(self):
        with patch.object(server,"ha",return_value=OTHER) as ha:
            self.assertFalse(server.free_dashcast("media_player.hub"))
            ha.assert_called_once_with("states/media_player.hub")

    def test_replaces_only_after_quit_and_checks_for_new_playback(self):
        for observed, expected in [(OFF,True),(BACKDROP,True),(OTHER,False)]:
            with patch.object(server,"ha",side_effect=[DASH,[],observed]) as ha, patch.object(server,"sleep"):
                self.assertEqual(server.free_dashcast("media_player.hub"),expected)
                ha.assert_any_call("services/media_player/turn_off",{"entity_id":"media_player.hub"})
