import {t} from "./i18n.js";
// Connect the ingress UI to a separately hosted, trusted HTTPS sender.
const by = id => document.getElementById(id);
const form = by("cast-link"), status = by("cast-status"), stop = by("stop-cast-link");
let bridge = null;
export function senderURL(raw) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash
      || !url.pathname.endsWith("/sender.html")) throw new Error("Invalid sender URL");
  return url;
}
export function accepts(event, peer) {
  return !!peer && event.source === peer.window && event.origin === peer.origin &&
         event.data?.channel === peer.channel;
}
function closeLink(note) {
  const old = bridge; bridge = null;
  if (old) {clearInterval(old.timer); old.abort.abort();}
  stop.disabled = true;
  status.textContent = note;
}
async function refresh(peer) {
  if (bridge !== peer || !peer.ready || peer.loading) return;
  if (peer.window.closed) return closeLink(t("Cast-afsenderen er lukket.","The Cast sender was closed."));
  peer.loading = true;
  try {
    const response = await fetch("api/display?panel=" + encodeURIComponent(peer.panel),
      {cache:"no-store", signal:peer.abort.signal});
    if (!response.ok) throw new Error();
    const panel = await response.json();
    if (bridge === peer && !peer.window.closed) {
      // Only the read-only, scoped display payload is sent. No token, HA URL or entity IDs.
      peer.window.postMessage({channel:peer.channel,type:"panel",panel},peer.origin);
    }
  } catch {
    if (bridge === peer) status.textContent = t("Visningen kunne ikke hentes. Afsenderen kan ikke opdatere skærmen.","Could not load the display. The sender cannot update the screen.");
  } finally {peer.loading = false;}
}
if (form) {
  window.addEventListener("message", event => {
    const peer = bridge;
    if (!accepts(event,peer)) return;
    if (event.data.type === "ready") {
      peer.ready = true;
      status.textContent = t("Forbundet til afsenderen. Venter på skærmens kvittering.","Connected to the sender. Waiting for confirmation from the screen.");
      void refresh(peer);
    } else if (event.data.type === "rendered" && peer.ready) {
      status.textContent = t("Skærmen har bekræftet visningen.","The screen confirmed that it displayed the panel.");
    } else if (event.data.type === "ended") closeLink(t("Cast-forbindelsen er afsluttet.","The Cast connection ended."));
  });
  form.addEventListener("submit", event => {
    event.preventDefault();
    let url;
    const panel = by("profiles").value;
    try {
      url = senderURL(by("cast-url").value);
      if (!/^[a-z0-9][a-z0-9-]{0,31}$/.test(panel) || by("open").hidden) throw new Error();
      if (!window.isSecureContext || location.protocol !== "https:") throw new Error();
    } catch { status.textContent = t("Gem panelet, og brug HTTPS til både Home Assistant og sender.html.","Save the panel and use HTTPS for both Home Assistant and sender.html."); return; }
    closeLink("");
    const channel = crypto.randomUUID();
    url.hash = new URLSearchParams({origin:location.origin, channel}).toString();
    const popup = window.open(url.toString(), "_blank");
    if (!popup) {status.textContent = t("Browseren blokerede vinduet. Tillad pop op-vinduer og prøv igen.","The browser blocked the window. Allow pop-ups and try again."); return;}
    const peer = {window:popup, origin:url.origin, channel, panel, ready:false, loading:false, abort:new AbortController()};
    bridge = peer;
    peer.timer = setInterval(() => {
      if (popup.closed) return closeLink(t("Cast-afsenderen er lukket.","The Cast sender was closed."));
      void refresh(peer);
    }, 12000);
    stop.disabled = false;
    status.textContent = t("Vælg en skærm i det nye vindue. Hold begge faner åbne under casting.","Choose a screen in the new window. Keep both tabs open while casting.");
  });
  stop.addEventListener("click", () => {
    if (bridge && !bridge.window.closed)
      bridge.window.postMessage({channel:bridge.channel,type:"ended"},bridge.origin);
    closeLink(t("Live-opdateringer stoppet.","Live updates stopped."));
  });
  window.addEventListener("pagehide", () => {
    if (bridge && !bridge.window.closed)
      bridge.window.postMessage({channel:bridge.channel,type:"ended"},bridge.origin);
    closeLink("");
  });
}
