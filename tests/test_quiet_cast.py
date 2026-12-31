import sys
import unittest
from pathlib import Path
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "nest_panel"))
from quiet_cast import quiet_cast

class QuietCastTest(unittest.TestCase):
    def setUp(self):
        self.events = []
        self.level = 0.4
        self.state = "idle"
        self.muted = False
        self.app = None

    def ha(self, path, body=None):
        if path == "states/media_player.hub":
            return {"state": self.state, "attributes":{"volume_level":self.level,
                    "is_volume_muted":self.muted,"app_name":self.app}}
        if path == "services/media_player/volume_set":
            assert body["entity_id"] == "media_player.hub"
            self.level = body["volume_level"]
            self.events.append(self.level)
            return
        raise AssertionError(path)

    def start(self, action):
        return quiet_cast(self.ha,"media_player.hub",action,lambda _:None,lambda:False)

    def cast(self):
        self.events.append("cast")
        self.state, self.app = "playing", "DashCast"

    def test_lower_before_cast_and_restore_exact_volume(self):
        self.assertEqual(self.start(self.cast), "restored")
        self.assertEqual(self.events,[0.05,"cast",0.4])

    def test_muted_off_or_already_quiet_skips_volume_commands(self):
        for state, level, muted in [("idle",0.4,True),("off",0.4,True),("idle",0.02,False)]:
            self.state,self.level,self.muted = state,level,muted
            self.events = []
            self.assertEqual(self.start(self.cast),"unchanged")
            self.assertEqual(self.events,["cast"])

    def test_off_is_a_powered_cast_waiting_for_a_receiver(self):
        self.state = "off"
        self.assertEqual(self.start(self.cast), "restored")
        self.assertEqual(self.events,[0.05,"cast",0.4])

    def test_reports_when_device_does_not_apply_volume_command(self):
        original = self.ha
        def ignored(path, body=None):
            if path == "services/media_player/volume_set":
                self.events.append("ignored")
                return None
            return original(path, body)
        self.ha = ignored
        self.assertEqual(self.start(self.cast),"not-dimmed")
        self.assertEqual(self.events,["ignored","cast"])

    def test_user_change_and_other_playback_are_not_overwritten(self):
        def changed():
            self.cast()
            self.level = 0.15
        self.assertEqual(self.start(changed),"volume-changed")
        self.assertEqual(self.level,0.15)
        self.state,self.level,self.events = "idle",0.4,[]
        def other():
            self.cast()
            self.app = "Radio"
        self.assertEqual(self.start(other),"unconfirmed")
        self.assertEqual(self.events,[0.05,"cast"])

    def test_restores_even_if_cast_fails(self):
        def failed():
            raise OSError("test failure")
        with self.assertRaises(OSError):
            self.start(failed)
        self.assertEqual(self.events,[0.05,0.4])
