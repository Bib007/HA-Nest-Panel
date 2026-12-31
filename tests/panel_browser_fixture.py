import sys
from pathlib import Path
from tempfile import TemporaryDirectory
sys.path.insert(0,str(Path(__file__).resolve().parents[1] / "nest_panel"))
import server
server.INGRESS_IP = "127.0.0.1"
server.ha = lambda path: [{"entity_id":"light.test","state":"off","attributes":{"friendly_name":"Testlampe"}},{"entity_id":"sensor.test","state":"21.2","attributes":{"friendly_name":"Testtemperatur","unit_of_measurement":"°C"}}]
with TemporaryDirectory() as root:
    server.OPTIONS=Path(root)/"options.json"
    server.SETTINGS=Path(root)/"panel.json"
    server.PROFILES=Path(root)/"panels.json"
    server.ThreadingHTTPServer(("127.0.0.1",17843), server.Handler).serve_forever()
