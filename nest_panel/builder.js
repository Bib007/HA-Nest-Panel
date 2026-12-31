const get = id => document.getElementById(id);
const sections = ["Hjem","Lys","Klima","Energi","Musik","Mere"];
let profiles = [], catalog = [], token, revision, active, saved = new Set(), preview = "Hjem", busy = false;
const current = () => profiles.find(p => p.id === active);
const message = text => {get("status").textContent = text;};
const option = (text, value) => new Option(text, value);
const nameFor = id => catalog.find(row => row.entity_id === id)?.name || id;
async function api(path, options) {
  const response = await fetch(path, {cache:"no-store", ...options});
  if (!response.ok) throw new Error();
  return response.json();
}
function renderPreview() {
  const p = current();
  get("preview").dataset.theme = p?.theme || "warm";
  get("preview-title").textContent = p?.name || "Nyt panel";
  const tabs = sections.filter(t => p?.tiles.some(tile => tile.section === t));
  if (!tabs.includes(preview)) preview = tabs[0] || "Hjem";
  get("preview-tabs").replaceChildren(...tabs.map(name => {
    const b = document.createElement("button");
    b.textContent = name; b.setAttribute("aria-pressed", String(preview === name));
    b.onclick = () => {preview = name; renderPreview();};
    return b;
  }));
  get("preview-cards").replaceChildren(...(p?.tiles || []).filter(t => t.section === preview).map(tile => {
    const el = document.createElement("article"), value = document.createElement("strong");
    el.className = "tile"; value.textContent = "—";
    el.append(tile.label || nameFor(tile.entity_id), value); return el;
  }));
}
function catalogView() {
  const term = get("find").value.trim().toLocaleLowerCase("da");
  get("entities").replaceChildren(...catalog.filter(row => (row.name + " " + row.entity_id).toLocaleLowerCase("da").includes(term))
    .slice(0,200).map(row => option(row.name + " · " + row.entity_id, row.entity_id)));
}
function render() {
  const p = current();
  get("profiles").replaceChildren(...profiles.map(row => option(row.name || "Nyt panel", row.id)));
  get("profiles").value = active || "";
  get("name").value = p?.name || ""; get("theme").value = p?.theme || "warm";
  for (const id of ["profiles","name","theme","find","entities","add"]) get(id).disabled = !p || busy;
  get("new").disabled = !token || profiles.length >= 8 || busy;
  get("save").disabled = !token || busy;
  get("remove").disabled = !p || busy;
  get("open").hidden = !saved.has(active);
  get("open").href = "display.html?panel=" + encodeURIComponent(active || "");
  get("items").replaceChildren(...(p?.tiles || []).map((tile, index) => {
    const row = document.createElement("div"), title = document.createElement("strong");
    row.className = "tile-row"; title.textContent = nameFor(tile.entity_id);
    const label = document.createElement("input"), section = document.createElement("select");
    label.placeholder = "Valgfrit navn"; label.maxLength = 48; label.value = tile.label;
    label.setAttribute("aria-label", "Navn for " + title.textContent);
    label.oninput = () => {tile.label = label.value; renderPreview();};
    section.setAttribute("aria-label", "Fane for " + title.textContent);
    section.replaceChildren(...sections.map(s => option(s,s))); section.value = tile.section;
    section.onchange = () => {tile.section = section.value; renderPreview();};
    const button = (text, action, disabled=false) => {
      const b = document.createElement("button"); b.textContent = text; b.onclick = action; b.disabled = disabled || busy;
      b.setAttribute("aria-label", text + " " + title.textContent); return b;
    };
    const move = offset => {const j = index + offset; [p.tiles[index],p.tiles[j]] = [p.tiles[j],p.tiles[index]]; render();};
    row.append(title,label,section,button("↑",() => move(-1),index === 0),
      button("↓",() => move(1),index === p.tiles.length-1),
      button("Fjern",() => {p.tiles.splice(index,1); render();}));
    return row;
  }));
  renderPreview();
}
get("profiles").onchange = e => {active = e.target.value; render();};
get("new").onclick = () => {
  const id = "panel-" + Array.from(crypto.getRandomValues(new Uint8Array(8)), n => n.toString(16).padStart(2,"0")).join("");
  profiles.push({id,name:"Nyt panel",theme:"warm",tiles:[]}); active = id; render(); get("name").focus(); get("name").select();
};
get("remove").onclick = () => {
  profiles = profiles.filter(p => p.id !== active); active = profiles[0]?.id;
  render(); message("Panelet er fjernet fra kladden. Gem for at anvende.");
};
get("name").oninput = e => {
  current().name = e.target.value;
  get("profiles").selectedOptions[0].textContent = e.target.value || "Nyt panel"; renderPreview();
};
get("theme").onchange = e => {current().theme = e.target.value; renderPreview();};
get("find").oninput = catalogView;
get("add").onclick = () => {
  const p = current(), picked = get("entities").value;
  if (!picked || p.tiles.length >= 24) return message("Vælg en entitet; hvert panel kan have op til 24 felter.");
  if (p.tiles.some(t => t.entity_id === picked && t.section === "Hjem")) return message("Entiteten ligger allerede på Hjem.");
  p.tiles.push({entity_id:picked,section:"Hjem",label:""}); render();
};
get("save").onclick = async () => {
  if (profiles.some(p => !p.name.trim())) return message("Giv hvert panel et navn.");
  busy = true; render();
  try {
    const result = await api("api/panels",{method:"POST", headers:{"Content-Type":"application/json","X-Panel-CSRF":token}, body:JSON.stringify({panels:profiles,revision})});
    revision = result.revision;
    saved = new Set(profiles.map(p => p.id)); message("Panelerne er gemt.");
  } catch { message("Kunne ikke gemme. Kontrollér navne og dubletter, og prøv igen."); }
  finally {busy = false; render();}
};
render();
try {
  const [settings, entities] = await Promise.all([api("api/panels"),api("api/entities")]);
  token = settings.csrf; revision = settings.revision; profiles = settings.panels; catalog = entities.entities;
  saved = new Set(profiles.map(p => p.id)); active = profiles[0]?.id;
  catalogView(); render(); message(profiles.length ? "" : "Tryk Nyt panel for at komme i gang.");
} catch { message("Forbindelsen til Home Assistant kunne ikke oprettes."); }
