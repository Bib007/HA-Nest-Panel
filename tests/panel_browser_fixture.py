import os
import sys
import threading
from pathlib import Path
from tempfile import TemporaryDirectory
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "nest_panel"))
import server
server.INGRESS_IP = "127.0.0.1"
state_file = Path(os.environ["NEST_FIXTURE_STATE"])
def ha(_path):
    value = state_file.read_text() if state_file.exists() else "21.2"
    return [{"entity_id":"light.test","state":"off","attributes":{"friendly_name":"Testlampe"}},
            {"entity_id":"sensor.test","state":value,"attributes":{"friendly_name":"Testtemperatur","unit_of_measurement":"°C"}}]
server.ha = ha
with TemporaryDirectory() as root:
    server.OPTIONS = Path(root) / "options.json"
    server.OPTIONS.write_text('{"lan_display": true}')
    server.SETTINGS = Path(root) / "panel.json"
    server.PROFILES = Path(root) / "panels.json"
    screen = server.ThreadingHTTPServer(("127.0.0.1", 17844), server.ScreenHandler)
    screen.sessions, screen.payload, screen.root = server.SCREENS, server.display_for, server.ROOT
    screen.enabled, screen.profile_lock = server.lan_enabled, server.PROFILE_LOCK
    threading.Thread(target=screen.serve_forever, daemon=True).start()
    server.ThreadingHTTPServer(("127.0.0.1", 17843), server.Handler).serve_forever()
