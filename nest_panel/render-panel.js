export const sections = ["Hjem","Lys","Klima","Energi","Musik","Mere"];
const svgNS = "http://www.w3.org/2000/svg";
function bulb(lit) {
  const icon = document.createElementNS(svgNS,"svg");
  icon.setAttribute("viewBox","0 0 32 32");
  icon.setAttribute("aria-hidden","true");
  icon.setAttribute("focusable","false");
  icon.classList.add("bulb-icon");
  function path(name,d) {
    const p = document.createElementNS(svgNS,"path");
    p.classList.add(name); p.setAttribute("d",d); icon.append(p);
  }
  path("bulb-glass","M12 22c0-2-2.5-3.1-2.5-7a6.5 6.5 0 1 1 13 0c0 3.9-2.5 5-2.5 7z");
  path("bulb-base","M12 25h8m-6 3h4");
  if (lit) path("bulb-rays","M16 2v3M5 6l2 2m18 0 2-2M2 15h3m22 0h3");
  return icon;
}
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
      (tile.lights === undefined || (tile.lights && Array.isArray(tile.lights.on) && tile.lights.on.length <= 48 &&
        tile.lights.on.every(name => typeof name === "string" && name.length <= 120) &&
        Number.isInteger(tile.lights.unknown) && tile.lights.unknown >= 0 && tile.lights.unknown <= 48)) &&
      (tile.icon === undefined || (tile.icon === "bulb" && tile.control === "toggle")) &&
      (tile.control === undefined || ["toggle","press"].includes(tile.control)) &&
      (tile.slot === undefined || (Number.isInteger(tile.slot) && tile.slot >= 0 && tile.slot < 24)) &&
      (tile.graph === undefined || (Array.isArray(tile.graph) && tile.graph.length <= 30 &&
        tile.graph.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) && point[0] >= 0 && point[0] <= 1))));
}
export function createPanelRenderer({frame,title,tabs,cards,status,perform}) {
  let active, shown;
  const pending = new Set(), recentTap = new Map();
  function render(payload) {
    if (!valid(payload)) return false;
    shown = payload;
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
      const isBulb = tile.icon === "bulb";
      const info = isBulb ? document.createElement("div") : card;
      if (isBulb) {
        card.classList.add("light-tile");
        info.className = "light-info";
        card.append(info);
      }
      info.append(tile.label);
      if (tile.control !== "press") info.append(number);
      if (tile.control) {
        const button = document.createElement("button");
        button.className = "tile-action";
        const isOn = tile.value === "on", isToggle = tile.control === "toggle";
        if (isToggle) button.setAttribute("aria-pressed", String(isOn));
        button.textContent = isToggle ? (isOn ? "Sluk" : "Tænd") : "Tryk";
        button.setAttribute("aria-label",button.textContent+" "+tile.label);
        if (isBulb) {
          button.classList.add("light-action");
          button.dataset.lit = String(isOn);
          button.replaceChildren(bulb(isOn));
        }
        const stateOk = isToggle ? ["on","off"].includes(tile.value) : tile.value !== "unavailable";
        button.disabled = !perform || tile.slot === undefined || !stateOk || pending.has(tile.slot);
        async function activate() {
          if (button.disabled || pending.has(tile.slot)) return;
          pending.add(tile.slot);
          button.disabled = true;
          try { await perform(tile.slot, isToggle ? (isOn ? "turn_off" : "turn_on") : "press"); }
          finally { pending.delete(tile.slot); if (shown) render(shown); }
        }
        button.onclick = () => {
          if (Date.now() - (recentTap.get(tile.slot) || 0) >= 500) activate();
        };
        // Some Cast receivers pass touch events without synthesizing a click.
        // Leave swipes untouched, and suppress the synthetic click after an accepted tap.
        let touch;
        button.addEventListener("touchstart", event => {
          const t = event.touches[0];
          touch = !button.disabled && event.touches.length === 1 ?
            {id:t.identifier,x:t.clientX,y:t.clientY,at:Date.now()} : null;
        }, {passive:true});
        button.addEventListener("touchcancel",()=>{touch=null;}, {passive:true});
        button.addEventListener("touchend", event => {
          const start = touch;
          touch = null;
          if (!start || button.disabled || event.touches.length || Date.now()-start.at>700) return;
          const point = Array.from(event.changedTouches).find(t=>t.identifier===start.id);
          if (!point || Math.hypot(point.clientX-start.x,point.clientY-start.y)>14) return;
          if (event.cancelable) event.preventDefault();
          recentTap.set(tile.slot,Date.now());
          activate();
        }, {passive:false});
        card.append(button);
        if (!stateOk && tile.slot !== undefined) {
          const unavailable=document.createElement("small");
          unavailable.className = "control-hint";
          unavailable.textContent = "Enheden svarer ikke i Home Assistant.";
          info.append(unavailable);
        }
      }
      if (tile.lights) {
        card.classList.add("lights-card");
        if (tile.lights.on.length) {
          const names=document.createElement("ul");
          names.setAttribute("aria-label","Lys der er tændt");
          for (const name of tile.lights.on) {
            const row=document.createElement("li");row.textContent=name;names.append(row);
          }
          card.append(names);
        }
        if (tile.lights.unknown) {
          const warning=document.createElement("small");
          warning.textContent=tile.lights.unknown+" uden forbindelse";
          card.append(warning);
        }
      }
      if (tile.graph) card.append(graph(tile.graph));
      return card;
    }));
    const controls = payload.tiles.filter(t=>t.control);
    status.textContent = !cards.children.length ? "Ingen felter på panelet endnu." :
      controls.length && !controls.some(t=>t.slot !== undefined) ?
      (perform ? "Kun visning. Start en ny Cast-session med «Tillad betjening fra denne skærm»." :
        "Forhåndsvisning. Knapper virker først på en skærm med betjening slået til.") : "";
    return true;
  }
  render.clear = () => { shown = null; active = undefined; };
  return render;
}
