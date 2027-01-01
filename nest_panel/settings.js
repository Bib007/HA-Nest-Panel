import {t} from "./i18n.js";
const get = id=>document.getElementById(id);
const query = new URLSearchParams(location.search);
const guided = query.get("show") === "1";
const address = get("lan-address"), direct = get("direct-mode"), device = get("cast-device");
const panels = get("cast-panel"), status = get("lan-status"), help = get("cast-help");
const out = get("lan-link"), replaceCast = get("replace-dashcast");
const quietSound = get("quiet-sound"), soundStatus = get("quiet-sound-status");
const restartButton=get("restart-button"), restartStatus=get("restart-status");
let restartButtonsLoaded=false;
const restartKey=()=>panels.value&&device.value?"restart:"+panels.value+":"+device.value:null;
function restoreRestartChoice(){
  const wanted=readPreference(restartKey()||"")||"";
  restartButton.value=[...restartButton.options].some(o=>o.value===wanted)?wanted:"";
}
const watchdog = get("watch-cast"), watchReplace = get("watch-replace"), watchStatus = get("watch-status");
const quietStart = get("quiet-start"), quietEnd = get("quiet-end");
const watchNotes = {
  "waiting-for-first-display":t("Genforbindelse venter på den første bekræftede visning.","Automatic reconnection is waiting for the screen’s first confirmation."),
  active:t("Genforbindelse er aktiv. Skærmen har vist panelet.","Automatic reconnection is active. The screen has displayed the panel."),
  quiet:t("Genforbindelse venter til stilleperioden er slut.","Automatic reconnection is paused until quiet hours end."),
  busy:t("Genforbindelse venter på en ledig skærm.","Automatic reconnection is waiting for an available screen."),
  waiting:t("Genforbindelse afventer et nyt livstegn fra skærmen.","Automatic reconnection is waiting for a fresh signal from the screen."),
  retrying:t("Genforbindelse er forsøgt. Venter på svar fra skærmen.","Reconnection attempted. Waiting for the screen to respond."),
  "retry-failed":t("Genforbindelse kunne ikke bekræftes. Start Cast igen.","Reconnection could not be confirmed. Start casting again."),
  disabled:t("Der er ingen aktiv genforbindelse for det valgte panel.","There is no active reconnection for the selected panel.")
};
const showWatch = state=>{watchStatus.textContent=watchNotes[state]||"";};
const watchZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
get("watch-zone").textContent = watchZone ? t(`Tiderne følger din browsers tidszone: ${watchZone}`, `Times follow your browser’s time zone: ${watchZone}`) : t("Tidszonen kunne ikke findes.","The time zone could not be detected.");
let csrf, enabled = false, busy = false, watch, savedPanels = [], screensLoaded = false;
let offSaved = {}, nightPlans = {};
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
  if (!hasControls) return t("Gem et tænd/sluk-felt, en trykknap eller en lysgruppe for at slå betjening til.","Save a toggle, button or light group to enable controls.");
  if (!device.value) return t("Vælg en Cast-skærm først. Valget huskes kun for dette panel og denne skærm.","Choose a Cast screen first. This setting is remembered only for this panel and screen.");
  return allow.checked ? t("Næste Cast til denne skærm får betjening. Valget huskes i denne browser.","The next Cast session on this screen will allow controls. This setting is remembered in this browser.") :
    t("Vil du bruge knapperne? Markér betjening før Cast. Den markering gælder ikke skærmlinks.","To use the buttons, enable controls before casting. This setting does not affect screen links.");
}
function controls() {
  const value = currentAddress();
  const probe = get("probe");
  probe.hidden = !value;
  if (value) probe.href = "http://"+value+"/display.html?probe=1";
  const hasControls = !!offSaved[panels.value]?.length || ["automation","custom","notice"].includes(nightPlans[panels.value]?.mode) || savedPanels.find(p=>p.id === panels.value)?.tiles.some(t=>["toggle","press","light_group"].includes(t.kind));
  if (!hasControls) allow.checked = allowLink.checked = false;
  allow.disabled = busy || !hasControls || !screensLoaded || !device.value;
  quietSound.disabled = busy || !screensLoaded || !device.value;
  watchReplace.disabled = busy || !watchdog.checked;
  restartButton.disabled=busy||!restartButtonsLoaded||!device.value;
  get("find-restart-buttons").disabled=busy;
  get("check-watch").disabled = busy || !panels.value;
  allowLink.disabled = busy || !hasControls;
  const noteText = noteForControls(hasControls);
  const note = get("control-note");
  note.classList.toggle("control-reminder",Boolean(hasControls && !allow.checked));
  note.textContent = noteText;
  get("make-link").disabled = !enabled || busy || !panels.value || !value;
  get("stop-link").disabled = !enabled || busy || !panels.value;
  device.disabled = !screensLoaded || busy;
  const replacing = device.selectedOptions[0]?.dataset.replaceable === "true";
  get("replace-row").hidden = !replacing;
  replaceCast.disabled = busy || !replacing;
  get("send-cast").disabled = get("make-link").disabled || !screensLoaded || !device.value || (replacing && !replaceCast.checked);
  get("save-cast").disabled = !value || !csrf;
  if (guided) for(const id of ["show-in-browser","show-on-cast"]) get(id).disabled = busy || !value || !panels.value || !enabled;
}
function clear() {
  watch = null;
  watchStatus.textContent="";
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
      if (result.watchdog) showWatch(result.watchdog);
      const elapsed = Date.now()-started > 16000;
      if (result.rendered) status.textContent = t("En skærm har bekræftet visningen.","A screen confirmed that it displayed the panel.");
      else if (result.stage === "idle") {
        status.textContent = t("Skærmlinket er lukket eller udløbet.","The screen link was closed or has expired."); return;
      } else if (result.stage === "data") status.textContent = t("Paneldata er hentet; afventer visning på skærmen.","Panel data loaded. Waiting for the screen to display it.");
      else if (result.stage === "page") status.textContent = t("Skærmen åbnede siden, men har ikke hentet paneldata endnu.","The screen opened the page but has not loaded the panel data yet.");
      else status.textContent = elapsed ? t("Ingen skærm har åbnet siden. Test skærmporten. Hvis linket åbner i browseren, så prøv direkte visning på Nest Hub.","No screen opened the page. Test the screen port. If the link opens in your browser, try opening it directly on the Nest Hub.") : t("Venter på kvittering fra skærmen.","Waiting for confirmation from the screen.");
    } catch { if (watch === id) status.textContent = t("Kunne ikke hente skærmens status.","Could not retrieve the screen status."); }
    if (watch === id) setTimeout(check,3000);
  }
  check();
}
address.oninput = controls;
watchdog.onchange = ()=>{if(!watchdog.checked)watchReplace.checked=false;controls();};
get("check-watch").onclick=async()=>{
  const panel=panels.value;
  try {
    const result=await action(panel,"status");
    if (panels.value===panel) showWatch(result.watchdog||"disabled");
  } catch {if(panels.value===panel)watchStatus.textContent=t("Kunne ikke hente status for genforbindelse.","Could not retrieve the reconnection status.");}
};
replaceCast.onchange = controls;
device.onchange = () => {
  watchdog.checked = watchReplace.checked = quietSound.checked = replaceCast.checked = false;
  soundStatus.textContent = "";
  if (device.value) writePreference("last-screen:"+panels.value,device.value);
  restoreScreenChoice();restoreRestartChoice(); controls();
};
allow.onchange = () => {
  const key = screenKey();
  if (key) writePreference(key,allow.checked?"yes":"");
  controls();
};
panels.onchange = () => {watchdog.checked=watchReplace.checked=quietSound.checked=replaceCast.checked=false;soundStatus.textContent="";allowLink.checked=false;restoreScreenChoice();restoreRestartChoice();clear();controls();};
get("lan-form").onsubmit = async event => {
  event.preventDefault();
  try {
    await api("api/lan/settings",{address:currentAddress(),force:direct.checked});
    get("settings-status").textContent = t("Cast-indstillingerne er gemt.","Cast settings saved.");
    if(guided) {get("cast-setup").open=false;get("show-in-browser").focus();}
  }
  catch {get("settings-status").textContent = t("Kunne ikke gemme indstillingerne.","Could not save the settings.");}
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
  } catch {status.textContent = t("Kunne ikke oprette skærmlinket.","Could not create the screen link.");}
  finally {busy = false; controls();}
};
get("stop-link").onclick = async () => {
  const panel = panels.value;
  busy = true; controls();
  try {await action(panel,"stop");clear();status.textContent = t("Skærmlinket er lukket.","Screen link closed.");}
  catch {status.textContent = t("Kunne ikke lukke skærmlinket.","Could not close the screen link.");}
  finally {busy = false; controls();}
};
get("refresh-screens").onclick = async () => {
  if (get("refresh-screens").disabled) return;
  const requestedPanel = panels.value;
  const previous = device.value || readPreference("last-screen:"+requestedPanel);
  screensLoaded = false;
  replaceCast.checked = false;
  device.replaceChildren(new Option(t("Indlæser skærme…","Loading screens…"),"")); controls();
  get("refresh-screens").disabled = true;
  try {
    const result = await api("api/lan/devices");
    if (!result.available) { help.textContent = t("Cast kræver DashCast-integrationen. Du kan stadig oprette et skærmlink.","Casting requires the DashCast integration. You can still create a screen link."); return; }
    device.replaceChildren(new Option(t("Vælg en ledig skærm","Choose an available screen"),""));
    screensLoaded = result.devices.some(screen=>screen.ready||screen.replaceable);
    for (const screen of result.devices) {
      const row = new Option(screen.name+(screen.replaceable?t(" (viser DashCast)"," (showing DashCast)"):screen.ready?"":t(" (optaget eller offline)"," (busy or offline)")),screen.id);
      row.disabled = !screen.ready && !screen.replaceable;
      if (screen.replaceable) row.dataset.replaceable="true";
      device.append(row);
    }
    if (panels.value === requestedPanel && previous && [...device.options].some(o=>o.value===previous && !o.disabled)) device.value = previous;
    restoreScreenChoice();restoreRestartChoice();
    help.textContent = result.devices.length ? t("Vælg en ledig skærm.","Choose an available screen.") : t("Der blev ikke fundet nogen Cast-skærme.","No Cast screens were found.");
  } catch { help.textContent = t("Kunne ikke finde skærme i Home Assistant.","Could not find screens in Home Assistant."); }
  finally {
    if (!device.value && !screensLoaded) device.options[0].textContent = t("Ingen ledige skærme","No available screens");
    get("refresh-screens").disabled = false; controls();
  }
};
get("find-restart-buttons").onclick=async()=>{
  const button=get("find-restart-buttons");button.disabled=true;
  try{
    const result=await api("api/lan/restart-buttons");
    restartButton.replaceChildren(new Option(t("Ingen knap","No button"),""),...result.buttons.map(row=>new Option(row.name,row.id)));
    restartButtonsLoaded=true;restoreRestartChoice();
    restartStatus.textContent=result.buttons.length?t("Vælg en knaphjælper og start Cast.","Choose a button helper and start casting."):t("Der er ingen knaphjælpere i Home Assistant endnu.","There are no button helpers in Home Assistant yet.");
  }catch{restartStatus.textContent=t("Kunne ikke hente knaphjælpere.","Could not retrieve button helpers.");}
  finally{controls();}
};
restartButton.onchange=()=>{const key=restartKey();if(key)writePreference(key,restartButton.value);};
get("send-cast").onclick = async () => {
  const panel = panels.value, target = device.value, value = currentAddress();
  if (!panel || !target || !value || !screensLoaded || busy) return;
  const castControls = allow.checked;
  const replace = device.selectedOptions[0]?.dataset.replaceable==="true" && replaceCast.checked;
  if (watchdog.checked && (!watchZone || !quietStart.value || !quietEnd.value || quietStart.value===quietEnd.value)) {
    status.textContent = t("Vælg to forskellige klokkeslæt for stilleperioden.","Choose different start and end times for quiet hours."); return;
  }
  const recovery = watchdog.checked ? {watchdog:{start:quietStart.value,end:quietEnd.value,zone:watchZone,replace_stalled:watchReplace.checked}} : {};
  busy = true; clear(); controls(); status.textContent = t("Sender til skærmen…","Sending to the screen…");
  try {
    soundStatus.textContent="";
    const response = await post("api/lan/cast",{panel,device:target,address:value,force:direct.checked,controls:castControls,quiet_sound:quietSound.checked,replace_dashcast:replace,...recovery,...(restartButton.value?{restart_button:restartButton.value}:{})});
    if (panels.value !== panel) return;
    if (response.status === 409) {status.textContent = t("Skærmen er optaget eller offline. Stop evt. den gamle Cast-session, og find skærme igen.","The screen is busy or offline. If needed, stop the previous Cast session and search for screens again."); return;}
    if (response.status === 424) {status.textContent = t("DashCast er ikke tilgængelig i Home Assistant.","DashCast is not available in Home Assistant."); return;}
    if (!response.ok) throw new Error();
    replaceCast.checked=false;
    const result = await response.json();
    restartStatus.textContent=result.restart_button?t("Knaphjælperen er knyttet til denne Cast-session.","The button helper is linked to this Cast session."):"";
    const soundNotes = {
      restored:t("Lydstyrken blev sænket før Cast og gendannet bagefter.","The volume was lowered before casting and restored afterwards."),
      "not-dimmed":t("Skærmen bekræftede ikke, at lydstyrken blev sænket før Cast.","The screen did not confirm that the volume was lowered before casting."),
      "volume-changed":t("Lydstyrken ændrede sig under Cast. Det nye niveau blev bevaret.","The volume changed during casting. The new level was kept."),
      unconfirmed:t("Gendannelsen kunne ikke bekræftes. Tjek lydstyrken på skærmen.","The volume restoration could not be confirmed. Check the screen’s volume.")
    };
    if (quietSound.checked) soundStatus.textContent=soundNotes[result.sound]||"";
    watchPanel(panel);
  } catch {status.textContent = t("Kunne ikke sende panelet til skærmen.","Could not send the panel to the screen.");}
  finally {busy = false; controls();}
};

try {
  const [settings,saved] = await Promise.all([api("api/lan/status"),api("api/panels")]);
  offSaved=settings.offLights||{}; nightPlans=settings.nightPlans||{};
  enabled = settings.enabled; csrf = saved.csrf; savedPanels = saved.panels;
  address.value = settings.address || ""; direct.checked = settings.force === true;
  panels.replaceChildren(...saved.panels.map(p=>new Option(p.name,p.id)));
  const selected = query.get("panel");
  if (saved.panels.some(p=>p.id===selected)) panels.value = selected;
  get("lan-form").hidden = get("screen-actions").hidden = get("cast-controls").hidden = !enabled;
  if (guided) {
    get("settings-title").textContent = t("Vis på skærm","Show on screen");
    get("settings-intro").textContent = panels.selectedOptions[0]?.textContent || "";
    get("settings-nav").querySelector("a[href='builder.html']").href = "builder.html?panel="+encodeURIComponent(panels.value);
    get("settings-nav").querySelector("[aria-current]").removeAttribute("aria-current");
    get("connection-title").textContent = t("Lokal forbindelse","Local connection");
    get("cast-setup").open = !enabled || !currentAddress();
    get("show-screen-choices").hidden = !enabled || !panels.value;
    get("cast-panel-choice").hidden = true;
    get("legacy-setup").hidden = true;
    get("destination-title").textContent = t("Visning","Display");
    get("cast-method-title").textContent = t("Cast til Nest Hub","Cast to Nest Hub");
    get("browser-method-title").textContent = t("Åbn i browser","Open in browser");
    if (enabled && !currentAddress()) get("lan-help").textContent = t(
      "Første gang: Angiv din Home Assistants lokale IP-adresse og skærmport. Du skal kun gøre det én gang.",
      "First time: Enter your Home Assistant local IP address and screen port. You only need to do this once.");
    get("screen-actions").hidden = true;
    function selectDestination(mode) {
      get("show-in-browser").setAttribute("aria-pressed",String(mode==="browser"));
      get("show-on-cast").setAttribute("aria-pressed",String(mode==="cast"));
      get("cast-controls").hidden = mode!=="cast";
      get("browser-controls").hidden = mode!=="browser";
      get("screen-actions").hidden = false;
      get("screen-actions").open = true;
      if (mode==="cast" && !screensLoaded) get("refresh-screens").click();
    }
    get("show-in-browser").onclick=()=>selectDestination("browser");
    get("show-on-cast").onclick=()=>selectDestination("cast");
  } else get("cast-advanced").open = true;
  if (!enabled) get("lan-help").textContent = t("Slå lan_display til og vælg værtsport i Home Assistants app-konfiguration. Gem, og genstart appen.","Enable lan_display and choose a host port in the Home Assistant app configuration. Save, then restart the app.");
  else if (!panels.value) status.textContent = t("Gem et panel i panelbyggeren først.","Save a panel in the panel builder first.");
  controls();
} catch {status.textContent = t("Kunne ikke hente indstillingerne.","Could not load the settings.");}
