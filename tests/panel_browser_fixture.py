import os
import sys
import threading
from datetime import datetime, timezone, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "nest_panel"))
import server
server.INGRESS_IP = "127.0.0.1"
state_file = Path(os.environ["NEST_FIXTURE_STATE"])
cast_file = Path(str(state_file) + ".cast")
stale_file = Path(str(state_file) + ".stale")
off_file = Path(str(state_file) + ".off")
volume_file = Path(str(state_file) + ".volume")
volume_levels = [0.42]
night_file = Path(str(state_file) + ".night")
light_file = Path(str(state_file) + ".light")
level_file = Path(str(state_file) + ".level")
def light_attrs():
    return {"friendly_name":"Testlampe","supported_color_modes":["brightness"],
            "brightness":round(int(level_file.read_text())*255/100) if level_file.exists() else 255}
wall_file = Path(str(state_file) + ".wall")
group_file = Path(str(state_file) + ".group")
switch_file = Path(str(state_file) + ".switch")
button_file = Path(str(state_file) + ".button")
fan_file = Path(str(state_file) + ".fan")
def fixture_fan(entity):
    stepped=entity == "fan.stepped"
    value=int(fan_file.read_text()) if stepped and fan_file.exists() else (33 if stepped else 47)
    return {"entity_id":entity, "state":"on" if value else "off", "attributes":{
        "friendly_name":"Stepped fixture fan" if stepped else "Continuous fixture fan",
        "supported_features":1,"percentage":value,"percentage_step":100/3 if stepped else 1}}
def ha(path, data=None):
    if path.startswith("history/period/"):
        now = datetime.now(timezone.utc)
        return [[{"entity_id":"sensor.test","state":"19","last_changed":(now-timedelta(hours=2)).isoformat()},
                 {"state":"21","last_changed":(now-timedelta(hours=1)).isoformat()}]]
    if path == "services":
        return [{"domain":"dash_cast","services":{"load_url":{}}}]
    if path == "template":
        return ["media_player.test_hub", "media_player.test_busy", "media_player.test_spare", "media_player.test_stale"]
    if path == "states/media_player.test_stale":
        return {"entity_id":"media_player.test_stale","state":"off" if stale_file.exists() else "playing",
                "attributes":{"friendly_name":"Hængende DashCast", **({} if stale_file.exists() else {"app_id":"84912283"})}}
    if path == "services/media_player/turn_off":
        assert data == {"entity_id":"media_player.test_stale"}
        stale_file.write_text("stopped")
        return []
    if path == "services/dash_cast/load_url":
        assert data["entity_id"] == "media_player.test_hub" or (data["entity_id"] == "media_player.test_stale" and stale_file.exists())
        if data["entity_id"] == "media_player.test_hub":
            assert data["force"] is False
        cast_file.write_text(data["url"])
        return []
    if path == "states/media_player.test_hub":
        return {"state":"off","attributes":{"volume_level":volume_levels[-1],"is_volume_muted":False}}
    if path == "services/media_player/volume_set":
        import json
        assert data["entity_id"] == "media_player.test_hub"
        volume_levels.append(data["volume_level"])
        volume_file.write_text(json.dumps(volume_levels))
        return []
    if path == "states/automation.test_night":
        return {"state":"on"}
    if path == "services/automation/trigger":
        import json
        night_file.write_text(json.dumps(data))
        return []
    if path in ("states/fan.stepped","states/fan.continuous"):
        return fixture_fan(path.split("/")[1])
    if path == "services/fan/set_percentage":
        assert data["entity_id"] == "fan.stepped"
        fan_file.write_text(str(data["percentage"]))
        return []
    if path == "states/input_button.test":
        return {"entity_id":"input_button.test","state":"unknown","attributes":{"friendly_name":"Testknap"}}
    if path == "states/light.test":
        return {"state":light_file.read_text() if light_file.exists() else "off","attributes":light_attrs()}
    if path in ("services/homeassistant/turn_on","services/homeassistant/turn_off") and data.get("entity_id")==["light.wall","light.test","switch.test"]:
        import json
        state = "on" if path.endswith("turn_on") else "off"
        light_file.write_text(state)
        wall_file.write_text(state)
        switch_file.write_text(state)
        group_file.write_text(json.dumps({"state":state,"ids":data["entity_id"]}))
        return []
    if path == "services/light/turn_off" and isinstance(data.get("entity_id"),list):
        import json
        off_file.write_text(json.dumps(data["entity_id"]))
        return []
    if path == "services/light/turn_on" and "brightness_pct" in data:
        assert data["entity_id"] in ("light.test", ["light.test"])
        level_file.write_text(str(data["brightness_pct"]))
        light_file.write_text("on")
        return []
    if path in ("services/light/turn_on","services/light/turn_off"):
        assert data == {"entity_id":"light.test"}
        light_file.write_text("on" if path.endswith("turn_on") else "off")
        return []
    if path == "services/input_button/press":
        assert data == {"entity_id":"input_button.test"}
        button_file.write_text("pressed")
        return []
    value = state_file.read_text() if state_file.exists() else "21.2"
    return [fixture_fan("fan.stepped"),fixture_fan("fan.continuous"),ha("states/media_player.test_stale"),{"entity_id":"media_player.test_hub","state":"idle","attributes":{"friendly_name":"Fiktiv Nest Hub"}},
            {"entity_id":"media_player.test_spare","state":"idle","attributes":{"friendly_name":"Anden skærm"}},
            {"entity_id":"media_player.test_busy","state":"playing","attributes":{"friendly_name":"Optaget skærm"}},
            {"entity_id":"automation.test_night","state":"on","attributes":{"friendly_name":"Fiktiv godnat"}},
            {"entity_id":"light.test","state":light_file.read_text() if light_file.exists() else "off","attributes":light_attrs()},
            {"entity_id":"switch.test","state":switch_file.read_text() if switch_file.exists() else "off","attributes":{"friendly_name":"Testkontakt"}},
            {"entity_id":"light.wall","state":wall_file.read_text() if wall_file.exists() else "on","attributes":{"friendly_name":"Stue væg"}},
            {"entity_id":"light.ha_group","state":"off","attributes":{"friendly_name":"HA køkkengruppe","entity_id":["light.wall","light.test"]}},
            {"entity_id":"input_button.test","state":"unknown","attributes":{"friendly_name":"Testknap"}},
            {"entity_id":"binary_sensor.test_window","state":"on","attributes":{"device_class":"window","friendly_name":"Stuevindue"}},
            {"entity_id":"binary_sensor.test_door","state":"off","attributes":{"device_class":"door","friendly_name":"Havedør"}},
            {"entity_id":"binary_sensor.test_unknown","state":"unavailable","attributes":{"device_class":"opening","friendly_name":"Bagdør"}},
            {"entity_id":"sensor.test","state":value,"attributes":{"friendly_name":"Testtemperatur","unit_of_measurement":"°C"}}]
server.ha = ha
with TemporaryDirectory() as root:
    server.OPTIONS = Path(root) / "options.json"
    server.OPTIONS.write_text('{"lan_display": true}')
    server.SETTINGS = Path(root) / "panel.json"
    server.PROFILES = Path(root) / "panels.json"
    server.CAST_SETTINGS = Path(root) / "cast-settings.json"
    server.OFF_LIGHTS = Path(root) / "lights-off.json"
    server.NIGHT_SETTINGS = Path(root) / "godnat.json"
    server.LANGUAGE_SETTINGS = Path(root) / "language.json"
    screen = server.ThreadingHTTPServer(("127.0.0.1", 17844), server.ScreenHandler)
    screen.sessions, screen.payload, screen.root = server.SCREENS, server.display_for, server.ROOT
    screen.enabled, screen.profile_lock = server.lan_enabled, server.PROFILE_LOCK
    screen.language = server.app_language
    screen.perform_action, screen.read_toggle = server.perform_action, server.read_toggle
    screen.perform_level = server.perform_level
    screen.perform_lights_off, screen.perform_night = server.perform_lights_off, server.perform_night
    threading.Thread(target=screen.serve_forever, daemon=True).start()
    server.ThreadingHTTPServer(("127.0.0.1", 17843), server.Handler).serve_forever()
