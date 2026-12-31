const get = id => document.getElementById(id);
const clock = () => {get("clock").textContent = new Date().toLocaleTimeString("da-DK", {hour:"2-digit", minute:"2-digit"});};
clock(); setInterval(clock, 1000);

const sections = ["Hjem","Lys","Klima","Energi","Musik","Mere"];
let active = null, last = null;
export function isDisplay(payload) {
  return payload && payload.version === 1 && typeof payload.name === "string" && payload.name.length <= 40 &&
    ["warm","night"].includes(payload.theme) && Array.isArray(payload.tiles) && payload.tiles.length <= 24 &&
    payload.tiles.every(tile => tile && sections.includes(tile.section) &&
      typeof tile.label === "string" && tile.label.length <= 120 &&
      typeof tile.value === "string" && tile.value.length <= 96 &&
      typeof tile.unit === "string" && tile.unit.length <= 24);
}
export function render(payload) {
  if (!isDisplay(payload)) return false;
  last = payload;
  document.body.dataset.theme = payload.theme;
  get("title").textContent = payload.name;
  const visible = sections.filter(section => payload.tiles.some(tile => tile.section === section));
  if (!visible.includes(active)) active = visible[0];
  const buttons = visible.map(section => {
    const button = document.createElement("button");
    button.textContent = section;
    button.setAttribute("aria-pressed", String(section === active));
    button.onclick = () => {active = section; render(last);};
    return button;
  });
  const cards = payload.tiles.filter(tile => tile.section === active).map(tile => {
    const card = document.createElement("article"), number = document.createElement("strong");
    card.className = "tile";
    number.textContent = ({unavailable:"Ikke tilgængelig",unknown:"Ukendt",on:"Tændt",off:"Slukket"})[tile.value] || [tile.value,tile.unit].filter(Boolean).join(" ");
    card.append(tile.label, number);
    return card;
  });
  get("tabs").replaceChildren(...buttons); get("cards").replaceChildren(...cards);
  get("status").textContent = cards.length ? "" : "Ingen felter på panelet endnu.";
  return true;
}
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
    const timeout = setTimeout(() => abort.abort(), 4000);
    try {
      const response = await fetch(local ? "api/screen" : "api/display?panel=" + encodeURIComponent(slug),
        {cache:"no-store", headers, signal:abort.signal, redirect:"error"});
      if (local && [403,404].includes(response.status)) {
        clearScreen("Skærmlinket er lukket eller udløbet."); repeat = false; return;
      }
      if (!response.ok || !render(await response.json())) throw new Error();
      if (local) requestAnimationFrame(() => requestAnimationFrame(() =>
        fetch("api/screen/rendered", {method:"POST", headers, cache:"no-store", redirect:"error", keepalive:true}).catch(() => {})));
    } catch {
      const message = "Forbindelsen er afbrudt.";
      if (local) clearScreen(message);
      else get("status").textContent = last ? message + " Viser seneste data." : "Panelet kunne ikke hentes.";
    } finally {clearTimeout(timeout); if (repeat) setTimeout(refresh, local ? 5000 : 15000);}
  };
  refresh();
} else get("status").textContent = "Åbn et gemt panel fra panelbyggeren.";
