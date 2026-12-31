"use strict";
const ns = "urn:x-cast:dk.hanestpanel.display";
const status = document.getElementById("status");
const start = document.getElementById("start");
let initializedApp = null, session = null, pending = null, busy = false;
const params = new URLSearchParams(location.hash.slice(1));
let origin = null;
try {
  const value = new URL(params.get("origin"));
  if (value.protocol === "https:" && value.origin === params.get("origin")) origin = value.origin;
} catch {}
const channel = params.get("channel");
const live = Boolean(origin && /^[0-9a-f-]{36}$/.test(channel || "") && window.opener);
const demo = {
  version: 1, name: "Nest Panel · demo", theme: "warm",
  tiles: [
    {label:"Temperature",section:"Hjem",value:"21.2",unit:"°C"},
    {label:"Humidity",section:"Hjem",value:"48",unit:"%"},
    {label:"Reading lamp",section:"Lys",value:"off",unit:""}
  ]
};
function notify(type) { if (live) window.opener.postMessage({channel,type},origin); }
function stopSharing() {
  pending = null; session = null; notify("ended");
  status.textContent = "Live updates stopped. The display will expire automatically.";
}
function validate(panel) {
  return panel?.version === 1 && typeof panel.name === "string" && panel.name.length <= 40 &&
    ["warm","night"].includes(panel.theme) && Array.isArray(panel.tiles) && panel.tiles.length <= 24 &&
    panel.tiles.every(t => t && ["Hjem","Lys","Klima","Energi","Musik","Mere"].includes(t.section) &&
      typeof t.label === "string" && t.label.length <= 120 && typeof t.value === "string" && t.value.length <= 96 &&
      typeof t.unit === "string" && t.unit.length <= 24);
}
async function sendPanel(panel) {
  if (!session || !validate(panel)) return;
  if (busy) {pending = panel; return;}
  busy = true;
  const target = session, id = crypto.randomUUID();
  let handler, timeout;
  try {
    const receipt = new Promise((resolve,reject) => {
      timeout = setTimeout(() => reject(new Error()), 7000);
      handler = (_namespace, message) => {
        let reply;
        try {reply = JSON.parse(message);} catch {return;}
        if (reply?.version === 1 && reply.rendered === true && reply.id === id) resolve();
      };
      target.addMessageListener(ns, handler);
    });
    await Promise.all([target.sendMessage(ns,{id,panel}), receipt]);
    if (session === target) {
      status.textContent = "The receiver confirmed that it displayed the panel.";
      notify("rendered");
    }
  } catch {
    if (session === target) status.textContent = "The screen did not respond. Check the Receiver ID and the connection.";
  } finally {
    clearTimeout(timeout);
    if (handler) target.removeMessageListener(ns,handler);
    busy = false;
    const next = pending; pending = null;
    if (next && session === target) void sendPanel(next);
  }
}
if (live) {
  start.textContent = "Choose a screen and display your panel";
  document.getElementById("sender-info").textContent = "This page receives the selected panel’s display data after you choose a screen.";
  window.addEventListener("message", event => {
    if (event.source !== window.opener || event.origin !== origin || event.data?.channel !== channel) return;
    if (event.data.type === "panel") void sendPanel(event.data.panel);
    if (event.data.type === "ended") stopSharing();
  });
  window.addEventListener("pagehide", () => notify("ended"));
}
document.getElementById("stop").onclick = stopSharing;
window.__onGCastApiAvailable = available => {
  status.textContent = available ? "Enter the Receiver ID, then choose a screen." : "Google Cast is unavailable in this browser.";
  start.disabled = !available;
};
document.getElementById("config").addEventListener("submit", async event => {
  event.preventDefault();
  const id = document.getElementById("app-id").value.toUpperCase();
  if (!/^[0-9A-F]{8}$/.test(id)) return;
  if (initializedApp && initializedApp !== id) {
    status.textContent = "Reload the page to change the Receiver ID."; return;
  }
  start.disabled = true;
  try {
    const context = cast.framework.CastContext.getInstance();
    if (!initializedApp) {
      context.setOptions({receiverApplicationId:id,autoJoinPolicy:chrome.cast.AutoJoinPolicy.PAGE_SCOPED});
      context.addEventListener(cast.framework.CastContextEventType.SESSION_STATE_CHANGED, event => {
        if (event.sessionState === cast.framework.SessionState.SESSION_ENDED) stopSharing();
      });
      initializedApp = id;
    }
    await context.requestSession();
    session = context.getCurrentSession();
    if (!session) throw new Error();
    if (live) {
      status.textContent = "Screen selected. Waiting for panel data.";
      notify("ready");
    } else await sendPanel(demo);
  } catch { status.textContent = "Casting was interrupted, or the receiver could not be started."; }
  finally { start.disabled = false; }
});
