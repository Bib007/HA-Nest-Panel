import os, json, re, urllib.request, urllib.error, secrets, hmac
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

TOKEN=os.environ.get("SUPERVISOR_TOKEN","")
OPTIONS=Path("/data/options.json")
def configured():
    try: return json.loads(OPTIONS.read_text()).get("entities",[])
    except (OSError,ValueError): return []
def ha(path, payload=None):
    if not TOKEN: raise RuntimeError("Supervisor token missing")
    req=urllib.request.Request("http://supervisor/core/api/"+path,data=None if payload is None else json.dumps(payload).encode(),headers={"Authorization":"Bearer "+TOKEN,"Content-Type":"application/json"})
    with urllib.request.urlopen(req,timeout=5) as r: return json.load(r)
class Handler(BaseHTTPRequestHandler):
    def authorized(self):
        pin = str(json.loads(OPTIONS.read_text()).get("control_key",""))
        return len(pin)>=16 and hmac.compare_digest(self.headers.get("X-Panel-Key",""),pin)
    def do_POST(self):
        if self.path != "/api/control":
            return self.reply(404,{"error":"Not found"})
        try:
            if not self.authorized(): return self.reply(403,{"error":"Control key required"})
            size=int(self.headers.get("Content-Length","0"))
            if not 0<size<=2048: return self.reply(400,{"error":"Invalid request"})
            data=json.loads(self.rfile.read(size))
            entity=data.get("entity_id","")
            action=data.get("action","")
            if entity not in configured() or not re.fullmatch(r"(light|fan)\.[a-z0-9_]+",entity) or action not in ("turn_on","turn_off"):
                return self.reply(403,{"error":"Not allowed"})
            ha("services/"+entity.split(".")[0]+"/"+action,{"entity_id":entity})
            self.reply(200,{"ok":True})
        except Exception: self.reply(400,{"error":"Control failed"})
    def do_GET(self):
        path=self.path.split("?")[0]
        if path in ("/","/index.html"):
            data=Path("/app/index.html").read_bytes()
            self.send_response(200); self.send_header("Content-Type","text/html; charset=utf-8"); self.send_header("Referrer-Policy","no-referrer"); self.end_headers(); self.wfile.write(data)
        elif path=="/api/states":
            try:
                result=[]
                states={s["entity_id"]:s for s in ha("states")}
                for entity in configured():
                    if not re.fullmatch(r"(sensor|binary_sensor|light|fan|climate|cover)\.[a-z0-9_]+",entity): continue
                    try:
                        s=states.get(entity)
                        if not s: continue
                        result.append({"entity_id":entity,"state":s["state"],"name":s["attributes"].get("friendly_name",entity),"unit":s["attributes"].get("unit_of_measurement","")})
                    except urllib.error.HTTPError: continue
                self.reply(200,{"entities":result})
            except Exception: self.reply(503,{"error":"Home Assistant unavailable"})
        else: self.reply(404,{"error":"Not found"})
    def reply(self,status,data):
        self.send_response(status); self.send_header("Content-Type","application/json"); self.send_header("Cache-Control","no-store"); self.end_headers(); self.wfile.write(json.dumps(data).encode())
ThreadingHTTPServer(("0.0.0.0",8099),Handler).serve_forever()
