import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const asURL = text => "data:text/javascript;base64," + Buffer.from(text).toString("base64");
test("Cast receiver acknowledges only valid display data from the active sender", async () => {
  class Element {
    constructor() { this.children = []; this.textContent = ""; this.dataset = {}; }
    replaceChildren(...children) { this.children = children; }
    append(...children) { this.children.push(...children); }
    setAttribute() {}
  }
  const elements = new Map(["clock","title","tabs","cards","status"].map(id => [id, new Element()]));
  const replies = [], listeners = new Map();
  const context = {
    start(options) { assert.equal(options.customNamespaces["urn:x-cast:dk.hanestpanel.display"], "JSON"); },
    addCustomMessageListener: (key, fn) => listeners.set(key, fn),
    addEventListener: (key, fn) => listeners.set(key, fn),
    sendCustomMessage: (...args) => replies.push(args),
  };
  const assets = new URL("../cast_receiver/", import.meta.url);
  const display = asURL(await readFile(new URL("display.js", assets), "utf8"));
  const receiver = (await readFile(new URL("cast.js", assets), "utf8")).replace("./display.js", display);
  globalThis.document = {body:new Element(), getElementById:id=>elements.get(id), createElement:()=>new Element()};
  globalThis.location = {search:""};
  globalThis.window = globalThis;
  globalThis.cast = { framework: {
    CastReceiverContext:{getInstance:()=>context}, CastReceiverOptions:class {},
    system:{MessageType:{JSON:"JSON"},EventType:{SENDER_DISCONNECTED:"disconnect"}}
  }};
  const setIntervalOriginal = globalThis.setInterval;
  globalThis.setInterval = () => 0;
  try {
    await import(asURL(receiver));
    const receive = listeners.get("urn:x-cast:dk.hanestpanel.display");
    const id = "11d0a49e-8e15-461c-9c73-4f727016051f";
    receive({senderId:"one",data:{id,panel:{version:2}}});
    assert.equal(replies.length,0);
    const valid = {version:1,name:"Preview",theme:"warm",
      tiles:[{label:"<b>literal</b>",section:"Hjem",value:"21",unit:"°C"}]};
    receive({senderId:"one",data:{id,panel:valid}});
    assert.equal(replies.length,1);
    assert.deepEqual(replies[0].slice(1),["one",{version:1,rendered:true,id}]);
    assert.equal(elements.get("cards").children[0].children[0],"<b>literal</b>");
    receive({senderId:"other",data:{id,panel:{...valid,name:"Other"}}});
    assert.equal(elements.get("title").textContent,"Preview");
    listeners.get("disconnect")({senderId:"one"});
    assert.equal(elements.get("cards").children.length,0);
    receive({senderId:"other",data:{id,panel:{...valid,name:"Other"}}});
    assert.equal(elements.get("title").textContent,"Other");
    listeners.get("disconnect")({senderId:"other"});
  } finally { globalThis.setInterval = setIntervalOriginal; }
});


test("live bridge requires the HTTPS sender and checks exact window, origin and channel", async () => {
  globalThis.document = {getElementById: () => null};
  const source = await readFile(new URL("../nest_panel/cast-link.js", import.meta.url), "utf8");
  const i18n = asURL(await readFile(new URL("../nest_panel/i18n.js",import.meta.url),"utf8"));
  const {senderURL, accepts} = await import(asURL(source.replace("./i18n.js",i18n)));
  const url = senderURL("https://cast.example/preview/sender.html");
  assert.equal(url.origin,"https://cast.example");
  for (const bad of ["http://cast.example/sender.html","https://cast.example/","https://u@cast.example/sender.html",
    "https://cast.example/sender.html?next=1","https://cast.example/sender.html#foo"])
    assert.throws(() => senderURL(bad));
  const win = {};
  const peer = {window:win,origin:url.origin,channel:"test-channel"};
  const good = {source:win,origin:url.origin,data:{channel:"test-channel",type:"ready"}};
  assert.ok(accepts(good,peer));
  assert.ok(!accepts({...good,origin:"https://other.example"},peer));
  assert.ok(!accepts({...good,source:{}},peer));
  assert.ok(!accepts({...good,data:{channel:"other"}},peer));
});

test("sender waits for explicit screen selection and ignores messages from the wrong opener", async () => {
  const {runInNewContext} = await import("node:vm");
  const source = await readFile(new URL("../cast_receiver/sender.js", import.meta.url), "utf8");
  const elements = new Map(), outbound = [], listeners = new Map(), sent = [];
  for (const id of ["status","start","sender-info","stop","config","app-id"])
    elements.set(id,{textContent:"",value:"",addEventListener:(event,fn)=>listeners.set(id+":"+event,fn)});
  elements.get("app-id").value = "AABB1234";
  const opener = {postMessage:(data,target)=>outbound.push([data.type,target])};
  let messageListener;
  const session = {
    addMessageListener: (_ns,fn)=>{messageListener=fn;},
    removeMessageListener: ()=>{messageListener=null;},
    sendMessage: (ns,message)=>{
      sent.push(message.panel);
      messageListener(ns,JSON.stringify({version:1,rendered:true,id:message.id}));
      return Promise.resolve();
    }
  };
  const ctx = {
    setOptions(){}, addEventListener(){}, requestSession:async()=>{},
    getCurrentSession:()=>session,
  };
  const channel = "8b9b4aff-e67e-4e00-9bbb-cbef5676d889";
  const window = {opener,addEventListener:(key,fn)=>listeners.set(key,fn)};
  const origin = "https://ha.example";
  runInNewContext(source,{
    window,location:{hash:"#"+new URLSearchParams({origin,channel})},
    URL,URLSearchParams,crypto:globalThis.crypto,setTimeout,clearTimeout,
    document:{getElementById:id=>elements.get(id)},
    chrome:{cast:{AutoJoinPolicy:{PAGE_SCOPED:"page"}}},
    cast:{framework:{CastContext:{getInstance:()=>ctx},CastContextEventType:{SESSION_STATE_CHANGED:"changed"}}}
  });
  const panel={version:1,name:"Preview",theme:"warm",tiles:[]};
  const valid = {source:opener,origin,data:{channel,type:"panel",panel}};
  listeners.get("message")(valid);
  assert.equal(sent.length,0);
  await listeners.get("config:submit")({preventDefault(){}});
  assert.deepEqual(outbound,[["ready",origin]]);
  listeners.get("message")({...valid,origin:"https://other.example"});
  assert.equal(sent.length,0);
  listeners.get("message")(valid);
  await new Promise(resolve=>setImmediate(resolve));
  assert.deepEqual(sent,[panel]);
  assert.deepEqual(outbound,[["ready",origin],["rendered",origin]]);
  elements.get("stop").onclick();
  listeners.get("message")(valid);
  assert.equal(sent.length,1);
});
