import {createGoodnightMessage} from "./goodnight-message.js";
import {paintPanelHeader} from "./panel-header.js";
import {t} from "./i18n.js";
import {createPanelRenderer, themeAt, themes, updatePanelClock, nightClockActive} from "./render-panel.js";
const get = id => document.getElementById(id);

const render = createPanelRenderer({frame:document.body,title:get("title"),tabs:get("tabs"),cards:get("cards"),status:get("status"),perform:sendAction,performLevel:sendLevel,performPanel:action=>confirmPanelAction(action==="night")});
let last = false, reload, snapshot, changes = 0, waiting = 0, fullAbort;
const sleepScreen=get("sleep-screen"), panelContent=get("panel-content"), countdown=get("sleep-countdown");
let awakeUntil=0, wasNight=false, goodnightTheme, goodnightUntil=0;
function nextThemeChange(now,rows){
  let next=Infinity;
  for(const row of rows||[]){
    const [hour,minute]=row.at.split(":").map(Number), date=new Date(now);
    date.setHours(hour,minute,0,0);
    if(date<=now)date.setDate(date.getDate()+1);
    next=Math.min(next,date.getTime());
  }
  return next;
}
function syncNight(now){
  const config=snapshot?.clock?.night;
  const night=nightClockActive(config,now);
  if(!night||!wasNight)awakeUntil=0;
  wasNight=night;
  const remain=awakeUntil-now.getTime();
  const sleeping=night&&remain<=0&&!document.querySelector("dialog[open]");
  sleepScreen.hidden=!sleeping;
  panelContent.hidden=sleeping;
  countdown.hidden=!night||sleeping||remain<=0;
  if(!countdown.hidden)countdown.style.setProperty("--remain",Math.min(1,remain/(config.timeout*1000))*360+"deg");
  if(sleeping)updatePanelClock(get("sleep-clock"),now,snapshot.clock.night_style||config.style||snapshot.clock.style,snapshot.clock.size);
}
function keepAwake(){
  const now=new Date();
  if(wasNight&&snapshot?.clock?.night){
    awakeUntil=now.getTime()+snapshot.clock.night.timeout*1000;
    syncNight(now);
  }
}
sleepScreen.onclick=()=>{keepAwake();get("tabs").querySelector("button")?.focus({preventScroll:true});};
panelContent.addEventListener("pointerdown",keepAwake);
panelContent.addEventListener("keydown",keepAwake);
const clock = () => {
  const now=new Date();
  updatePanelClock(get("clock"),now,snapshot?.clock?.style||"digital",snapshot?.clock?.size);
  paintPanelHeader(get("clock"),get("title"),now,snapshot?.header);
  if (snapshot) document.body.dataset.theme=goodnightTheme&&now.getTime()<goodnightUntil?goodnightTheme:
    themeAt(snapshot,now.getHours()*60+now.getMinutes());
  syncNight(now);
};
clock(); setInterval(clock,1000);
// Reopening a renewed link may only change the fragment in the current document.
window.addEventListener("hashchange", () => location.reload());
const key = new URLSearchParams(location.hash.slice(1)).get("screen");
const local = /^[A-Za-z0-9_-]{43}$/.test(key || "");
const slug = new URLSearchParams(location.search).get("panel");
const headers = local ? {"X-Nest-Screen":key} : {};
async function sendLevel(slot,level) {
  if(!local)return;
  const status=get("action-status");
  waiting++;changes++;fullAbort?.abort();
  status.textContent=t("Sender niveau…","Sending level…");
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),6000);
  try{
    const response=await fetch("api/screen/level",{method:"POST",cache:"no-store",redirect:"error",signal:abort.signal,
      headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({slot,level})});
    if(response.status===403){status.textContent=t("Dette skærmlink må ikke indstille niveauet.","This screen link cannot adjust the level.");return;}
    if(response.status===429){status.textContent=t("Niveauet blev ikke sendt igen.","The level was not sent again.");return;}
    if(!response.ok)throw new Error();
    status.textContent=t("Niveau sendt til Home Assistant.","Level sent to Home Assistant.");
  }catch{status.textContent=t("Home Assistant bekræftede ikke kommandoen.","Home Assistant did not confirm the command.");}
  finally{clearTimeout(timeout);if(--waiting===0)setTimeout(()=>reload?.(),150);}
}
async function sendAction(slot, action, group=false) {
  if (!local) return;
  const status = get("action-status");
  waiting++; changes++;
  fullAbort?.abort();
  status.textContent = t("Sender…","Sending…");
  const abort = new AbortController();
  const timeout = setTimeout(()=>abort.abort(),6000);
  try {
    const response = await fetch("api/screen/action",{method:"POST",cache:"no-store",redirect:"error",signal:abort.signal,
      headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({slot,action})});
    if (response.status === 403) {status.textContent = t("Dette skærmlink må ikke styre feltet.","This screen link cannot control the device.");return;}
    if (response.status === 429) {status.textContent = t("Trykket blev ikke sendt igen.","The press was not sent again.");return;}
    if (!response.ok) throw new Error();
    status.textContent = t("Kommando sendt til Home Assistant.","Command sent to Home Assistant.");
    if (action !== "press") {
      const expected = action === "turn_on" ? "on" : "off";
      for (const delay of [0, 140, 280, 530, 900]) {
        if (delay) await new Promise(resolve=>setTimeout(resolve,delay));
        const result = await fetch("api/screen/state?slot="+slot,
          {cache:"no-store",headers,redirect:"error",signal:abort.signal});
        if (result.status === 403) {status.textContent = t("Dette skærmlink må ikke styre feltet.","This screen link cannot control the device.");return;}
        if (!result.ok) continue;
        const {value} = await result.json();
        if (value !== expected) continue;
        if (snapshot && !group) {
          snapshot = {...snapshot,tiles:snapshot.tiles.map(t=>t.slot===slot?{...t,value}:t)};
          render(snapshot);
        }
        status.textContent = group ? (expected==="on"?t("Alle valgte lys er tændt.","All selected lights are on."):t("Alle valgte lys er slukket.","All selected lights are off.")) :
          expected === "on" ? t("Tændt.","On.") : t("Slukket.","Off.");
        return;
      }
      status.textContent = t("Kommando sendt. Venter på bekræftet status fra Home Assistant.","Command sent. Waiting for Home Assistant to confirm the state.");
    }
  } catch { status.textContent = t("Home Assistant bekræftede ikke tilstanden. Tjek enheden, før du prøver igen.","Home Assistant did not confirm the state. Check the device before retrying."); }
  finally {
    clearTimeout(timeout);
    if (--waiting === 0) setTimeout(()=>reload?.(),150);
  }
}
let offDialog, goodnightMessage;
const lightsOff = get("lights-off"), nightAction=get("night-action");
const validNames=names=>Array.isArray(names)&&names.length>0&&names.length<=48&&names.every(name=>typeof name==="string"&&name.length<=120);
function canPanelAction(night){
  return local && (night ? snapshot?.night?.mode==="notice" || ["lights","automation","custom"].includes(snapshot?.night?.mode)&&validNames(snapshot?.night?.names) :
    validNames(snapshot?.lightsOff));
}
function updateOffButton(){
  lightsOff.hidden=!canPanelAction(false)||snapshot?.tiles.some(tile=>tile.panelAction==="lights_off");
  nightAction.hidden=!canPanelAction(true)||snapshot?.tiles.some(tile=>tile.panelAction==="night");
}
function confirmPanelAction(night=false) {
  if(!canPanelAction(night)||offDialog)return;
  const button=document.activeElement;
  const plan=night?snapshot.night:null;
  const mode=plan?.mode||"lights", names=plan?.names||snapshot.lightsOff||[];
  const contactList=Array.isArray(plan?.contacts)?plan.contacts.filter(c=>c&&typeof c.name==="string"&&["open","unknown"].includes(c.state)).slice(0,48):null;
  const box=document.createElement("dialog"),title=document.createElement("h2"),list=document.createElement("ul");
  box.className="sensor-dialog";box.setAttribute("aria-labelledby","confirm-lights-off-title");
  title.id="confirm-lights-off-title";title.textContent=night?t("Start Godnat?","Start Goodnight?"):t("Sluk de valgte lamper?","Turn off the selected lights?");
  if(!night)for(const name of names){const row=document.createElement("li");row.textContent=name;list.append(row);}
  if(contactList){
    const summary=document.createElement("p");
    const open=contactList.filter(entry=>entry.state==="open"), missing=contactList.length-open.length;
    summary.textContent=open.length?t("Tjek disse åbne vinduer og døre:","Check these open windows and doors:"):missing?t("Ingen bekræftede åbne vinduer eller døre.","No windows or doors are confirmed open."):t("Alle valgte vinduer og døre er lukkede.","All selected windows and doors are closed.");
    box.append(title,summary);
    if(missing){
      const warning=document.createElement("small");
      warning.textContent=missing===1?t("1 kontakt svarer ikke.","1 contact sensor is unavailable."):missing+t(" kontakter svarer ikke."," contact sensors are unavailable.");
      box.append(warning);
    }
    for(const entry of open){
      const row=document.createElement("li"), icon=document.createElement("span");
      icon.className="night-contact-icon";icon.dataset.state=entry.state;icon.setAttribute("aria-hidden","true");
      icon.textContent="↗";
      row.append(icon,entry.name+t(": Åben",": Open"));list.append(row);
    }
  }else box.append(title);
  const actions=document.createElement("div"),cancel=document.createElement("button"),confirm=document.createElement("button");
  actions.className="bar";cancel.textContent=t("Annullér","Cancel");confirm.textContent=night?t("Bekræft: Godnat","Confirm: Goodnight"):t("Bekræft: Sluk valgte lys","Confirm: Turn off selected lights");
  const cleanup=()=>{box.remove();offDialog=null;if(button?.isConnected&&!button.hidden)button.focus();};
  const close=()=>typeof box.close==="function"?box.close():cleanup();
  box.addEventListener("close",cleanup,{once:true});cancel.onclick=close;
  confirm.onclick=async()=>{
    if(confirm.disabled)return;
    confirm.disabled=true;cancel.disabled=true;close();button.disabled=true;
    const message=get("action-status");
    message.textContent=night?t("Sender Godnat…","Sending Goodnight…"):t("Sender sluk til de valgte lamper…","Turning off the selected lights…");
    const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),6000);
    try{
      const response=await fetch(night?"api/screen/night":"api/screen/lights-off",{method:"POST",cache:"no-store",redirect:"error",signal:abort.signal,
        headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({confirm:true})});
      if(!response.ok)throw new Error();
      const {count}=await response.json();
      message.textContent=mode==="automation"?t("Godnat er sendt til Home Assistant.","Goodnight sent to Home Assistant."):
        mode==="notice"?t("Godnat er startet.","Goodnight started."):count===1?t("Sluk sendt til 1 lampe.","Turn-off command sent to 1 light."):t("Sluk sendt til ","Turn-off command sent to ")+count+t(" lamper."," lights.");
      if(plan?.theme && Object.prototype.hasOwnProperty.call(themes,plan.theme)){
        goodnightTheme=plan.theme;goodnightUntil=nextThemeChange(new Date(),snapshot?.schedule);clock();
      }
      if(typeof plan?.note==="string"&&plan.note){
        const note=document.createElement("dialog"), done=document.createElement("button");
        note.className="sensor-dialog goodnight-message-dialog";note.setAttribute("aria-label",t("Godnatbesked","Goodnight message"));
        done.type="button";done.className="goodnight-message-done";done.textContent=t("Tilbage til panelet","Back to panel");
        done.onclick=()=>note.close();
        note.addEventListener("close",()=>{note.remove();if(goodnightMessage===note)goodnightMessage=null;clock();},{once:true});
        note.append(createGoodnightMessage(plan.note),done);document.body.append(note);goodnightMessage=note;note.showModal();
      }
      await reload?.();
      clock();
    }catch{message.textContent=t("Home Assistant bekræftede ikke handlingen. Kontrollér status, før du prøver igen.","Home Assistant did not confirm the action. Check the state before retrying.");}
    finally{clearTimeout(timeout);button.disabled=false;}
  };
  actions.append(cancel,confirm);if(list.childElementCount)box.append(list);box.append(actions);document.body.append(box);offDialog=box;
  if(typeof box.showModal==="function")box.showModal();else box.setAttribute("open","");
  cancel.focus();
}
lightsOff.onclick=()=>confirmPanelAction();
nightAction.onclick=()=>confirmPanelAction(true);
function clearScreen(message) {
  render.clear();
  last = null;
  snapshot = null;
  goodnightTheme=undefined;goodnightUntil=0;
  if(goodnightMessage){goodnightMessage.remove();goodnightMessage=null;}
  syncNight(new Date());
  if(offDialog){if(typeof offDialog.close==="function") offDialog.close();else {offDialog.remove();offDialog=null;}}
  updateOffButton();
  get("title").textContent = "Nest Panel";
  get("tabs").replaceChildren();
  get("cards").replaceChildren();
  get("status").textContent = message;
}
function reloadChangedLanguage(language) {
  if (!["da","en"].includes(language)) return false;
  const marker = "nest-panel:screen-language-reload";
  try {
    if (language === document.documentElement.lang) {
      sessionStorage.removeItem(marker);
      return false;
    }
    if (sessionStorage.getItem(marker) === language) return false;
    sessionStorage.setItem(marker, language);
    location.reload();
    return true;
  } catch {
    // When storage is unavailable, skip automatic reload to avoid a loop.
    return false;
  }
}
if (local || (slug && /^[a-z0-9][a-z0-9-]{0,31}$/.test(slug))) {
  let timer, loading = false;
  const refresh = async () => {
    if (loading || waiting) return;
    const started = changes;
    loading = true;
    clearTimeout(timer);
    let repeat = true;
    const abort = new AbortController();
    fullAbort = abort;
    const timeout = setTimeout(() => abort.abort(), 8000);
    try {
      const response = await fetch(local ? "api/screen" : "api/display?panel=" + encodeURIComponent(slug),
        {cache:"no-store", headers, signal:abort.signal, redirect:"error"});
      if (started !== changes) return;
      if (local && [403,404].includes(response.status)) {
        clearScreen(t("Skærmlinket er lukket eller udløbet.","The screen link was closed or expired.")); repeat = false; return;
      }
      if (!response.ok) throw new Error();
      const payload = await response.json();
      if (started !== changes) return;
      if (reloadChangedLanguage(payload?.lang)) { repeat = false; return; }
      if (!render(payload)) throw new Error();
      snapshot = payload;
      clock();
      updateOffButton();
      last = true;
      if (local) requestAnimationFrame(() => requestAnimationFrame(() =>
        fetch("api/screen/rendered", {method:"POST", headers, cache:"no-store", redirect:"error", keepalive:true}).catch(() => {})));
    } catch {
      if (started !== changes) return;
      const message = t("Forbindelsen er afbrudt.","The connection was lost.");
      if (local) clearScreen(message);
      else get("status").textContent = last ? message + t(" Viser seneste data."," Showing the last known data.") : t("Panelet kunne ikke hentes.","Could not load the panel.");
    } finally {clearTimeout(timeout); fullAbort = undefined; loading = false; if (repeat) timer = setTimeout(refresh, local ? 5000 : 15000);}
  };
  reload = refresh;
  refresh();
} else get("status").textContent = new URLSearchParams(location.search).has("probe") ? t("Skærmporten svarer. Du kan nu åbne et gemt panel.","The screen port is responding. You can now open a saved panel.") : t("Åbn et gemt panel fra panelbyggeren.","Open a saved panel from the panel builder.");
