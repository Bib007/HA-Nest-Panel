import {createPanelRenderer} from "./render-panel.js";
const get = id => document.getElementById(id);
const clock = () => {get("clock").textContent = new Date().toLocaleTimeString("da-DK", {hour:"2-digit", minute:"2-digit"});};
clock(); setInterval(clock, 1000);

const render = createPanelRenderer({frame:document.body,title:get("title"),tabs:get("tabs"),cards:get("cards"),status:get("status")});
let last = false;
// Reopening a renewed link may only change the fragment in the current document.
window.addEventListener("hashchange", () => location.reload());
const key = new URLSearchParams(location.hash.slice(1)).get("screen");
const local = /^[A-Za-z0-9_-]{43}$/.test(key || "");
const slug = new URLSearchParams(location.search).get("panel");
const headers = local ? {"X-Nest-Screen":key} : {};
function clearScreen(message) {
  last = null;
  get("title").textContent = "Nest Panel";
  get("tabs").replaceChildren();
  get("cards").replaceChildren();
  get("status").textContent = message;
}
if (local || (slug && /^[a-z0-9][a-z0-9-]{0,31}$/.test(slug))) {
  const refresh = async () => {
    let repeat = true;
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 8000);
    try {
      const response = await fetch(local ? "api/screen" : "api/display?panel=" + encodeURIComponent(slug),
        {cache:"no-store", headers, signal:abort.signal, redirect:"error"});
      if (local && [403,404].includes(response.status)) {
        clearScreen("Skærmlinket er lukket eller udløbet."); repeat = false; return;
      }
      if (!response.ok || !render(await response.json())) throw new Error();
      last = true;
      if (local) requestAnimationFrame(() => requestAnimationFrame(() =>
        fetch("api/screen/rendered", {method:"POST", headers, cache:"no-store", redirect:"error", keepalive:true}).catch(() => {})));
    } catch {
      const message = "Forbindelsen er afbrudt.";
      if (local) clearScreen(message);
      else get("status").textContent = last ? message + " Viser seneste data." : "Panelet kunne ikke hentes.";
    } finally {clearTimeout(timeout); if (repeat) setTimeout(refresh, local ? 5000 : 15000);}
  };
  refresh();
} else get("status").textContent = new URLSearchParams(location.search).has("probe") ? "Skærmporten svarer. Du kan nu åbne et gemt panel." : "Åbn et gemt panel fra panelbyggeren.";
