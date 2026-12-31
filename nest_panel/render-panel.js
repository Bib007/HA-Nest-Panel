export const sections = ["Hjem","Lys","Klima","Energi","Musik","Mere"];
const svgNS = "http://www.w3.org/2000/svg";
function graph(points) {
  const box = document.createElement("figure");
  box.className = "spark";
  const caption = document.createElement("figcaption");
  caption.textContent = points.length > 1 ? "Seneste 6 timer" : "Ikke nok historik endnu";
  if (points.length > 1) {
    const svg = document.createElementNS(svgNS,"svg");
    svg.setAttribute("viewBox","0 0 160 50");
    svg.setAttribute("role","img");
    svg.setAttribute("aria-label","Målinger de seneste 6 timer");
    const path = document.createElementNS(svgNS,"polyline");
    const values = points.map(p=>p[1]), low = Math.min(...values), high = Math.max(...values);
    path.setAttribute("points",points.map(([x,y])=>[3+x*154,high===low?25:46-42*(y-low)/(high-low)].join(",")).join(" "));
    svg.append(path);
    box.append(svg);
  }
  box.append(caption);
  return box;
}
function valid(payload) {
  return payload && payload.version === 1 && typeof payload.name === "string" && payload.name.length <= 40 &&
    ["warm","night"].includes(payload.theme) && Array.isArray(payload.tiles) && payload.tiles.length <= 24 &&
    payload.tiles.every(tile => tile && sections.includes(tile.section) &&
      typeof tile.label === "string" && tile.label.length <= 120 &&
      typeof tile.value === "string" && tile.value.length <= 96 &&
      typeof tile.unit === "string" && tile.unit.length <= 24 &&
      (tile.graph === undefined || (Array.isArray(tile.graph) && tile.graph.length <= 30 &&
        tile.graph.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) && point[0] >= 0 && point[0] <= 1))));
}
export function createPanelRenderer({frame,title,tabs,cards,status}) {
  let active;
  return function render(payload) {
    if (!valid(payload)) return false;
    frame.dataset.theme = payload.theme;
    title.textContent = payload.name;
    const visible = sections.filter(section => payload.tiles.some(tile => tile.section === section));
    if (!visible.includes(active)) active = visible[0];
    tabs.replaceChildren(...visible.map(section => {
      const b = document.createElement("button");
      b.textContent = section;
      b.setAttribute("aria-pressed", String(section === active));
      b.onclick = () => {active = section; render(payload);};
      return b;
    }));
    cards.replaceChildren(...payload.tiles.filter(tile => tile.section === active).map(tile => {
      const card = document.createElement("article"), number = document.createElement("strong");
      card.className = "tile";
      const names = {unavailable:"Ikke tilgængelig",unknown:"Ukendt",on:"Tændt",off:"Slukket"};
      number.textContent = Object.prototype.hasOwnProperty.call(names,tile.value) ? names[tile.value] : [tile.value,tile.unit].filter(Boolean).join(" ");
      card.append(tile.label, number);
      if (tile.graph) card.append(graph(tile.graph));
      return card;
    }));
    status.textContent = cards.children.length ? "" : "Ingen felter på panelet endnu.";
    return true;
  };
}
