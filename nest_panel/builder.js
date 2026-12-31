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

let lanOn = false, watching = null, screenBusy = false;
const out = get("lan-link"), status = get("lan-status");
const lanAction = (action, panel) => api("api/lan", {
  method:"POST", headers:{"Content-Type":"application/json","X-Panel-CSRF":token},
  body:JSON.stringify({panel,action})
});
function refreshLanControls() {
  get("make-link").disabled = get("stop-link").disabled = !lanOn || !saved.has(active) || screenBusy;
  get("send-cast").disabled = !lanOn || !saved.has(active) || screenBusy || !get("cast-device").value;
}
function clearLink() {
  watching = null;
  get("lan-output").hidden = true; out.value = ""; status.textContent = "";
}
async function watchScreen(panel, watch) {
  if (watching !== watch) return;
  try {
    const {rendered} = await lanAction("status", panel);
    if (watching !== watch) return;
    status.textContent = rendered ? "En skærm har bekræftet visningen." : "Venter på kvittering fra skærmen.";
  } catch { if (watching === watch) status.textContent = "Skærmens status kunne ikke hentes."; }
  if (watching === watch) setTimeout(() => watchScreen(panel, watch), 3000);
}
const address = get("lan-address");
address.oninput = () => address.setCustomValidity("");
function localAddress() {
  const match = /^(\d{1,3}(?:\.\d{1,3}){3}):([1-9]\d{0,4})$/.exec(address.value.trim());
  let ip = [];
  if (match) ip = match[1].split(".").map(Number);
  const [a,b] = ip;
  const privateIP = ip.length === 4 && ip.every(n => n <= 255) &&
    (a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168));
  if (!privateIP || Number(match[2]) > 65535) {
    address.setCustomValidity("Indtast en lokal IPv4-adresse og port, f.eks. 192.168.1.10:8100.");
    address.reportValidity(); return null;
  }
  address.setCustomValidity("");
  return ip.join(".") + ":" + match[2];
}
get("lan-form").onsubmit = async event => {
  event.preventDefault();
  const value = localAddress();
  if (!value) return;
  const panel = active;
  screenBusy = true; clearLink(); refreshLanControls();
  try {
    const {key} = await lanAction("start", panel);
    if (active !== panel) return;
    out.value = "http://" + value + "/display.html#screen=" + key;
    get("lan-output").hidden = false;
    watching = {};
    watchScreen(panel, watching);
  } catch { if (active === panel) status.textContent = "Skærmlinket kunne ikke oprettes."; }
  finally {screenBusy = false; refreshLanControls();}
};
get("stop-link").onclick = async () => {
  const panel = active;
  screenBusy = true; refreshLanControls();
  try {
    await lanAction("stop", panel);
    if (active === panel) {clearLink(); status.textContent = "Skærmlinket er lukket.";}
  } catch { if (active === panel) status.textContent = "Skærmlinket kunne ikke lukkes."; }
  finally {screenBusy = false; refreshLanControls();}
};
get("profiles").addEventListener("change", () => {clearLink(); refreshLanControls();});
get("new").addEventListener("click", () => {clearLink(); refreshLanControls();});
get("remove").addEventListener("click", () => {clearLink(); refreshLanControls();});
get("save").addEventListener("click", () => {
  const waitSave = () => {if (busy) setTimeout(waitSave,100); else refreshLanControls();};
  waitSave();
});
const device = get("cast-device"), castHelp = get("cast-help");
device.onchange = refreshLanControls;
get("refresh-screens").onclick = async () => {
  const previous = device.value;
  device.replaceChildren(option("Vælg en skærm", ""));
  refreshLanControls();
  get("refresh-screens").disabled = true;
  castHelp.textContent = "Leder efter Cast-skærme…";
  try {
    const {available, devices} = await api("api/lan/devices");
    if (!available) {
      castHelp.textContent = "Cast-knappen kræver DashCast-integrationen i Home Assistant. Du kan stadig bruge skærmlinket.";
      return;
    }
    for (const screen of devices) {
      const row = option(screen.name + (screen.ready ? "" : " (optaget eller offline)"), screen.id);
      row.disabled = !screen.ready;
      device.append(row);
    }
    if ([...device.options].some(o => o.value === previous && !o.disabled)) device.value = previous;
    castHelp.textContent = devices.length ? "Vælg en ledig skærm." : "Der blev ikke fundet nogen Cast-skærme.";
  } catch { castHelp.textContent = "Skærme kunne ikke hentes fra Home Assistant."; }
  finally {get("refresh-screens").disabled = false; refreshLanControls();}
};
get("send-cast").onclick = async () => {
  const panel = active, target = device.value, value = localAddress();
  if (!value || !target || !saved.has(panel) || screenBusy) return;
  screenBusy = true; clearLink(); refreshLanControls();
  status.textContent = "Sender til den valgte skærm…";
  try {
    const response = await fetch("api/lan/cast", {method:"POST",
      headers:{"Content-Type":"application/json","X-Panel-CSRF":token},
      body:JSON.stringify({panel, device:target, address:value})});
    if (active !== panel) return;
    if (response.status === 409) {status.textContent = "Skærmen er optaget eller offline. Find skærme igen."; return;}
    if (response.status === 424) {status.textContent = "DashCast er ikke tilgængelig i Home Assistant."; return;}
    if (!response.ok) throw new Error();
    watching = {};
    watchScreen(panel, watching);
  } catch { if (active === panel) status.textContent = "Kunne ikke sende panelet til skærmen."; }
  finally {screenBusy = false; refreshLanControls();}
};
api("api/lan/status").then(({enabled}) => {
  lanOn = enabled;
  get("lan-form").hidden = get("cast-controls").hidden = !enabled;
  if (!enabled) get("lan-help").textContent = "Slå lokal skærmvisning til i appens konfiguration for at oprette et link.";
  refreshLanControls();
}).catch(() => {get("lan-help").textContent = "Kunne ikke hente indstillingerne for lokale skærmlinks.";});
