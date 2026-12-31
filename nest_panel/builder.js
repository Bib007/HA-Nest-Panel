import {createPanelRenderer, sections, themes, themeAt, updatePanelClock} from "./render-panel.js";
const get = id=>document.getElementById(id);
let profiles = [], catalog = [], token, revision, active, saved = new Set(), busy = false, dirty = false;
let timer, previewRequest = 0;
const editorSections = new Map();
const expandedCards = new WeakSet();
let mountedCards = new Map();
function addEditorTile(profile,tile){
  profile.tiles.push(tile);
  expandedCards.add(tile);
  editSection(profile,tile.section);
}
function cardEditorName(tile){
  return tile.label || (tile.kind==="lights"?"Lysoversigt":tile.kind==="openings"?"Vindues- og døroversigt":
    tile.kind==="light_group"?"Lysgruppe":tile.kind==="panel_action"?(tile.action==="night"?"Godnat":"Sluk alt"):nameFor(tile.entity_id));
}
const current = ()=>profiles.find(p=>p.id===active);
const sectionsOf = p=>p?.sections || sections;
const chosenSection = p=>sectionsOf(p).includes(get("catalog-section").value)?get("catalog-section").value:sectionsOf(p)[0];
const editorSection = p=>{
  const list=sectionsOf(p), chosen=editorSections.get(p?.id);
  return list.includes(chosen)?chosen:list.find(s=>p?.tiles.some(t=>t.section===s))||list[0];
};
function editSection(p,section){
  if(p&&sectionsOf(p).includes(section))editorSections.set(p.id,section);
}
const message = text=>{get("status").textContent=text;};
const nameFor = id=>catalog.find(row=>row.entity_id===id)?.name || id;
const searchLabel = row=>row.name+" "+row.entity_id+(row.light_group?" lysgruppe home assistant":"");
const optionLabel = row=>row.name+(row.light_group?" · HA-lysgruppe":"");
const words = text=>text.toLocaleLowerCase("da").normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[_./-]+/g," ");
let previewProfile, previewOrder=[];
const preview = createPanelRenderer({frame:get("preview-frame"),title:get("preview-title"),tabs:get("preview-tabs"),
  cards:get("preview-cards"),status:get("preview-status"),move: (from,to,after)=>{
    if(!busy && previewProfile===current() && previewOrder[from]===previewProfile.tiles[from] && previewOrder[to]===previewProfile.tiles[to])
      moveCard(previewProfile,from,to,after);
  }});
const previewViewport=get("preview-viewport");
function fitPreview(){
  const scale=Math.min(1,previewViewport.clientWidth/1024);
  if(!scale)return;
  previewViewport.style.setProperty("--preview-scale",scale);
  previewViewport.style.height=600*scale+"px";
}
new ResizeObserver(fitPreview).observe(previewViewport);
fitPreview();
const clock = ()=>{
  const now=new Date(), config=current()?.clock;
  updatePanelClock(get("preview-clock"),now,config?.style||"digital",config?.size);
  updatePanelClock(get("night-clock-sample"),now,config?.night_style||config?.night?.style||config?.style||"digital",config?.size);
};
clock(); setInterval(clock,1000);
async function api(path, body) {
  const response = await fetch(path,body ? {method:"POST",cache:"no-store",
    headers:{"Content-Type":"application/json","X-Panel-CSRF":token},body:JSON.stringify(body)} : {cache:"no-store"});
  if (!response.ok) throw new Error();
  return response.json();
}
let offSaved = {}, offReady = false, offBusy = false;
const offDrafts = new Map(), offFeedback = new Map(), offFind = get("off-find");
function renderLightsOff() {
  const panel = active, enabled = saved.has(panel) && offReady, draft = offDrafts.get(panel) || offSaved[panel] || [];
  const locked = !enabled || busy || offBusy;
  get("off-help").textContent = !offReady ? "Lampevalget er ikke indlæst." :
    !enabled ? "Gem panelet først for at vælge lamper." : "";
  get("off-status").textContent = offFeedback.get(panel) || "";
  offFind.disabled = locked;
  get("off-count").textContent = enabled ? draft.length+" valgt" : "";
  get("save-lights-off").disabled = locked || JSON.stringify(draft) === JSON.stringify(offSaved[panel] || []);
  function update(ids) {
    offDrafts.set(panel,ids);
    offFeedback.delete(panel);
    renderLightsOff();
  }
  get("off-picked").replaceChildren(...(enabled ? draft : []).map(id=>{
    const button=document.createElement("button");
    button.type="button"; button.textContent=nameFor(id)+" ×";
    button.disabled=locked; button.onclick=()=>update(draft.filter(e=>e!==id));
    return button;
  }));
  const terms=words(offFind.value.trim()).split(/\s+/).filter(Boolean);
  get("off-options").replaceChildren(...(enabled ? catalog : []).filter(row=>
    row.entity_id.startsWith("light.") && terms.every(term=>words(searchLabel(row)).includes(term))).slice(0,30).map(row=>{
    const label=document.createElement("label"), input=document.createElement("input");
    input.type="checkbox"; input.value=row.entity_id; input.checked=draft.includes(row.entity_id);
    input.disabled=locked || !input.checked && draft.length>=48;
    input.onchange=()=>{
      update(input.checked ? [...draft,row.entity_id] : draft.filter(e=>e!==row.entity_id));
      [...get("off-options").querySelectorAll("input")].find(el=>el.value===row.entity_id)?.focus();
    };
    label.append(optionLabel(row),input); return label;
  }));
}
offFind.oninput=renderLightsOff;
get("save-lights-off").onclick=async()=>{
  const panel=active, lights=offDrafts.get(panel);
  if (!offReady || !saved.has(panel) || !lights || busy || offBusy) return;
  offBusy=true; renderLightsOff();
  try {
    const result=await api("api/lan/lights-off",{panel,lights});
    offSaved[panel]=result.lights;
    offDrafts.delete(panel);
    offFeedback.set(panel,"Gemt. Start Cast igen for at bruge det nye valg.");
  } catch {offFeedback.set(panel,"Kunne ikke gemme valget.");}
  finally {offBusy=false;renderLightsOff();nightUI();}
};

function renderPreview() {
  const p = current(), request = ++previewRequest;
  clearTimeout(timer);
  if (!p) {preview({version:1,name:"Nyt panel",theme:"warm",tiles:[]}); return;}
  const time = get("theme-preview-time").value;
  const minute = time ? Number(time.slice(0,2))*60+Number(time.slice(3,5)) : undefined;
  get("preview-frame").dataset.theme = p.schedule?.every(row=>row.at) ? themeAt(p,minute) : p.theme;
  get("preview-title").textContent = p.name || "Nyt panel";
  timer = setTimeout(async () => {
    try {
      const previewPanel={...p,name:p.name.trim() || "Nyt panel"};
      if (previewPanel.schedule) {
        const times=new Set();
        previewPanel.schedule=previewPanel.schedule.filter(row=>row.at && !times.has(row.at) && times.add(row.at));
      }
      const result = await api("api/preview",{panel:previewPanel});
      if (request === previewRequest) {
        previewProfile=p;previewOrder=p.tiles.slice();preview(result,minute);
      }
    } catch { if (request===previewRequest) get("preview-status").textContent="Preview kunne ikke opdateres."; }
  },180);
}
function catalogView() {
  const target=chosenSection(current());
  const term = words(get("find").value.trim()), parts = term.split(/\s+/).filter(Boolean);
  const hits = catalog.filter(row=>(!get("ha-groups-only").checked||row.light_group)&&parts.every(word=>words(searchLabel(row)).includes(word)));
  if (term) hits.sort((a,b)=>Number(words(b.name).startsWith(term))-Number(words(a.name).startsWith(term)));
  const p = current();
  get("search-summary").textContent = !p ? "Opret eller vælg et panel først." :
    !hits.length ? "Ingen felter matcher søgningen." : hits.length>12 ? "Viser 12 af "+hits.length+". Søg for at indsnævre." : hits.length+" felter";
  get("entities").replaceChildren(...(p ? hits.slice(0,12) : []).map(row=>{
    const li = document.createElement("li"), text = document.createElement("span"), id = document.createElement("small");
    const add = document.createElement("button");
    text.textContent = optionLabel(row); id.textContent = row.entity_id; text.append(id);
    add.textContent = "+ Tilføj";
    add.setAttribute("aria-label","Tilføj "+row.name);
    const exists = p.tiles.some(t=>t.entity_id===row.entity_id && t.section===target);
    add.disabled = exists || busy || p.tiles.length>=24;
    if (exists) add.textContent = "Tilføjet";
    add.onclick = ()=>{
      addEditorTile(p,{entity_id:row.entity_id,section:target,label:""});
      changed(true); message(row.name+" er tilføjet under "+target+".");
    };
    li.append(text,add); return li;
  }));
}
function changed(rebuild=false) {
  dirty = true;
  if (rebuild) render(); else {get("save").disabled = busy || !token; renderPreview();}
}
let moving;
function selectSize(tile,name) {
  const size=document.createElement("select"), field=document.createElement("label");
  size.setAttribute("aria-label","Størrelse for "+name);
  size.replaceChildren(...[["normal","Normal"],["wide","Bred (2 felter)"],["full","Hel række"]].map(([value,label])=>new Option(label,value)));
  size.value=tile.size||"normal";size.disabled=busy;
  size.onchange=()=>{if(size.value==="normal")delete tile.size;else tile.size=size.value;changed();};
  field.append("Størrelse",size);return field;
}
function appearanceEditor(tile,label) {
  const box=document.createElement("details"), summary=document.createElement("summary");
  box.className="appearance-editor";summary.textContent="Størrelse og tekst";box.append(summary);
  const fields=[["width","Kortbredde",120,1024],["height","Mindste korthøjde",52,600],
                ["text","Tekststørrelse",12,40],["button","Knapstørrelse",44,100]];
  if(tile.kind==="graph")fields.push(["graph","Grafhøjde",48,240]);
  for(const [key,text,min,max] of fields){
    const wrapper=document.createElement("label"), input=document.createElement("input");
    input.type="number";input.min=min;input.max=max;input.step=1;input.placeholder="Auto";
    input.value=tile.appearance?.[key]??"";input.disabled=busy;
    input.setAttribute("aria-label",text+" i px for "+label);
    input.onchange=()=>{
      const n=input.valueAsNumber, next={...tile.appearance};
      if(input.value==="")delete next[key];
      else if(Number.isInteger(n)&&n>=min&&n<=max)next[key]=n;
      else{input.value=tile.appearance?.[key]??"";message("Brug "+min+"–"+max+" px for "+text.toLocaleLowerCase("da")+".");return;}
      if(Object.keys(next).length)tile.appearance=next;else delete tile.appearance;
      changed();
    };
    wrapper.append(text+" (px)",input);box.append(wrapper);
  }
  return box;
}
function moveCard(profile,from,to,after=false) {
  const list=profile.tiles;
  if (from===to || list[from]?.section !== list[to]?.section || !list[from] || !list[to]) return;
  const target=list[to], tile=list.splice(from,1)[0];
  list.splice(list.indexOf(target)+(after?1:0),0,tile);
  changed(true);
}
function reorder(row,profile,index,name) {
  const handle=document.createElement("span");
  handle.className="drag-handle";handle.textContent="⠿";handle.draggable=!busy;
  handle.title="Træk for at flytte "+name;handle.setAttribute("aria-label",handle.title);
  row.dataset.tileIndex=String(index);
  const peer=(dir)=>{
    for(let i=index+dir;i>=0 && i<profile.tiles.length;i+=dir) {
      if(profile.tiles[i].section===profile.tiles[index].section)return i;
    }
    return -1;
  };
  const button=(dir,text,description)=>{
    const b=document.createElement("button"),to=peer(dir);
    b.textContent=text;b.setAttribute("aria-label",description+" "+name);b.disabled=busy||to<0;
    b.onclick=()=>moveCard(profile,index,to,dir>0);
    return b;
  };
  function reset(){
    moving=undefined;
    document.querySelectorAll(".drop-before,.drop-after").forEach(el=>el.classList.remove("drop-before","drop-after"));
  }
  function mark(ev) {
    document.querySelectorAll(".drop-before,.drop-after").forEach(el=>el.classList.remove("drop-before","drop-after"));
    const target=ev.currentTarget, bounds=target.getBoundingClientRect();
    target.classList.add(ev.clientY>=bounds.top+bounds.height/2?"drop-after":"drop-before");
  }
  handle.ondragstart=ev=>{
    if(busy){ev.preventDefault();return;}
    moving={profile,index};
    ev.dataTransfer.setData("text/plain",String(index));ev.dataTransfer.effectAllowed="move";
  };
  handle.ondragend=reset;
  row.ondragover=ev=>{
    if(!moving || moving.profile!==profile || moving.index===index || profile.tiles[moving.index]?.section!==profile.tiles[index].section)return;
    ev.preventDefault();ev.dataTransfer.dropEffect="move";mark(ev);
  };
  row.ondrop=ev=>{
    if(!moving || moving.profile!==profile)return;
    ev.preventDefault();
    const from=moving.index,after=ev.currentTarget.classList.contains("drop-after");reset();
    moveCard(profile,from,index,after);
  };
  return [handle,button(-1,"↑","Flyt op"),button(1,"↓","Flyt ned")];
}
function lightsEditor(tile,index,profile) {
  const isGroup=tile.kind==="light_group", openings=tile.kind==="openings";
  const type=openings?"vindues- og døroversigt":isGroup?"lysgruppe":"lysoversigt";
  const block=document.createElement("section"), name=document.createElement("input"), section=document.createElement("select");
  block.className="lights-editor";
  function field(text,input){const label=document.createElement("label");label.append(text,input);return label;}
  name.value=tile.label;name.maxLength=48;name.placeholder=openings?"F.eks. Vinduer og døre":isGroup?"F.eks. Køkkenlys":"Lys der mangler at blive slukket";
  name.setAttribute("aria-label","Navn på "+type);
  name.oninput=()=>{tile.label=name.value;changed();};
  section.replaceChildren(...sectionsOf(current()).map(s=>new Option(s,s)));section.value=tile.section;
  section.setAttribute("aria-label","Fane for "+type);
  section.onchange=()=>{tile.section=section.value;editSection(profile,tile.section);changed(true);};
  const limit=document.createElement("input"), hint=document.createElement("small");
  limit.type="number";limit.min="0";limit.max="48";limit.step="1";
  limit.value=String(tile.name_limit ?? 48);limit.disabled=busy;
  limit.onchange=()=>{
    const n=limit.valueAsNumber;
    if(!Number.isInteger(n) || n<0 || n>48){limit.value=String(tile.name_limit ?? 48);return;}
    if(n===48)delete tile.name_limit;else tile.name_limit=n;
    changed();
  };
  hint.textContent="Er flere lys tændt, vises kun antallet. Brug 0 for altid at skjule navnene.";
  name.disabled=section.disabled=busy;
  const filter=document.createElement("input"), count=document.createElement("p"), list=document.createElement("div");
  const selections=document.createElement("div"), allSensors=document.createElement("input");
  allSensors.type="checkbox";allSensors.disabled=busy;
  filter.type="search";filter.placeholder="F.eks. stue";filter.disabled=busy;
  list.className="lights-options";selections.className="light-picks";
  const update=()=>{
    count.textContent=tile.entity_ids.length+" valgt";
    selections.replaceChildren(...tile.entity_ids.map(entity=>{
      const b=document.createElement("button");b.type="button";b.textContent=nameFor(entity)+" ×";
      b.setAttribute("aria-label","Fjern "+nameFor(entity)+" fra "+type);
      b.disabled=busy;
      b.onclick=()=>{tile.entity_ids=tile.entity_ids.filter(e=>e!==entity);changed();update();filter.focus();};
      return b;
    }));
    const parts=words(filter.value).split(/\s+/).filter(Boolean);
    const all=catalog.filter(e=>(openings?e.entity_id.startsWith("binary_sensor.") &&
      (allSensors.checked || ["door","window","opening","garage_door"].includes(e.device_class) || tile.entity_ids.includes(e.entity_id)):
      e.entity_id.startsWith("light.") || isGroup && e.entity_id.startsWith("switch.")) &&
      parts.every(w=>words(searchLabel(e)).includes(w)));
    list.replaceChildren(...all.slice(0,24).map(entity=>{
      const check=document.createElement("input");check.type="checkbox";
      check.checked=tile.entity_ids.includes(entity.entity_id);check.disabled=busy || !check.checked && tile.entity_ids.length>=48;
      check.onchange=()=>{
        if (check.checked) tile.entity_ids.push(entity.entity_id);
        else tile.entity_ids=tile.entity_ids.filter(e=>e!==entity.entity_id);
        changed();update();
        [...list.querySelectorAll("input")].find(input=>input.value===entity.entity_id)?.focus();
      };
      check.value=entity.entity_id;
      return field(optionLabel(entity),check);
    }));
    if (!all.length || all.length>24) {
      const note=document.createElement("small");
      note.textContent=all.length?"Viser 24 af "+all.length+". Søg for at indsnævre.":isGroup?"Ingen lys eller kontakter matcher søgningen.":openings?"Ingen døre eller vinduer matcher søgningen.":"Ingen lys matcher søgningen.";
      list.append(note);
    }
  };
  const notice=document.createElement("input");
  notice.type="checkbox";notice.checked=tile.tab_alert===true;notice.disabled=busy;
  notice.onchange=()=>{if(notice.checked)tile.tab_alert=true;else delete tile.tab_alert;changed();};
  filter.oninput=allSensors.onchange=update;update();
  const heading=document.createElement("strong");heading.textContent=openings?"Vinduer og døre":isGroup?"Lysgruppe":"Lysoversigt";
  const remove=document.createElement("button");remove.textContent="Fjern "+type;remove.disabled=busy;
  remove.onclick=()=>{profile.tiles.splice(index,1);changed(true);};
  block.append(heading,field("Visningsnavn",name),field("Fane",section),selectSize(tile,type),appearanceEditor(tile,type),...(openings?[field("Vis alle binære sensorer",allSensors),field("Vis en advarsel i topmenuen, hvis noget er åbent eller ikke svarer",notice)]:isGroup?[]:[field("Vis navne ved højst så mange tændte lys",limit),hint,field("Vis en advarsel i topmenuen, hvis lys er tændt eller ikke svarer",notice)]),field(openings?"Søg i vinduer og døre":isGroup?"Søg i lys og kontakter":"Søg i lamper",filter),count,selections,list,...reorder(block,profile,index,type),remove);
  return block;
}
function scheduleView(p) {
  const rows=p?.schedule||[];
  get("add-schedule").disabled=!p||busy||rows.length>=4;
  get("theme-preview-time").disabled=!p||busy;
  get("schedule-rows").replaceChildren(...rows.map((entry,i)=>{
    const row=document.createElement("div"), time=document.createElement("input"), theme=document.createElement("select"), remove=document.createElement("button");
    row.className="schedule-row";
    time.type="time";time.value=entry.at;time.disabled=busy;
    time.setAttribute("aria-label","Starttid "+(i+1));time.oninput=()=>{entry.at=time.value;changed();};
    theme.replaceChildren(...Object.entries(themes).map(([v,n])=>new Option(n,v)));
    theme.value=entry.theme;theme.disabled=busy;theme.setAttribute("aria-label","Design fra tidspunkt "+(i+1));
    theme.onchange=()=>{entry.theme=theme.value;changed();};
    remove.type="button";remove.textContent="Fjern tidspunkt";remove.disabled=busy;
    remove.onclick=()=>{rows.splice(i,1);if(!rows.length)delete p.schedule;changed(true);};
    row.append(time,theme,remove);return row;
  }));
}
function sectionEditor(p) {
  const list=sectionsOf(p), target=chosenSection(p), picker=get("catalog-section");
  picker.replaceChildren(...list.map(s=>new Option(s,s)));picker.value=target;
  picker.disabled=!p||busy;
  get("add-section").disabled=!p||busy||list.length>=10;
  get("section-rows").replaceChildren(...(p?list:[]).map((section,index)=>{
    const row=document.createElement("div"), name=document.createElement("input");
    row.className="bar section-editor";
    name.value=section;name.maxLength=24;name.disabled=busy;
    name.setAttribute("aria-label","Navn på fane "+(index+1));
    name.onchange=()=>{
      const next=name.value.trim();
      if(!next||list.some((s,i)=>i!==index&&s.toLocaleLowerCase("da")===next.toLocaleLowerCase("da"))){
        name.value=section;message("Giv fanen et unikt navn.");return;
      }
      const wasEditing=editorSection(p)===section;
      p.sections=list.map((s,i)=>i===index?next:s);
      if(wasEditing)editSection(p,next);
      for(const tile of p.tiles)if(tile.section===section)tile.section=next;
      if(picker.value===section){picker.append(new Option(next,next));picker.value=next;}
      changed(true);
    };
    const action=(label,fn,disabled)=>{
      const button=document.createElement("button");button.type="button";button.textContent=label;
      button.setAttribute("aria-label",label+" "+section);button.disabled=busy||disabled;button.onclick=fn;
      return button;
    };
    function move(step){const a=[...list];[a[index],a[index+step]]=[a[index+step],a[index]];p.sections=a;changed(true);}
    row.append(name,action("Op",()=>move(-1),index===0),action("Ned",()=>move(1),index===list.length-1),
      action("Fjern fane",()=>{p.sections=list.filter(s=>s!==section);changed(true);},
        list.length===1||p.tiles.some(t=>t.section===section)));
    return row;
  }));
}
get("catalog-section").onchange=catalogView;
get("add-section").onclick=()=>{
  const p=current(), existing=sectionsOf(p);
  if(!p||busy||existing.length>=10)return;
  let n=1;while(existing.some(s=>s.toLocaleLowerCase("da")==="fane "+n))n++;
  p.sections=[...existing,"Fane "+n];changed(true);
  get("section-rows").lastElementChild?.querySelector("input").select();
};
function renderClockFields(p) {
  const config=p?.clock, night=config?.night;
  get("clock-style").value=config?.style||"digital";get("clock-night").checked=!!night;
  get("clock-size").value=config?.size||"normal";
  get("clock-size-field").hidden=config?.style!=="analog";
  get("clock-night-settings").hidden=!night;
  get("clock-night-style").value=config?.night_style||night?.style||"";
  get("clock-night-start").value=night?.start||"22:00";
  get("clock-night-end").value=night?.end||"07:00";
  get("clock-night-timeout").value=night?.timeout||15;
  for(const id of ["clock-style","clock-size","clock-night","clock-night-style","clock-night-start","clock-night-end","clock-night-timeout"])get(id).disabled=!p||busy;
  clock();
}
function saveClockFields(){
  const p=current();if(!p||busy)return;
  const style=get("clock-style").value;
  const size=get("clock-size").value;
  const nightStyle=get("clock-night-style").value;
  const clockConfig={style,...(style==="analog"&&size!=="normal"?{size}:{}),...(nightStyle?{night_style:nightStyle}:{})};
  if(get("clock-night").checked){
    const start=get("clock-night-start").value,end=get("clock-night-end").value,timeout=get("clock-night-timeout").valueAsNumber;
    if(!start||!end||start===end||!Number.isInteger(timeout)||timeout<5||timeout>120){
      message("Natvisning kræver to forskellige klokkeslæt og 5–120 sekunder.");
      renderClockFields(p);return;
    }
    p.clock={...clockConfig,night:{start,end,timeout}};
  }else if(style==="digital"&&!nightStyle)delete p.clock;
  else p.clock=clockConfig;
  renderClockFields(p);changed();
}
for(const id of ["clock-style","clock-size","clock-night","clock-night-style","clock-night-start","clock-night-end","clock-night-timeout"])get(id).onchange=saveClockFields;
function panelActionEditor(tile,index,profile){
  const block=document.createElement("section"), name=document.createElement("input"), section=document.createElement("select"), heading=document.createElement("strong");
  const label=tile.action==="night"?"Godnat":"Sluk alt";
  block.className="tile-row";heading.textContent=label;
  name.value=tile.label;name.maxLength=48;name.placeholder=label;
  name.setAttribute("aria-label","Visningsnavn for "+label);name.disabled=busy;
  name.oninput=()=>{tile.label=name.value;changed();};
  section.replaceChildren(...sectionsOf(profile).map(s=>new Option(s,s)));section.value=tile.section;
  section.setAttribute("aria-label","Fane for "+label);section.disabled=busy;
  section.onchange=()=>{tile.section=section.value;editSection(profile,tile.section);changed(true);};
  const remove=document.createElement("button");remove.textContent="Fjern "+label;remove.disabled=busy;
  remove.onclick=()=>{profile.tiles.splice(index,1);changed(true);};
  block.append(heading,name,section,selectSize(tile,label),appearanceEditor(tile,label),...reorder(block,profile,index,label),remove);
  return block;
}
let nightPlans={}, nightPanel, nightBusy=false, nightLights=[], nightSensors=[];
const nightMode=get("night-mode"), nightAutomation=get("night-automation"), nightStatus=get("night-status");
const nightNote=get("night-note"), nightTheme=get("night-theme");
nightTheme.replaceChildren(new Option("Behold temaet",""),...Object.entries(themes).map(([id,name])=>new Option(name,id)));
function nightOptions(id,selected,domain,update){
  const search=get(id+"-find"), terms=words(search.value.trim()).split(/\s+/).filter(Boolean);
  const items=catalog.filter(e=>e.entity_id.startsWith(domain)&&
    (domain!=="binary_sensor."||["door","window","opening","garage_door"].includes(e.device_class)||selected.includes(e.entity_id))&&
    terms.every(term=>words(searchLabel(e)).includes(term)));
  const visible=[...new Set([...selected,...items.slice(0,24).map(e=>e.entity_id)])];
  get(id+"-options").replaceChildren(...visible.map(entity=>{
    const row=document.createElement("label"), box=document.createElement("input");
    box.type="checkbox";box.checked=selected.includes(entity);box.disabled=nightBusy||!saved.has(active)||!box.checked&&selected.length>=48;
    box.onchange=()=>{update(box.checked?[...selected,entity]:selected.filter(e=>e!==entity));nightUI();};
    row.append(nameFor(entity),box);return row;
  }));
}
function nightUI(){
  if(nightPanel!==active){
    nightPanel=active;
    const plan=nightPlans[active];
    nightMode.value=plan?.mode||"off";nightNote.value=plan?.note||"";nightTheme.value=plan?.theme||"";
    nightLights=[...(plan?.light_ids||[])];nightSensors=[...(plan?.sensors||[])];
    nightAutomation.replaceChildren(new Option("Vælg automation",""));
    if(plan?.automation){nightAutomation.append(new Option(plan.name,plan.automation));nightAutomation.value=plan.automation;}
    get("night-light-find").value=get("night-sensor-find").value="";
    nightStatus.textContent="";
  }
  const enabled=saved.has(active)&&offReady&&!busy&&!nightBusy;
  nightMode.disabled=nightNote.disabled=nightTheme.disabled=nightAutomation.disabled=!enabled;
  get("find-automations").disabled=!enabled;
  get("night-picker").hidden=nightMode.value!=="automation";get("night-custom").hidden=nightMode.value!=="custom";
  get("night-extras").hidden=nightMode.value==="off";
  get("night-light-find").disabled=get("night-sensor-find").disabled=!enabled;
  get("save-night").disabled=!enabled || (nightMode.value==="automation"&&!nightAutomation.value) ||
    (nightMode.value==="lights"&&!offSaved[active]?.length)||(nightMode.value==="custom"&&!nightLights.length);
  nightOptions("night-light",nightLights,"light.",ids=>{nightLights=ids;});
  nightOptions("night-sensor",nightSensors,"binary_sensor.",ids=>{nightSensors=ids;});
}
nightMode.onchange=nightAutomation.onchange=get("night-light-find").oninput=get("night-sensor-find").oninput=nightUI;
get("find-automations").onclick=async()=>{
  const panel=active,previous=nightAutomation.value;
  nightBusy=true;nightUI();
  try{
    const options=(await api("api/lan/night-options")).automations;
    if(panel!==active)return;
    nightAutomation.replaceChildren(new Option("Vælg automation",""),...options.map(a=>new Option(a.name,a.id)));
    if(options.some(a=>a.id===previous))nightAutomation.value=previous;
  }catch{if(panel===active)nightStatus.textContent="Kunne ikke hente automationerne.";}
  finally{nightBusy=false;nightUI();}
};
get("save-night").onclick=async()=>{
  if(nightBusy||!saved.has(active))return;
  const panel=active, data={panel,mode:nightMode.value,automation:nightAutomation.value,
    note:nightNote.value,theme:nightTheme.value,sensors:nightSensors,light_ids:nightLights};
  nightBusy=true;nightUI();
  try{
    const result=await api("api/lan/night",data);
    nightPlans[panel]=result.plan;
    if(panel===active)nightStatus.textContent="Godnat er gemt. Start Cast igen.";
  }catch{if(panel===active)nightStatus.textContent="Kunne ikke gemme Godnat.";}
  finally{nightBusy=false;nightUI();}
};
function render() {
  const p = current();
  renderClockFields(p);
  get("profiles").replaceChildren(...profiles.map(row=>new Option(row.name||"Nyt panel",row.id)));
  get("profiles").value = active||"";
  get("name").value = p?.name||""; get("theme").value = p?.theme||"warm";
  get("columns").value = String(p?.layout?.columns ?? 0); get("gap").value = p?.layout?.gap || "normal";
  get("rows").value=String(p?.layout?.rows??0);
  get("compact-controls").checked=p?.layout?.compact_controls===true;
  get("compact-height").value=p?.layout?.button_height??28;
  showCompactHeight();
  for (const id of ["profiles","name","theme","find","ha-groups-only","remove","columns","rows","gap","compact-controls","compact-height"]) get(id).disabled = !p || busy;
  get("new").disabled = !token || profiles.length>=8 || busy;
  get("copy").disabled = !p || get("new").disabled;
  get("export-panel").disabled = !p || busy;
  get("import-panel").disabled = get("new").disabled;
  get("add-lights").disabled = get("add-light-group").disabled = get("add-openings").disabled = !p || p.tiles.length>=24 || busy;
  get("add-lights-off-card").disabled=!p||busy||p.tiles.length>=24||p.tiles.some(t=>t.action==="lights_off");
  get("add-night-card").disabled=!p||busy||p.tiles.length>=24||p.tiles.some(t=>t.action==="night");
  get("save").disabled = !token || busy || !dirty;
  get("open").hidden = !saved.has(active);
  get("open").href = "display.html?panel="+encodeURIComponent(active||"");
  renderEditor(p);
  scheduleView(p); sectionEditor(p); catalogView(); renderLightsOff(); nightUI(); renderPreview();
}
function renderEditor(p){
  for(const [tile,card] of mountedCards){
    if(card.open)expandedCards.add(tile);else expandedCards.delete(tile);
  }
  mountedCards=new Map();
  const currentSection=editorSection(p);
  get("editor-tabs").replaceChildren(...(p?sectionsOf(p):[]).map((section,index)=>{
    const button=document.createElement("button");
    button.type="button";button.textContent=section;
    button.setAttribute("aria-label","Kortindstillinger for "+section);
    button.setAttribute("aria-pressed",String(section===currentSection));
    button.onclick=()=>{
      editSection(p,section);renderEditor(p);
      get("editor-tabs").children[index]?.focus();
    };
    return button;
  }));
  const items=(p?.tiles||[]).map((tile,index)=>({tile,index})).filter(({tile})=>tile.section===currentSection);
  get("items").replaceChildren(...items.map(({tile,index},position)=>{
    const card=document.createElement("details"), summary=document.createElement("summary");
    card.className="card-settings";card.open=expandedCards.has(tile);
    const title=document.createElement("span"), number=document.createElement("span");
    number.className="card-settings-number";number.textContent=String(position+1);
    title.textContent=cardEditorName(tile);summary.append(number,title);
    const editor=renderTileEditor(tile,index,p);
    summary.ondragover=editor.ondragover;summary.ondrop=editor.ondrop;
    const handle=editor.querySelector(".drag-handle");
    if(handle){
      handle.onclick=event=>{event.preventDefault();event.stopPropagation();};
      summary.append(handle);
    }
    card.append(summary,editor);
    mountedCards.set(tile,card);
    card.addEventListener("input",()=>{title.textContent=cardEditorName(tile);});
    return card;
  }));
  if(p&&!items.length){
    const empty=document.createElement("p");empty.textContent="Ingen kort på fanen "+currentSection+".";
    get("items").append(empty);
  }
}
function renderTileEditor(tile,index,p){
    if (["lights","light_group","openings"].includes(tile.kind)) return lightsEditor(tile,index,p);
    if (tile.kind==="panel_action")return panelActionEditor(tile,index,p);
    const row = document.createElement("div"), heading = document.createElement("strong");
    row.className="tile-row"; heading.textContent=nameFor(tile.entity_id);
    const label=document.createElement("input"), section=document.createElement("select"), kind=document.createElement("select");
    label.placeholder="Valgfrit navn"; label.maxLength=48; label.value=tile.label;
    label.setAttribute("aria-label","Navn for "+heading.textContent);
    label.oninput=()=>{tile.label=label.value; changed();};
    section.setAttribute("aria-label","Fane for "+heading.textContent);
    section.replaceChildren(...sectionsOf(current()).map(s=>new Option(s,s))); section.value=tile.section;
    section.onchange=()=>{
      if(p.tiles.some(t=>t!==tile && t.entity_id===tile.entity_id && t.section===section.value)) {
        section.value=tile.section; message("Feltet findes allerede på den fane."); return;
      }
      tile.section=section.value;editSection(p,tile.section);changed(true);
    };
    kind.setAttribute("aria-label","Visning for "+heading.textContent);
    const options = [new Option("Værdi","value")];
    const domain = tile.entity_id.split(".")[0];
    const numeric = catalog.find(r=>r.entity_id===tile.entity_id)?.numeric;
    if (numeric || tile.kind==="graph") options.push(new Option("Mini-graf","graph"));
    if (["light","switch","fan","input_boolean"].includes(domain)) options.push(new Option("Tænd / sluk","toggle"));
    if (["button","input_button"].includes(domain)) options.push(new Option("Trykknap","press"));
    kind.replaceChildren(...options);
    kind.value=tile.kind||"value";
    kind.disabled = busy || options.length===1;
    kind.onchange=()=>{
      if(kind.value==="value")delete tile.kind;else tile.kind=kind.value;
      if(kind.value!=="toggle")delete tile.visual;
      if(kind.value!=="graph"&&tile.appearance){
        delete tile.appearance.graph;
        if(!Object.keys(tile.appearance).length)delete tile.appearance;
      }
      changed(true);
    };
    const icon=document.createElement("select");
    icon.setAttribute("aria-label","Ikon for "+heading.textContent);
    icon.replaceChildren(...[["","Automatisk"],["bulb","Pære"],["switch","Kontakt"],["fan","Ventilator"],["power","Tænd/sluk"]].map(([value,label])=>new Option(label,value)));
    icon.value=tile.visual||"";
    icon.disabled=busy;
    icon.onchange=()=>{if(icon.value)tile.visual=icon.value;else delete tile.visual;changed();};
    label.disabled=section.disabled=busy;
    const field = (text,input)=>{const l=document.createElement("label");l.append(text,input);return l;};
    const button=(text,description,fn,disabled=false)=>{
      const b=document.createElement("button");b.textContent=text;b.setAttribute("aria-label",description+" "+heading.textContent);b.disabled=busy||disabled;b.onclick=fn;return b;
    };
    row.append(heading,field("Visningsnavn",label),field("Fane",section),field("Korttype",kind),
      ...(tile.kind==="toggle"?[field("Ikon",icon)]:[]),
      selectSize(tile,heading.textContent),appearanceEditor(tile,heading.textContent),...reorder(row,p,index,heading.textContent),
      button("Fjern","Fjern",()=>{p.tiles.splice(index,1);changed(true);}));
    return row;
}
get("profiles").onchange=e=>{active=e.target.value; offFind.value=""; render();};
const newPanelId=()=>"panel-"+Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,"0")).join("");
function addPanel(panel){
  profiles.push(panel);active=panel.id;changed(true);get("name").focus();get("name").select();
}
get("new").onclick=()=>addPanel({id:newPanelId(),name:"Nyt panel",theme:"warm",tiles:[]});
get("copy").onclick=()=>{
  const p=current();
  if(!p||busy||profiles.length>=8)return;
  const copy=JSON.parse(JSON.stringify(p)), name="Kopi af "+(p.name.trim()||"Nyt panel");
  let suffix="";
  for(let n=2;profiles.some(row=>row.name===name.slice(0,40-suffix.length)+suffix);n++)suffix=" ("+n+")";
  copy.id=newPanelId();
  copy.name=name.slice(0,40-suffix.length)+suffix;
  addPanel(copy);
  message("Panelet er kopieret til kladden. Gem paneler for at tage kopien i brug.");
};
get("remove").onclick=()=>{profiles=profiles.filter(p=>p.id!==active);active=profiles[0]?.id;changed(true);message("Panelet er fjernet fra kladden. Gem for at anvende.");};
get("name").oninput=e=>{
  current().name=e.target.value;get("profiles").selectedOptions[0].textContent=e.target.value||"Nyt panel";changed();
};
get("theme").onchange=e=>{current().theme=e.target.value;changed();};
function showCompactHeight(){
  get("compact-height-field").hidden=!get("compact-controls").checked;
  get("compact-height-value").value=get("compact-height").value+" px";
}
function applyLayout(){
  const p=current(); if(!p)return;
  const columns=Number(get("columns").value),rows=Number(get("rows").value),gap=get("gap").value;
  const compact=get("compact-controls").checked;
  const height=get("compact-height").valueAsNumber;
  const customHeight=Number.isInteger(height)&&height>=22&&height<=44&&height!==28;
  if (!columns && !rows && gap==="normal" && !compact && !customHeight)delete p.layout;
  else p.layout={columns,gap,...(rows?{rows}:{}),...(compact?{compact_controls:true}:{}),...(customHeight?{button_height:height}:{})};
  showCompactHeight();
  changed();
}
get("theme-preview-time").oninput=renderPreview;
get("add-schedule").onclick=()=>{
  const p=current(); if(!p||busy)return;
  p.schedule ??= [];
  if(p.schedule.length>=4)return;
  const time=["07:00","21:00","12:00","18:00"].find(at=>!p.schedule.some(row=>row.at===at));
  p.schedule.push({at:time,theme:p.schedule.length?"dim":"day"});changed(true);
};
get("columns").onchange=get("rows").onchange=get("gap").onchange=get("compact-controls").onchange=applyLayout;
get("compact-height").oninput=applyLayout;
get("find").oninput=get("ha-groups-only").onchange=catalogView;
function addLightsTile(kind) {
  const p=current();
  if (!p || busy || p.tiles.length>=24) return;
  const section=chosenSection(p);
  addEditorTile(p,{kind,entity_ids:[],section,label:""});
  changed(true);
  [...get("items").querySelectorAll(".lights-editor input[type=search]")].at(-1)?.focus();
}
get("add-lights").onclick=()=>addLightsTile("lights");
get("add-light-group").onclick=()=>addLightsTile("light_group");
get("add-openings").onclick=()=>addLightsTile("openings");
function addActionCard(action){
  const p=current();
  if(!p||busy||p.tiles.length>=24||p.tiles.some(t=>t.action===action))return;
  const section=chosenSection(p);
  addEditorTile(p,{kind:"panel_action",action,label:"",section});changed(true);
}
get("add-lights-off-card").onclick=()=>addActionCard("lights_off");
get("add-night-card").onclick=()=>addActionCard("night");
const transfer=get("panel-transfer"), transferStatus=get("transfer-status");
get("export-panel").onclick=async()=>{
  const selected=current();
  if(!selected||busy)return;
  const {id,...panel}=selected;
  const data=JSON.stringify({format:"nest-panel",version:1,panel},null,2);
  transfer.value=data;
  transfer.focus();transfer.select();
  try{
    await navigator.clipboard.writeText(data);
    transferStatus.textContent="Opsætningen er kopieret.";
  }catch{transferStatus.textContent="Opsætningen er markeret. Brug Kopiér for at kopiere teksten.";}
};
get("import-panel").onclick=async()=>{
  if(!token||busy||profiles.length>=8)return;
  if(!transfer.value.trim()||transfer.value.length>131072){
    transferStatus.textContent="Indsæt en gyldig panelopsætning først.";return;
  }
  busy=true;render();
  try{
    const source=JSON.parse(transfer.value);
    if(new TextEncoder().encode(JSON.stringify(source)).length>65536)throw new Error("Too large");
    const result=await api("api/panels/import",source);
    if(result.missing.length){
      transferStatus.textContent="Kan ikke importere endnu. Disse entiteter mangler: "+result.missing.join(", ")+".";
      return;
    }
    const panel=result.panel;
    if(profiles.some(row=>row.name===panel.name)){
      const name="Import af "+panel.name;
      let suffix="";
      for(let n=2;profiles.some(row=>row.name===name.slice(0,40-suffix.length)+suffix);n++)suffix=" ("+n+")";
      panel.name=name.slice(0,40-suffix.length)+suffix;
    }
    addPanel(panel);
    transferStatus.textContent="Importeret til kladden. Tryk Gem paneler for at tage det i brug.";
  }catch{transferStatus.textContent="Opsætningen kunne ikke importeres. Kopiér hele teksten fra en udgave med eksport.";}
  finally{busy=false;render();}
};
get("save").onclick=async()=>{
  if(profiles.some(p=>!p.name.trim())) return message("Giv hvert panel et navn.");
  if(profiles.some(p=>p.schedule && (p.schedule.some(row=>!row.at)||new Set(p.schedule.map(row=>row.at)).size!==p.schedule.length))) return message("Brug et gyldigt og forskelligt klokkeslæt til hvert tema.");
  if(profiles.some(p=>p.tiles.some(t=>["lights","light_group","openings"].includes(t.kind) && !t.entity_ids.length))) return message("Vælg mindst én enhed til hver oversigt eller gruppe.");
  busy=true;render();
  try {
    const result=await api("api/panels",{panels:profiles,revision});
    revision=result.revision;saved=new Set(profiles.map(p=>p.id));dirty=false;message("Panelerne er gemt.");
  } catch {message("Kunne ikke gemme. Kontrollér navne og dubletter, og prøv igen.");}
  finally {busy=false;render();}
};
render();
try {
  const [settings, entities, lan]=await Promise.all([api("api/panels"),api("api/entities"),api("api/lan/status").catch(()=>null)]);
  offReady=!!lan; offSaved=lan?.offLights || {}; nightPlans=lan?.nightPlans || {};
  token=settings.csrf;revision=settings.revision;profiles=settings.panels;catalog=entities.entities;
  saved=new Set(profiles.map(p=>p.id));active=profiles[0]?.id;render();message(profiles.length?"":"Tryk Nyt panel for at komme i gang.");
} catch {message("Forbindelsen til Home Assistant kunne ikke oprettes.");}
