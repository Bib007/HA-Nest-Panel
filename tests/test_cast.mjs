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
    receive({senderId:"one",data:{version:2}});
    assert.equal(replies.length,0);
    const valid = {version:1,name:"Preview",theme:"warm",
      tiles:[{label:"<b>literal</b>",section:"Hjem",value:"21",unit:"°C"}]};
    receive({senderId:"one",data:valid});
    assert.equal(replies.length,1);
    assert.deepEqual(replies[0].slice(1),["one",{version:1,rendered:true}]);
    assert.equal(elements.get("cards").children[0].children[0],"<b>literal</b>");
    receive({senderId:"other",data:{...valid,name:"Other"}});
    assert.equal(elements.get("title").textContent,"Preview");
    listeners.get("disconnect")({senderId:"one"});
    assert.equal(elements.get("cards").children.length,0);
    receive({senderId:"other",data:{...valid,name:"Other"}});
    assert.equal(elements.get("title").textContent,"Other");
  } finally { globalThis.setInterval = setIntervalOriginal; }
});
