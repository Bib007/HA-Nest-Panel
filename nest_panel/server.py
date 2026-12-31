import os, json, re, urllib.request, urllib.error
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

TOKEN=os.environ.get("SUPERVISOR_TOKEN","")
OPTIONS=Path("/data/options.json")
def configured():
    try: return json.loads(OPTIONS.read_text()).get("entities",[])
    except (OSError,ValueError): return []
def ha(path):
    if not TOKEN: raise RuntimeError("Supervisor token missing")
    req=urllib.request.Request("http://supervisor/core/api/"+path,headers={"Authorization":"Bearer "+TOKEN})
    with urllib.request.urlopen(req,timeout=5) as r: return json.load(r)
class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path=self.path.split("?")[0]
        if path in ("/","/index.html"):
            data=Path("/app/index.html").read_bytes()
            self.send_response(200); self.send_header("Content-Type","text/html; charset=utf-8"); self.end_headers(); self.wfile.write(data)
        elif path=="/api/states":
            try:
                result=[]
                for entity in configured():
                    if not re.fullmatch(r"(sensor|binary_sensor|light|fan|climate|cover)\.[a-z0-9_]+",entity): continue
                    try:
                        s=ha("states/"+entity)
                        result.append({"entity_id":entity,"state":s["state"],"name":s["attributes"].get("friendly_name",entity),"unit":s["attributes"].get("unit_of_measurement","")})
                    except urllib.error.HTTPError: continue
                self.reply(200,{"entities":result})
            except Exception: self.reply(503,{"error":"Home Assistant unavailable"})
        else: self.reply(404,{"error":"Not found"})
    def reply(self,status,data):
        self.send_response(status); self.send_header("Content-Type","application/json"); self.send_header("Cache-Control","no-store"); self.end_headers(); self.wfile.write(json.dumps(data).encode())
ThreadingHTTPServer(("0.0.0.0",8099),Handler).serve_forever()
