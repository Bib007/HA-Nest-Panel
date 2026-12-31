import {t, locale} from "./i18n.js";
const byId = id => document.getElementById(id);
const search = byId("search"), list = byId("entities"), save = byId("save"), status = byId("status");
let selected = new Set(), rows = [], token;
async function api(path, options) {
  const response = await fetch(path, {cache: "no-store", ...options});
  if (!response.ok) throw new Error("Request failed");
  return response.json();
}
function render() {
  const term = search.value.trim().toLocaleLowerCase(locale());
  const matches = rows.filter(row => (row.name + " " + row.entity_id).toLocaleLowerCase(locale()).includes(term));
  const fragment = document.createDocumentFragment();
  for (const row of matches) {
    const label = document.createElement("label"), box = document.createElement("input"), id = document.createElement("small");
    box.type = "checkbox"; box.checked = selected.has(row.entity_id);
    box.addEventListener("change", () => {
      if (box.checked && selected.size >= 48) {
        box.checked = false; status.textContent = t("Du kan vælge op til 48 entiteter.","You can select up to 48 entities."); return;
      }
      if (box.checked) selected.add(row.entity_id); else selected.delete(row.entity_id);
      status.textContent = t(`${selected.size} valgt`, `${selected.size} selected`);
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
    status.textContent = t("Valget er gemt.","Selection saved.");
  } catch { status.textContent = t("Kunne ikke gemme. Genindlæs siden og prøv igen.","Could not save. Reload the page and try again."); }
  finally { save.disabled = false; search.disabled = false; list.inert = false; }
});
try {
  const [settings, catalog] = await Promise.all([api("api/config"), api("api/entities")]);
  selected = new Set(settings.entities); token = settings.csrf;
  rows = catalog.entities;
  for (const id of selected) if (!rows.some(row => row.entity_id === id)) rows.push({entity_id:id, name:t("Ikke tilgængelig","Unavailable")});
  rows.sort((a,b) => a.name.localeCompare(b.name, locale()));
  search.disabled = false; save.disabled = false;
  status.textContent = t(`${selected.size} valgt`, `${selected.size} selected`); render();
} catch { status.textContent = t("Kunne ikke hente Home Assistant. Genindlæs siden for at prøve igen.","Could not connect to Home Assistant. Reload the page to try again."); }
