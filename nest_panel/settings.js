const get = id=>document.getElementById(id);
const address = get("lan-address"), direct = get("direct-mode"), device = get("cast-device");
const panels = get("cast-panel"), status = get("lan-status"), help = get("cast-help");
const out = get("lan-link");
let csrf, enabled = false, busy = false, watch, savedPanels = [], screensLoaded = false;
let offSaved = {}, offDraft = [], offCatalog = [], offBusy = false, nightPlans = {}, nightBusy = false;
const allow = get("allow-controls"), allowLink = get("allow-link-controls");
const readPreference = key => { try {return localStorage.getItem("nest-panel:"+key);} catch {return null;} };
const writePreference = (key,value) => {
  try {
    if (value) localStorage.setItem("nest-panel:"+key,value);
    else localStorage.removeItem("nest-panel:"+key);
  } catch { /* The current choice still works with storage disabled. */ }
};
const screenKey = () => panels.value && device.value ? "allow:"+panels.value+":"+device.value : null;
function restoreScreenChoice() {
  const key = screenKey();
  allow.checked = !!key && readPreference(key)==="yes";
}

const post = (path, body) => fetch(path,{method:"POST",cache:"no-store",
  headers:{"Content-Type":"application/json","X-Panel-CSRF":csrf},body:JSON.stringify(body)});
async function api(path, body) {
  const response = body ? await post(path,body) : await fetch(path,{cache:"no-store"});
  if (!response.ok) throw new Error();
  return response.json();
}
function currentAddress() {
  const match = /^(\d{1,3}(?:\.\d{1,3}){3}):([1-9]\d{0,4})$/.exec(address.value.trim());
  const ip = match ? match[1].split(".").map(Number) : [];
  const [a,b] = ip;
  const local = ip.length === 4 && ip.every(n=>n<=255) &&
    (a===10 || a===192 && b===168 || a===172 && b>=16 && b<=31);
  if (!local || Number(match[2])>65535) return null;
  return ip.join(".")+":"+match[2];
}
function noteForControls(hasControls) {
  if (!hasControls) return "Gem mindst ét Tænd/sluk-felt eller én trykknap i panelet for at slå betjening til.";
  if (!device.value) return "Vælg en Cast-skærm først. Valget huskes kun for dette panel og denne skærm.";
  return allow.checked ? "Næste Cast til denne skærm får betjening. Valget huskes i denne browser." :
    "Vil du bruge knapperne? Markér betjening før Cast. Den markering gælder ikke skærmlinks.";
}
function controls() {
  const value = currentAddress();
  const probe = get("probe");
  probe.hidden = !value;
  if (value) probe.href = "http://"+value+"/display.html?probe=1";
  const hasControls = !!offSaved[panels.value]?.length || nightPlans[panels.value]?.mode === "automation" || savedPanels.find(p=>p.id === panels.value)?.tiles.some(t=>["toggle","press"].includes(t.kind));
  if (!hasControls) allow.checked = allowLink.checked = false;
  allow.disabled = busy || !hasControls || !screensLoaded || !device.value;
  allowLink.disabled = busy || !hasControls;
  const noteText = noteForControls(hasControls);
  const note = get("control-note");
  note.classList.toggle("control-reminder",Boolean(hasControls && !allow.checked));
  note.textContent = noteText;
  get("make-link").disabled = !enabled || busy || !panels.value || !value;
  get("stop-link").disabled = !enabled || busy || !panels.value;
  device.disabled = !screensLoaded || busy;
  get("send-cast").disabled = get("make-link").disabled || !screensLoaded || !device.value;
  get("save-cast").disabled = !value || !csrf;
}
function clear() {
  watch = null;
  get("lan-output").hidden = true; out.value = ""; get("open-link").removeAttribute("href"); status.textContent = "";
}
const action = (panel, action, controls)=>api("api/lan",{panel,action,...(typeof controls==="boolean"?{controls}:{})});
function watchPanel(panel) {
  const id = {}, started = Date.now();
  watch = id;
  async function check() {
    if (watch !== id) return;
    try {
      const result = await action(panel,"status");
      if (watch !== id) return;
      const elapsed = Date.now()-started > 16000;
      if (result.rendered) status.textContent = "En skærm har bekræftet visningen.";
      else if (result.stage === "idle") {
        status.textContent = "Skærmlinket er lukket eller udløbet."; return;
      } else if (result.stage === "data") status.textContent = "Paneldata er hentet; afventer visning på skærmen.";
      else if (result.stage === "page") status.textContent = "Skærmen åbnede siden, men har ikke hentet paneldata endnu.";
      else status.textContent = elapsed ? "Ingen skærm har åbnet siden. Test skærmporten. Hvis linket åbner i browseren, så prøv direkte visning på Nest Hub." : "Venter på kvittering fra skærmen.";
    } catch { if (watch === id) status.textContent = "Kunne ikke hente skærmens status."; }
    if (watch === id) setTimeout(check,3000);
  }
  check();
}
address.oninput = controls;
device.onchange = () => {
  if (device.value) writePreference("last-screen:"+panels.value,device.value);
  restoreScreenChoice(); controls();
};
allow.onchange = () => {
  const key = screenKey();
  if (key) writePreference(key,allow.checked?"yes":"");
  controls();
};
panels.onchange = () => {allowLink.checked=false;restoreScreenChoice();clear();resetLights();resetNight();controls();};
get("lan-form").onsubmit = async event => {
  event.preventDefault();
  try {await api("api/lan/settings",{address:currentAddress(),force:direct.checked});get("settings-status").textContent = "Cast-indstillingerne er gemt.";}
  catch {get("settings-status").textContent = "Kunne ikke gemme indstillingerne.";}
};
get("make-link").onclick = async () => {
  const panel = panels.value, value = currentAddress();
  if (!value) return;
  const linkControls = allowLink.checked;
  busy = true; clear(); controls();
  try {
    const {key} = await action(panel,"start",linkControls);
    allowLink.checked = false;
    if (panels.value !== panel) return;
    out.value = "http://"+value+"/display.html#screen="+key;
    get("open-link").href = out.value;
    get("lan-output").hidden = false;
    watchPanel(panel);
  } catch {status.textContent = "Kunne ikke oprette skærmlinket.";}
  finally {busy = false; controls();}
};
get("stop-link").onclick = async () => {
  const panel = panels.value;
  busy = true; controls();
  try {await action(panel,"stop");clear();status.textContent = "Skærmlinket er lukket.";}
  catch {status.textContent = "Kunne ikke lukke skærmlinket.";}
  finally {busy = false; controls();}
};
get("refresh-screens").onclick = async () => {
  const requestedPanel = panels.value;
  const previous = device.value || readPreference("last-screen:"+requestedPanel);
  screensLoaded = false;
  device.replaceChildren(new Option("Indlæser skærme…","")); controls();
  get("refresh-screens").disabled = true;
  try {
    const result = await api("api/lan/devices");
    if (!result.available) { help.textContent = "Cast kræver DashCast-integrationen. Du kan stadig oprette et skærmlink."; return; }
    device.replaceChildren(new Option("Vælg en ledig skærm",""));
    screensLoaded = result.devices.some(screen=>screen.ready);
    for (const screen of result.devices) {
      const row = new Option(screen.name+(screen.ready?"":" (optaget eller offline)"),screen.id);
      row.disabled = !screen.ready;
      device.append(row);
    }
    if (panels.value === requestedPanel && previous && [...device.options].some(o=>o.value===previous && !o.disabled)) device.value = previous;
    restoreScreenChoice();
    help.textContent = result.devices.length ? "Vælg en ledig skærm." : "Der blev ikke fundet nogen Cast-skærme.";
  } catch { help.textContent = "Kunne ikke finde skærme i Home Assistant."; }
  finally {
    if (!device.value && !screensLoaded) device.options[0].textContent = "Ingen ledige skærme";
    get("refresh-screens").disabled = false; controls();
  }
};
get("send-cast").onclick = async () => {
  const panel = panels.value, target = device.value, value = currentAddress();
  if (!panel || !target || !value || !screensLoaded || busy) return;
  const castControls = allow.checked;
  busy = true; clear(); controls(); status.textContent = "Sender til skærmen…";
  try {
    const response = await post("api/lan/cast",{panel,device:target,address:value,force:direct.checked,controls:castControls});
    if (panels.value !== panel) return;
    if (response.status === 409) {status.textContent = "Skærmen er optaget eller offline. Stop evt. den gamle Cast-session, og find skærme igen."; return;}
    if (response.status === 424) {status.textContent = "DashCast er ikke tilgængelig i Home Assistant."; return;}
    if (!response.ok) throw new Error();
    watchPanel(panel);
  } catch {status.textContent = "Kunne ikke sende panelet til skærmen.";}
  finally {busy = false; controls();}
};
const offFind = get("off-find");
function resetLights() {
  offDraft = [...(offSaved[panels.value]||[])];
  offFind.value = "";
  get("off-status").textContent = "";
  renderLights();
}
function renderLights() {
  get("save-lights-off").disabled = offBusy || !panels.value ||
    JSON.stringify(offDraft)===JSON.stringify(offSaved[panels.value]||[]);
  const name = id=>offCatalog.find(row=>row.entity_id===id)?.name || "Ikke tilgængelig lampe";
  get("off-count").textContent = offDraft.length+" valgt";
  get("off-picked").replaceChildren(...offDraft.map(id=>{
    const button=document.createElement("button");button.type="button";button.textContent=name(id)+" ×";
    button.disabled=offBusy;button.onclick=()=>{offDraft=offDraft.filter(e=>e!==id);renderLights();};
    return button;
  }));
  const q=offFind.value.trim().toLocaleLowerCase("da");
  get("off-options").replaceChildren(...offCatalog.filter(row=>[row.name,row.entity_id].some(value=>value.toLocaleLowerCase("da").includes(q))).slice(0,30).map(row=>{
    const label=document.createElement("label"), input=document.createElement("input");
    input.type="checkbox";input.value=row.entity_id;input.checked=offDraft.includes(row.entity_id);
    input.disabled=offBusy || !input.checked && offDraft.length>=48;
    input.onchange=()=>{
      offDraft=input.checked?[...offDraft,row.entity_id]:offDraft.filter(e=>e!==row.entity_id);
      renderLights();
      [...get("off-options").querySelectorAll("input")].find(el=>el.value===row.entity_id)?.focus();
    };
    label.append(row.name,input);return label;
  }));
}
offFind.oninput=renderLights;
get("save-lights-off").onclick=async()=>{
  const panel=panels.value;
  if(!panel||offBusy)return;
  offBusy=true;renderLights();
  try{
    const result=await api("api/lan/lights-off",{panel,lights:offDraft});
    offSaved[panel]=result.lights;
    if(panels.value===panel){
      offDraft=[...result.lights];clear();restoreScreenChoice();
      get("off-status").textContent="Gemt. Start Cast igen for at bruge det nye valg.";
      nightUI();
    }
  }catch{if(panels.value===panel)get("off-status").textContent="Kunne ikke gemme valget.";}
  finally{offBusy=false;renderLights();controls();}
};
const nightMode=get("night-mode"), nightAutomation=get("night-automation"), nightStatus=get("night-status");
function nightUI(){
  get("night-picker").hidden=nightMode.value!=="automation";
  get("save-night").disabled=!panels.value || nightBusy || (nightMode.value==="automation"&&!nightAutomation.value) ||
    (nightMode.value==="lights"&&!offSaved[panels.value]?.length);
  if(nightMode.value==="lights"&&!offSaved[panels.value]?.length)nightStatus.textContent="Vælg lamper under Sluk alt først.";
}
function resetNight(){
  const plan=nightPlans[panels.value];
  nightMode.value=plan?.mode||"off";
  nightAutomation.replaceChildren(new Option("Vælg automation",""));
  if(plan?.automation){nightAutomation.append(new Option(plan.name,plan.automation));nightAutomation.value=plan.automation;}
  nightStatus.textContent="";
  nightUI();
}
nightMode.onchange=()=>{nightStatus.textContent="";nightUI();};
nightAutomation.onchange=nightUI;
get("find-automations").onclick=async()=>{
  const panel=panels.value, previous=nightAutomation.value, button=get("find-automations");
  button.disabled=true;
  try{
    const options=(await api("api/lan/night-options")).automations;
    if(panel!==panels.value)return;
    nightAutomation.replaceChildren(new Option("Vælg automation",""),...options.map(a=>new Option(a.name,a.id)));
    if(options.some(a=>a.id===previous))nightAutomation.value=previous;
    nightStatus.textContent=options.length?"":"Ingen automationer fundet.";
  }catch{if(panel===panels.value)nightStatus.textContent="Kunne ikke hente automationerne.";}
  finally{button.disabled=false;nightUI();}
};
get("save-night").onclick=async()=>{
  if(nightBusy)return;
  const panel=panels.value;
  nightBusy=true;nightUI();
  try{
    const result=await api("api/lan/night",{panel,mode:nightMode.value,automation:nightAutomation.value});
    nightPlans[panel]=result.plan;
    if(panel===panels.value){clear();restoreScreenChoice();nightStatus.textContent="Godnat er gemt. Start Cast igen.";}
  }catch{if(panel===panels.value)nightStatus.textContent="Kunne ikke gemme Godnat.";}
  finally{nightBusy=false;nightUI();controls();}
};
try {
  const [settings,saved,entities] = await Promise.all([api("api/lan/status"),api("api/panels"),api("api/entities")]);
  offSaved=settings.offLights||{}; nightPlans=settings.nightPlans||{}; offCatalog=entities.entities.filter(row=>row.entity_id.startsWith("light."));
  enabled = settings.enabled; csrf = saved.csrf; savedPanels = saved.panels;
  address.value = settings.address || ""; direct.checked = settings.force === true;
  panels.replaceChildren(...saved.panels.map(p=>new Option(p.name,p.id)));
  const selected = new URLSearchParams(location.search).get("panel");
  if (saved.panels.some(p=>p.id===selected)) panels.value = selected;
  get("lan-form").hidden = get("screen-actions").hidden = get("cast-controls").hidden = get("lights-off-settings").hidden = get("night-settings").hidden = !enabled;
  if (!enabled) get("lan-help").textContent = "Slå lan_display til og vælg værtsport i Home Assistants app-konfiguration. Gem, og genstart appen.";
  else if (!panels.value) status.textContent = "Gem et panel i panelbyggeren først.";
  resetLights();resetNight();controls();
} catch {status.textContent = "Kunne ikke hente indstillingerne.";}
