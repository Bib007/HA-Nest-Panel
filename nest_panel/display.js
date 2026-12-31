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
  status.textContent="Sender niveau…";
  const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),6000);
  try{
    const response=await fetch("api/screen/level",{method:"POST",cache:"no-store",redirect:"error",signal:abort.signal,
      headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({slot,level})});
    if(response.status===403){status.textContent="Dette skærmlink må ikke indstille niveauet.";return;}
    if(response.status===429){status.textContent="Niveauet blev ikke sendt igen.";return;}
    if(!response.ok)throw new Error();
    status.textContent="Niveau sendt til Home Assistant.";
  }catch{status.textContent="Home Assistant bekræftede ikke kommandoen.";}
  finally{clearTimeout(timeout);if(--waiting===0)setTimeout(()=>reload?.(),150);}
}
async function sendAction(slot, action, group=false) {
  if (!local) return;
  const status = get("action-status");
  waiting++; changes++;
  fullAbort?.abort();
  status.textContent = "Sender…";
  const abort = new AbortController();
  const timeout = setTimeout(()=>abort.abort(),6000);
  try {
    const response = await fetch("api/screen/action",{method:"POST",cache:"no-store",redirect:"error",signal:abort.signal,
      headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({slot,action})});
    if (response.status === 403) {status.textContent = "Dette skærmlink må ikke styre feltet.";return;}
    if (response.status === 429) {status.textContent = "Trykket blev ikke sendt igen.";return;}
    if (!response.ok) throw new Error();
    status.textContent = "Kommando sendt til Home Assistant.";
    if (action !== "press") {
      const expected = action === "turn_on" ? "on" : "off";
      for (const delay of [0, 140, 280, 530, 900]) {
        if (delay) await new Promise(resolve=>setTimeout(resolve,delay));
        const result = await fetch("api/screen/state?slot="+slot,
          {cache:"no-store",headers,redirect:"error",signal:abort.signal});
        if (result.status === 403) {status.textContent = "Dette skærmlink må ikke styre feltet.";return;}
        if (!result.ok) continue;
        const {value} = await result.json();
        if (value !== expected) continue;
        if (snapshot && !group) {
          snapshot = {...snapshot,tiles:snapshot.tiles.map(t=>t.slot===slot?{...t,value}:t)};
          render(snapshot);
        }
        status.textContent = group ? (expected==="on"?"Alle valgte lys er tændt.":"Alle valgte lys er slukket.") :
          expected === "on" ? "Tændt." : "Slukket.";
        return;
      }
      status.textContent = "Kommando sendt. Venter på bekræftet status fra Home Assistant.";
    }
  } catch { status.textContent = "Home Assistant bekræftede ikke tilstanden. Tjek enheden, før du prøver igen."; }
  finally {
    clearTimeout(timeout);
    if (--waiting === 0) setTimeout(()=>reload?.(),150);
  }
}
let offDialog;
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
  title.id="confirm-lights-off-title";title.textContent=night?"Start Godnat?":"Sluk de valgte lamper?";
  if(!night)for(const name of names){const row=document.createElement("li");row.textContent=name;list.append(row);}
  if(contactList){
    const summary=document.createElement("p");
    const open=contactList.filter(entry=>entry.state==="open"), missing=contactList.length-open.length;
    summary.textContent=open.length?"Tjek disse åbne vinduer og døre:":missing?"Ingen bekræftede åbne vinduer eller døre.":"Alle valgte vinduer og døre er lukkede.";
    box.append(title,summary);
    if(missing){
      const warning=document.createElement("small");
      warning.textContent=missing===1?"1 kontakt svarer ikke.":missing+" kontakter svarer ikke.";
      box.append(warning);
    }
    for(const entry of open){
      const row=document.createElement("li"), icon=document.createElement("span");
      icon.className="night-contact-icon";icon.dataset.state=entry.state;icon.setAttribute("aria-hidden","true");
      icon.textContent="↗";
      row.append(icon,entry.name+": Åben");list.append(row);
    }
  }else box.append(title);
  const actions=document.createElement("div"),cancel=document.createElement("button"),confirm=document.createElement("button");
  actions.className="bar";cancel.textContent="Annullér";confirm.textContent=night?"Bekræft: Godnat":"Bekræft: Sluk valgte lys";
  const cleanup=()=>{box.remove();offDialog=null;if(button?.isConnected&&!button.hidden)button.focus();};
  const close=()=>typeof box.close==="function"?box.close():cleanup();
  box.addEventListener("close",cleanup,{once:true});cancel.onclick=close;
  confirm.onclick=async()=>{
    if(confirm.disabled)return;
    confirm.disabled=true;cancel.disabled=true;close();button.disabled=true;
    const message=get("action-status");
    message.textContent=night?"Sender Godnat…":"Sender sluk til de valgte lamper…";
    const abort=new AbortController(),timeout=setTimeout(()=>abort.abort(),6000);
    try{
      const response=await fetch(night?"api/screen/night":"api/screen/lights-off",{method:"POST",cache:"no-store",redirect:"error",signal:abort.signal,
        headers:{...headers,"Content-Type":"application/json"},body:JSON.stringify({confirm:true})});
      if(!response.ok)throw new Error();
      const {count}=await response.json();
      message.textContent=mode==="automation"?"Godnat er sendt til Home Assistant.":
        mode==="notice"?"Godnat er startet.":count===1?"Sluk sendt til 1 lampe.":"Sluk sendt til "+count+" lamper.";
      if(plan?.theme && Object.prototype.hasOwnProperty.call(themes,plan.theme)){
        goodnightTheme=plan.theme;goodnightUntil=nextThemeChange(new Date(),snapshot?.schedule);clock();
      }
      if(typeof plan?.note==="string"&&plan.note){
        const note=document.createElement("dialog"), heading=document.createElement("h2"), greeting=document.createElement("p"), done=document.createElement("button");
        note.className="sensor-dialog";note.setAttribute("aria-label","Godnatbesked");
        heading.textContent="Godnat";greeting.textContent=plan.note;done.textContent="OK";
        done.onclick=()=>note.close();note.addEventListener("close",()=>note.remove(),{once:true});
        note.append(heading,greeting,done);document.body.append(note);note.showModal();
      }
      await reload?.();
      clock();
    }catch{message.textContent="Home Assistant bekræftede ikke handlingen. Kontrollér status, før du prøver igen.";}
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
  syncNight(new Date());
  if(offDialog){if(typeof offDialog.close==="function") offDialog.close();else {offDialog.remove();offDialog=null;}}
  updateOffButton();
  get("title").textContent = "Nest Panel";
  get("tabs").replaceChildren();
  get("cards").replaceChildren();
  get("status").textContent = message;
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
        clearScreen("Skærmlinket er lukket eller udløbet."); repeat = false; return;
      }
      if (!response.ok) throw new Error();
      const payload = await response.json();
      if (started !== changes) return;
      if (!render(payload)) throw new Error();
      snapshot = payload;
      clock();
      updateOffButton();
      last = true;
      if (local) requestAnimationFrame(() => requestAnimationFrame(() =>
        fetch("api/screen/rendered", {method:"POST", headers, cache:"no-store", redirect:"error", keepalive:true}).catch(() => {})));
    } catch {
      if (started !== changes) return;
      const message = "Forbindelsen er afbrudt.";
      if (local) clearScreen(message);
      else get("status").textContent = last ? message + " Viser seneste data." : "Panelet kunne ikke hentes.";
    } finally {clearTimeout(timeout); fullAbort = undefined; loading = false; if (repeat) timer = setTimeout(refresh, local ? 5000 : 15000);}
  };
  reload = refresh;
  refresh();
} else get("status").textContent = new URLSearchParams(location.search).has("probe") ? "Skærmporten svarer. Du kan nu åbne et gemt panel." : "Åbn et gemt panel fra panelbyggeren.";
