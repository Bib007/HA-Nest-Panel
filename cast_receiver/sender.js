"use strict";
const ns = "urn:x-cast:dk.hanestpanel.display";
const status = document.getElementById("status");
const start = document.getElementById("start");
let initializedApp = null;
const demo = {
  version: 1, name: "Nest Panel · demo", theme: "warm",
  tiles: [
    {label:"Temperatur",section:"Hjem",value:"21,2",unit:"°C"},
    {label:"Luftfugtighed",section:"Hjem",value:"48",unit:"%"},
    {label:"Læselampe",section:"Lys",value:"off",unit:""}
  ]
};
window.__onGCastApiAvailable = available => {
  status.textContent = available ? "Indtast Receiver ID og vælg derefter testskærmen." : "Google Cast er ikke tilgængelig i denne browser.";
  start.disabled = !available;
};
document.getElementById("config").addEventListener("submit", async event => {
  event.preventDefault();
  const id = document.getElementById("app-id").value.toUpperCase();
  if (!/^[0-9A-F]{8}$/.test(id)) return;
  if (initializedApp && initializedApp !== id) {
    status.textContent = "Genindlæs siden for at skifte Receiver ID."; return;
  }
  start.disabled = true;
  try {
    const context = cast.framework.CastContext.getInstance();
    if (!initializedApp) {
      // Never resume an existing browser Cast session automatically.
      context.setOptions({receiverApplicationId:id,autoJoinPolicy:chrome.cast.AutoJoinPolicy.PAGE_SCOPED});
      initializedApp = id;
    }
    await context.requestSession();
    const session = context.getCurrentSession();
    if (!session) throw new Error();
    let handler;
    const receipt = new Promise((resolve,reject) => {
      const timeout = setTimeout(() => reject(new Error()), 7000);
      handler = (_namespace, message) => {
        let reply;
        try {reply = JSON.parse(message);} catch {return;}
        if (reply?.version === 1 && reply.rendered === true) {clearTimeout(timeout); resolve();}
      };
      session.addMessageListener(ns, handler);
    });
    try {
      await Promise.all([session.sendMessage(ns,demo),receipt]);
      status.textContent = "Modtageren bekræftede, at testpanelet blev vist.";
    } finally {session.removeMessageListener(ns,handler);}
  } catch { status.textContent = "Testen blev afbrudt, eller modtageren svarede ikke."; }
  finally { start.disabled = false; }
});
