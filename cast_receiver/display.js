const get = id => document.getElementById(id);
const clock = () => {get("clock").textContent = new Date().toLocaleTimeString("en-GB", {hour:"2-digit", minute:"2-digit"});};
clock(); setInterval(clock, 1000);

const sections = ["Hjem","Lys","Klima","Energi","Musik","Mere"];
const tabNames = {Hjem:"Home",Lys:"Lights",Klima:"Climate",Energi:"Energy",Musik:"Music",Mere:"More"};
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
    button.textContent = tabNames[section];
    button.setAttribute("aria-pressed", String(section === active));
    button.onclick = () => {active = section; render(last);};
    return button;
  });
  const cards = payload.tiles.filter(tile => tile.section === active).map(tile => {
    const card = document.createElement("article"), number = document.createElement("strong");
    card.className = "tile";
    number.textContent = ({unavailable:"Unavailable",unknown:"Unknown",on:"On",off:"Off"})[tile.value] || [tile.value,tile.unit].filter(Boolean).join(" ");
    card.append(tile.label, number);
    return card;
  });
  get("tabs").replaceChildren(...buttons); get("cards").replaceChildren(...cards);
  get("status").textContent = cards.length ? "" : "This panel has no cards yet.";
  return true;
}
const slug = new URLSearchParams(location.search).get("panel");
if (slug && /^[a-z0-9][a-z0-9-]{0,31}$/.test(slug)) {
  const refresh = async () => {
    try {
      const response = await fetch("api/display?panel=" + encodeURIComponent(slug), {cache:"no-store"});
      if (!response.ok || !render(await response.json())) throw new Error();
    } catch {
      get("status").textContent = last ? "Disconnected. Showing the last received values." : "Could not load the panel.";
    } finally {setTimeout(refresh, 15000);}
  };
  refresh();
} else get("status").textContent = "Open a saved panel from the panel builder.";
