const byId = id => document.getElementById(id);
const search = byId("search"), list = byId("entities"), save = byId("save"), status = byId("status");
let selected = new Set(), rows = [], token;
async function api(path, options) {
  const response = await fetch(path, {cache: "no-store", ...options});
  if (!response.ok) throw new Error("Request failed");
  return response.json();
}
function render() {
  const term = search.value.trim().toLocaleLowerCase("da");
  const matches = rows.filter(row => (row.name + " " + row.entity_id).toLocaleLowerCase("da").includes(term));
  const fragment = document.createDocumentFragment();
  for (const row of matches) {
    const label = document.createElement("label"), box = document.createElement("input"), id = document.createElement("small");
    box.type = "checkbox"; box.checked = selected.has(row.entity_id);
    box.addEventListener("change", () => {
      if (box.checked && selected.size >= 48) {
        box.checked = false; status.textContent = "Du kan vælge op til 48 entiteter."; return;
      }
      if (box.checked) selected.add(row.entity_id); else selected.delete(row.entity_id);
      status.textContent = selected.size + " valgt";
    });
    id.textContent = row.entity_id;
    label.append(box, " " + row.name, id);
    fragment.append(label);
  }
  list.replaceChildren(fragment);
}
search.addEventListener("input", render);
save.addEventListener("click", async () => {
  save.disabled = true; search.disabled = true;
  list.inert = true;
  try {
    await api("api/config", {method:"POST", headers:{"Content-Type":"application/json","X-Panel-CSRF":token}, body:JSON.stringify({entities:[...selected]})});
    status.textContent = "Valget er gemt.";
  } catch { status.textContent = "Kunne ikke gemme. Genindlæs siden og prøv igen."; }
  finally { save.disabled = false; search.disabled = false; list.inert = false; }
});
try {
  const [settings, catalog] = await Promise.all([api("api/config"), api("api/entities")]);
  selected = new Set(settings.entities); token = settings.csrf;
  rows = catalog.entities;
  for (const id of selected) if (!rows.some(row => row.entity_id === id)) rows.push({entity_id:id, name:"Ikke tilgængelig"});
  rows.sort((a,b) => a.name.localeCompare(b.name, "da"));
  search.disabled = false; save.disabled = false;
  status.textContent = selected.size + " valgt"; render();
} catch { status.textContent = "Kunne ikke hente Home Assistant. Genindlæs siden for at prøve igen."; }
