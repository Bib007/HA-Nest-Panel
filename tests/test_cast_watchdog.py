import sys
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "nest_panel"))
import server
from cast_watchdog import QuietHours, Watch, RestartButton, button_stamp
from lan_screen import ScreenSessions

class CastWatchdogTest(unittest.TestCase):
    def setUp(self):
        self.tick = 100
        self.screens = ScreenSessions(lambda: self.tick)
        self.key, self.attempt = self.screens.start("panel", cast=True)
        self.quiet = QuietHours.parse({"start":"22:00", "end":"07:00", "zone":"Europe/Copenhagen"})
        self.watch = Watch("panel", "media_player.hub", self.attempt, "192.168.1.1:8100", True, self.quiet)
        self.day = datetime(2026, 12, 31, 12, tzinfo=timezone.utc)

    def test_quiet_hours_use_local_time_midnight_and_boundaries(self):
        for hour, quiet in [(20, False), (21, True), (0, True), (5, True), (6, False)]:
            self.assertEqual(self.quiet.includes(self.day.replace(hour=hour)), quiet)
        self.assertFalse(self.watch.can_recast(None, 200, self.day))
        self.assertFalse(self.watch.can_recast(150, 200, self.day))
        with self.assertRaises(ValueError):
            QuietHours.parse({"start":"07:00", "end":"07:00", "zone":"Europe/Copenhagen"})

    def test_only_confirmed_owned_idle_cast_once_per_interruption(self):
        watches = {self.watch.device: self.watch}
        now = type("Clock", (), {"now": staticmethod(lambda _zone: self.day)})
        with patch.multiple(server, CAST_WATCHES=watches, SCREENS=self.screens, datetime=now), \
             patch.object(server,"lan_enabled",return_value=True), \
             patch.object(server,"cast_devices",return_value={self.watch.device: {"ready":False}}) as cast, \
             patch.object(server,"send_cast") as send:
            server.watch_casts_once(self.day)
            cast.assert_not_called()
            self.screens.match(self.key, acknowledge=True)
            self.tick = 176
            server.watch_casts_once(self.day.replace(hour=0))
            cast.assert_not_called()
            server.watch_casts_once(self.day)
            send.assert_not_called()
            cast.return_value[self.watch.device]["ready"] = True
            server.watch_casts_once(self.day)
            server.watch_casts_once(self.day)
            send.assert_called_once_with(self.watch.device, self.watch.address, True, self.key, self.attempt)
            # A fresh heartbeat can re-arm; a stopped session cannot.
            self.tick += 10
            self.screens.match(self.key, acknowledge=True)
            self.tick += 76
            server.watch_casts_once(self.day)
            self.assertEqual(send.call_count, 2)
            self.screens.stop("panel")
            server.watch_casts_once(self.day)
            self.assertFalse(watches)
            self.assertEqual(send.call_count, 2)

    def test_stalled_dashcast_requires_separate_opt_in_and_respects_quiet_hours(self):
        watches = {self.watch.device: self.watch}
        now = type("Clock", (), {"now": staticmethod(lambda _zone: self.day)})
        self.screens.match(self.key, acknowledge=True)
        self.tick += 76
        with patch.multiple(server, CAST_WATCHES=watches, SCREENS=self.screens, datetime=now), \
             patch.object(server,"lan_enabled",return_value=True), \
             patch.object(server,"cast_devices",return_value={self.watch.device: {"ready":False,"replaceable":True}}) as cast, \
             patch.object(server,"free_dashcast",return_value=True) as free, \
             patch.object(server,"send_cast") as send:
            server.watch_casts_once(self.day)
            free.assert_not_called()
            self.assertEqual(server.watchdog_status("panel"),"busy")
            self.watch.replace_stalled = True
            server.watch_casts_once(self.day.replace(hour=0))
            free.assert_not_called()
            server.watch_casts_once(self.day)
            server.watch_casts_once(self.day)
            free.assert_called_once_with(self.watch.device)
            send.assert_called_once_with(self.watch.device, self.watch.address, True, self.key, self.attempt)
            self.assertEqual(server.watchdog_status("panel"),"retrying")
            self.tick += 40
            self.assertEqual(server.watchdog_status("panel"),"retry-failed")
            server.watch_casts_once(self.day)
            send.assert_called_once()
            self.screens.stop("panel")
            self.assertEqual(server.watchdog_status("panel"),"disabled")

    def test_restart_button_needs_new_press_and_owned_session(self):
        bindings = {self.watch.device:RestartButton("panel",self.attempt,"input_button.restart",
            self.watch.address,True,False,self.quiet,self.day)}
        entity = {"state":self.day.isoformat()}
        with patch.multiple(server, CAST_BUTTONS=bindings, SCREENS=self.screens), \
             patch.object(server,"lan_enabled",return_value=True), \
             patch.object(server,"ha",return_value=entity) as ha, \
             patch.object(server,"cast_devices",return_value={self.watch.device:{"ready":True}}) as cast, \
             patch.object(server,"free_dashcast",return_value=True) as free, \
             patch.object(server,"send_cast") as send:
            server.restart_buttons_once(self.day)
            send.assert_not_called()
            self.screens.match(self.key, acknowledge=True)
            entity["state"]=self.day.replace(minute=1).isoformat()
            server.restart_buttons_once(self.day)
            server.restart_buttons_once(self.day)
            ha.assert_called_with("states/input_button.restart")
            send.assert_called_once_with(self.watch.device,self.watch.address,True,self.key,self.attempt)
            entity["state"]=self.day.replace(minute=2).isoformat()
            cast.return_value[self.watch.device]={"ready":False}
            server.restart_buttons_once(self.day)
            free.assert_not_called()
            send.assert_called_once()
            entity["state"]=self.day.replace(minute=3).isoformat()
            cast.return_value[self.watch.device]={"ready":False,"replaceable":True}
            server.restart_buttons_once(self.day.replace(hour=0))
            free.assert_not_called()
            entity["state"]=self.day.replace(minute=4).isoformat()
            server.restart_buttons_once(self.day)
            free.assert_called_once_with(self.watch.device)
            self.assertEqual(send.call_count,2)
            self.screens.stop("panel")
            entity["state"]=self.day.replace(minute=5).isoformat()
            server.restart_buttons_once(self.day)
            self.assertFalse(bindings)
            self.assertEqual(send.call_count,2)
        self.assertIsNone(button_stamp({"state":"unknown"}))
