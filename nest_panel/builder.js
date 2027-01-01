import {createGoodnightMessage} from "./goodnight-message.js";
import {mountHeaderFields,paintPanelHeader} from "./panel-header.js";
import {t, locale} from "./i18n.js";
import {createPanelRenderer, sections, themes, themeAt, updatePanelClock, sectionText, canPlaceCard} from "./render-panel.js";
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
  requestedPreviewSection=tile.section;
}
function cardEditorName(tile){
  return tile.label || (tile.kind==="lights"?t("Lysoversigt","Light overview"):tile.kind==="openings"?t("Vindues- og døroversigt","Window and door overview"):
    tile.kind==="light_group"?t("Lysgruppe","Light group"):tile.kind==="panel_action"?(tile.action==="night"?t("Godnat","Goodnight"):t("Sluk alt","Turn off all")):nameFor(tile.entity_id));
}
const current = ()=>profiles.find(p=>p.id===active);
const sectionsOf = p=>p?.sections || sections;
const displaySection = (p, section)=>sectionText(section,!p?.sections);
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
const searchLabel = row=>row.name+" "+row.entity_id+(row.light_group?" lysgruppe home assistant light group":"");
const optionLabel = row=>row.name+(row.light_group?t(" · HA-lysgruppe"," · HA light group"):"");
const words = text=>text.toLocaleLowerCase(locale()).normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[_./-]+/g," ");
let previewProfile, previewOrder=[];
const preview = createPanelRenderer({frame:get("preview-frame"),title:get("preview-title"),tabs:get("preview-tabs"),
  cards:get("preview-cards"),status:get("preview-status"),move: (from,to,after)=>{
    if(!busy && previewProfile===current() && previewOrder[from]===previewProfile.tiles[from] && previewOrder[to]===previewProfile.tiles[to])
      moveCard(previewProfile,from,to,after);
  },place:(index,position)=>{
    const p=current(), tile=p?.tiles[index];
    if(!busy && p===previewProfile && tile && tile===previewOrder[index]) setCardPlacement(p,tile,position,true);
  },edit:{enabled:()=>true,open:openVisualCard}});
const visualCardDialog=get("visual-card-editor"), visualStage=get("visual-stage");
const toolsDrawer=get("builder-tools");
const toolButtons=[...document.querySelectorAll("[data-inspector]")];
let visualTile, previousTool, requestedPreviewSection;
get("visual-card-close").textContent=t("Færdig","Done");

function setDrawer(section, trigger) {
  const close=!section || (!toolsDrawer.hidden && previousTool===trigger);
  const old=previousTool;
  toolsDrawer.hidden=close;
  previousTool=close?null:trigger;
  for(const button of toolButtons)button.setAttribute("aria-pressed",String(button===previousTool));
  if(close){old?.focus();return;}
  if(section==="add-cards"){
    const p=current();
    const pressed=[...get("preview-tabs").children].findIndex(button=>button.getAttribute("aria-pressed")==="true");
    const visible=sectionsOf(p).filter(tab=>p?.tiles.some(tile=>tile.section===tab));
    if(visible[pressed])get("catalog-section").value=visible[pressed];
    catalogView();
  }
  get(section).scrollIntoView({block:"start"});
  (section==="add-cards"?get("find"):get(section)).focus({preventScroll:true});
}
for(const button of toolButtons)button.onclick=()=>setDrawer(button.dataset.inspector,button);
get("hide-tools").onclick=()=>setDrawer();
toolsDrawer.addEventListener("keydown",event=>{
  if(event.key==="Escape"){event.preventDefault();setDrawer();}
});
get("visual-card-close").onclick=()=>visualCardDialog.close();
visualCardDialog.onclose=()=>{
  const index=current()?.tiles.indexOf(visualTile);
  visualTile=undefined;
  get("night-form-home").append(get("night-form"));
  get("visual-card-fields").replaceChildren();
  if(index>=0)get("preview-cards").querySelector('[data-edit-index="'+index+'"] .visual-edit-chip')?.focus();
};
function openVisualCard(index){
  const p=current();
  if(!p||busy||visualCardDialog.open||p!==previewProfile||p.tiles[index]!==previewOrder[index])return;
  visualTile=p.tiles[index];
  renderVisualCard();
  visualCardDialog.showModal();
}
function renderVisualCard(){
  const p=current(), index=p?.tiles.indexOf(visualTile)??-1;
  if(index<0){if(visualCardDialog.open)visualCardDialog.close();return;}
  get("visual-card-title").textContent=t("Redigér kort: ","Edit card: ")+cardEditorName(visualTile);
  const fields=renderTileEditor(visualTile,index,p);
  fields.querySelector(".appearance-editor").open=true;
  fields.querySelector(".drag-handle")?.remove();
  get("visual-card-fields").replaceChildren(fields);
  if(visualTile.kind==="panel_action"&&visualTile.action==="night"){
    const high=get("visual-action-fields"), nightForm=get("night-form");
    if(nightForm.parentElement!==high)high.append(nightForm);
    nightUI();
  }
}
const previewViewport=get("preview-viewport");
function fitPreview(){
  const chrome=visualStage.querySelector(".preview-bar").offsetHeight;
  const maxHeight=Math.max(180,visualStage.clientHeight-chrome-28);
  const scale=Math.min(1,previewViewport.clientWidth/1024,maxHeight/600);
  if(!scale)return;
  previewViewport.style.setProperty("--preview-scale",scale);
  previewViewport.style.height=600*scale+"px";
}
const previewResize=new ResizeObserver(fitPreview);
previewResize.observe(previewViewport);previewResize.observe(visualStage);
fitPreview();
const clock = ()=>{
  const now=new Date(), config=current()?.clock;
  updatePanelClock(get("preview-clock"),now,config?.style||"digital",config?.size);
  paintPanelHeader(get("preview-clock"),get("preview-title"),now,current()?.header);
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
  get("off-help").textContent = !offReady ? t("Lampevalget er ikke indlæst.","The selected lights have not loaded.") :
    !enabled ? t("Gem panelet først for at vælge lamper.","Save the panel before selecting lights.") : "";
  get("off-status").textContent = offFeedback.get(panel) || "";
  offFind.disabled = locked;
  get("off-count").textContent = enabled ? draft.length+t(" valgt"," selected") : "";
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
    offFeedback.set(panel,t("Gemt. Start Cast igen for at bruge det nye valg.","Saved. Cast again to apply the new selection."));
  } catch {offFeedback.set(panel,t("Kunne ikke gemme valget.","Could not save the selection."));}
  finally {offBusy=false;renderLightsOff();nightUI();}
};

function renderPreview() {
  const p = current(), request = ++previewRequest;
  clearTimeout(timer);
  if (!p) {preview({version:1,name:t("Nyt panel","New panel"),theme:"warm",tiles:[]}); return;}
  const time = get("theme-preview-time").value;
  const minute = time ? Number(time.slice(0,2))*60+Number(time.slice(3,5)) : undefined;
  get("preview-frame").dataset.theme = p.schedule?.every(row=>row.at) ? themeAt(p,minute) : p.theme;
  get("preview-title").textContent = p.name || t("Nyt panel","New panel");
  timer = setTimeout(async () => {
    try {
      const previewPanel={...p,name:p.name.trim() || t("Nyt panel","New panel")};
      if (previewPanel.schedule) {
        const times=new Set();
        previewPanel.schedule=previewPanel.schedule.filter(row=>row.at && !times.has(row.at) && times.add(row.at));
      }
      const result = await api("api/preview",{panel:previewPanel});
      if (request === previewRequest) {
        previewProfile=p;previewOrder=p.tiles.slice();preview(result,minute);
        if(requestedPreviewSection){preview.selectSection(requestedPreviewSection);requestedPreviewSection=undefined;}
      }
    } catch { if (request===previewRequest) get("preview-status").textContent=t("Preview kunne ikke opdateres.","Could not update the preview."); }
  },180);
}
function catalogView() {
  const target=chosenSection(current());
  const term = words(get("find").value.trim()), parts = term.split(/\s+/).filter(Boolean);
  const kind=get("catalog-kind").value;
  const fits = row => {
    const domain=row.entity_id.split(".")[0];
    if (kind==="graph") return row.numeric;
    if (kind==="switch") return ["switch","input_boolean"].includes(domain);
    if (kind==="sensor") return ["sensor","binary_sensor"].includes(domain);
    return kind==="all" || kind===domain;
  };
  const hits = catalog.filter(row=>fits(row)&&(!get("ha-groups-only").checked||row.light_group)&&parts.every(word=>words(searchLabel(row)).includes(word)));
  if (term) hits.sort((a,b)=>Number(words(b.name).startsWith(term))-Number(words(a.name).startsWith(term)));
  const p = current();
  get("search-summary").textContent = !p ? t("Opret eller vælg et panel først.","Create or select a panel first.") :
    !hits.length ? t("Ingen felter matcher søgningen.","No entities match your search.") : hits.length>12 ? t("Viser 12 af ","Showing 12 of ")+hits.length+t(". Søg for at indsnævre.",". Refine your search to see fewer results.") : hits.length+t(" felter"," entities");
  get("entities").replaceChildren(...(p ? hits.slice(0,12) : []).map(row=>{
    const li = document.createElement("li"), text = document.createElement("span"), id = document.createElement("small");
    const add = document.createElement("button");
    text.textContent = optionLabel(row); id.textContent = row.entity_id; text.append(id);
    add.textContent = t("+ Tilføj","+ Add");
    add.setAttribute("aria-label",t("Tilføj ","Add ")+row.name);
    const exists = p.tiles.some(t=>t.entity_id===row.entity_id && t.section===target);
    add.disabled = exists || busy || p.tiles.length>=24;
    if (exists) add.textContent = t("Tilføjet","Added");
    add.onclick = ()=>{
      const displayKind=kind==="graph"?"graph":["light","switch"].includes(kind)?"toggle":undefined;
      addEditorTile(p,{entity_id:row.entity_id,section:target,label:"",...(displayKind?{kind:displayKind}:{})});
      changed(true); message(row.name+t(" er tilføjet under "," was added to ")+displaySection(p,target)+".");
    };
    li.append(text,add); return li;
  }));
}
function changed(rebuild=false) {
  dirty = true;
  if (rebuild) render(); else {
    get("save").disabled = busy || !token;
    get("show-screen").hidden = get("open").hidden = true;
    renderPreview();
  }
}
let moving;
function selectSize(tile,name) {
  const size=document.createElement("select"), field=document.createElement("label");
  size.setAttribute("aria-label",t("Størrelse for ","Size for ")+name);
  const columns=current()?.layout?.columns||0;
  const widths=[["normal","Normal"],["wide",t("Bred (2 felter)","Wide (2 columns)")]];
  for(let n=3;n<=columns;n++)widths.push(["span"+n,n+t(" kolonner"," columns")]);
  if(/^span[3-6]$/.test(tile.size||"") && !widths.some(([value])=>value===tile.size))
    widths.push([tile.size,tile.size.slice(-1)+t(" kolonner (bredt layout)"," columns (wide layout)")]);
  widths.push(["full",t("Hel række","Full row")]);
  size.replaceChildren(...widths.map(([value,label])=>new Option(label,value)));
  size.value=tile.size||"normal";size.disabled=busy;
  size.onchange=()=>{if(size.value==="normal")delete tile.size;else tile.size=size.value;changed();};
  field.append(t("Kortbredde i gitteret","Card width in grid"),size);return field;
}
function setCardPlacement(profile,tile,position,rebuild=false){
  const columns=profile.layout?.columns||0;
  const entries=profile.tiles.map((tile,index)=>({tile,index})).filter(entry=>entry.tile.section===tile.section);
  if(!columns || !canPlaceCard(entries,columns,profile.tiles.indexOf(tile),position)){
    message(t("Kortet kan ikke være dér. Vælg en ledig placering.","The card won’t fit there. Choose an empty position."));
    return false;
  }
  tile.placement=position;
  changed(rebuild);
  return true;
}
function placementEditor(tile,label) {
  const profile=current(), columns=profile?.layout?.columns||0;
  const controls=document.createElement("div");
  controls.className="card-placement-editor";
  if(!columns){
    const hint=document.createElement("small");
    hint.textContent=t("Vælg et fast antal kolonner for at placere kort manuelt.","Choose a fixed column count to place cards manually.");
    const enable=document.createElement("button");
    enable.type="button";enable.disabled=busy;
    enable.textContent=t("Aktivér placering i 4 kolonner","Enable placement in 4 columns");
    enable.onclick=()=>{
      if(busy||profile!==current())return;
      get("columns").value="4";
      applyLayout();
      if(visualCardDialog.open)renderVisualCard();
    };
    controls.append(hint,enable);
  }else{
    const inputs={};
    for(const [key,max,title] of [["column",columns,t("Placering: kolonne","Position: column")],["row",24,t("Placering: række","Position: row")]]){
      const field=document.createElement("label"), input=document.createElement("input");
      input.type="number";input.min=1;input.max=max;input.step=key==="row"?.25:1;input.value=tile.placement?.[key]??1;
      input.disabled=busy;input.setAttribute("aria-label",title+" · "+label);
      field.append(title,input);controls.append(field);inputs[key]=input;
    }
    const apply=document.createElement("button");
    apply.type="button";apply.disabled=busy;
    apply.textContent=t("Placér kort","Place card");
    apply.onclick=()=>{if(setCardPlacement(profile,tile,{column:inputs.column.valueAsNumber,row:inputs.row.valueAsNumber}))reset.disabled=busy;};
    controls.append(apply);
  }
  const reset=document.createElement("button");
  reset.type="button";reset.disabled=busy||!tile.placement;
  reset.textContent=t("Placér automatisk","Use automatic placement");
  reset.onclick=()=>{delete tile.placement;changed();reset.disabled=true;};
  controls.append(reset);
  return controls;
}
function appearanceEditor(tile,label) {
  const box=document.createElement("details"), summary=document.createElement("summary");
  box.className="appearance-editor";summary.textContent=t("Størrelse og tekst","Size and text");box.append(summary);
  const style=document.createElement("select"), styleField=document.createElement("label");
  const styleText=t("Kortstil","Card style");
  style.setAttribute("aria-label",styleText+" · "+label);
  style.replaceChildren(...[["",t("Temaets standard","Theme default")],["outline",t("Ramme","Outline")],
    ["tinted",t("Farvet flade","Tinted")],["minimal",t("Uden ramme","Minimal")],["accent",t("Accentstribe","Accent stripe")]]
    .map(([value,text])=>new Option(text,value)));
  style.value=tile.card_style||"";style.disabled=busy;
  style.onchange=()=>{if(style.value)tile.card_style=style.value;else delete tile.card_style;changed();};
  styleField.append(styleText,style);box.append(styleField);
  const height=document.createElement("select"), heightField=document.createElement("label");
  const heightText=t("Korthøjde i rækker","Card height in rows");
  height.setAttribute("aria-label",heightText+" · "+label);
  height.replaceChildren(
    ...[0.25,0.5,0.75].map(n=>new Option(new Intl.NumberFormat(locale()).format(n)+t(" række"," row"),String(n))),
    new Option(t("Standard (1 række)","Default (1 row)"),""),
    ...[2,3,4,5,6].map(n=>new Option(n+t(" rækker"," rows"),String(n))));
  height.value=tile.appearance?.rows??"";height.disabled=busy;
  height.onchange=()=>{
    const appearance={...tile.appearance}, compact=height.value!==""&&Number(height.value)<1;
    if(height.value)appearance.rows=Number(height.value);else delete appearance.rows;
    if(compact)delete appearance.height;
    if(Object.keys(appearance).length)tile.appearance=appearance;else delete tile.appearance;
    const minHeight=box.querySelector("[data-dimension=height]");
    minHeight.value=appearance.height??"";
    minHeight.disabled=busy||compact;
    changed();
  };
  heightField.append(heightText,height);box.append(heightField);
  const fields=[["width",t("Kortbredde","Card width"),120,1024],["height",t("Mindste korthøjde","Minimum card height"),tile.kind==="panel_action"?30:52,600],
                ["text",t("Tekststørrelse","Text size"),12,40],["button",t("Knapstørrelse","Button size"),44,100]];
  if(tile.kind==="graph")fields.push(["graph",t("Grafhøjde","Chart height"),48,240]);
  for(const [key,text,min,max] of fields){
    const wrapper=document.createElement("label"), input=document.createElement("input");
    input.type="number";input.min=min;input.max=max;input.step=1;input.placeholder="Auto";input.dataset.dimension=key;
    input.value=tile.appearance?.[key]??"";input.disabled=busy||(key==="height"&&tile.appearance?.rows<1);
    input.setAttribute("aria-label",text+t(" i px for "," in px for ")+label);
    input.onchange=()=>{
      const n=input.valueAsNumber, next={...tile.appearance};
      if(input.value==="")delete next[key];
      else if(Number.isInteger(n)&&n>=min&&n<=max)next[key]=n;
      else{input.value=tile.appearance?.[key]??"";message(t("Brug ","Use ")+min+"–"+max+" px for "+text.toLocaleLowerCase(locale())+".");return;}
      if(Object.keys(next).length)tile.appearance=next;else delete tile.appearance;
      changed();
    };
    wrapper.append(text+" (px)",input);box.append(wrapper);
  }
  box.append(placementEditor(tile,label));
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
  handle.title=t("Træk for at flytte ","Drag to move ")+name;handle.setAttribute("aria-label",handle.title);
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
  return [handle,button(-1,"↑",t("Flyt op","Move up")),button(1,"↓",t("Flyt ned","Move down"))];
}
function lightsEditor(tile,index,profile) {
  const isGroup=tile.kind==="light_group", openings=tile.kind==="openings";
  const type=openings?t("vindues- og døroversigt","window and door overview"):isGroup?t("lysgruppe","light group"):t("lysoversigt","light overview");
  const block=document.createElement("section"), name=document.createElement("input"), section=document.createElement("select");
  block.className="lights-editor";
  function field(text,input){const label=document.createElement("label");label.append(text,input);return label;}
  name.value=tile.label;name.maxLength=48;name.placeholder=openings?t("F.eks. Vinduer og døre","e.g. Windows and doors"):isGroup?t("F.eks. Køkkenlys","e.g. Kitchen lights"):t("Lys der mangler at blive slukket","Lights left on");
  name.setAttribute("aria-label",t("Navn på ","Name of ")+type);
  name.oninput=()=>{tile.label=name.value;changed();};
  section.replaceChildren(...sectionsOf(current()).map(s=>new Option(displaySection(current(),s),s)));section.value=tile.section;
  section.setAttribute("aria-label",t("Fane for ","Tab for ")+type);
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
  hint.textContent=t("Er flere lys tændt, vises kun antallet. Brug 0 for altid at skjule navnene.","Above this number, only the total is shown. Use 0 to always hide the names.");
  name.disabled=section.disabled=busy;
  const filter=document.createElement("input"), count=document.createElement("p"), list=document.createElement("div");
  const selections=document.createElement("div"), allSensors=document.createElement("input");
  allSensors.type="checkbox";allSensors.disabled=busy;
  filter.type="search";filter.placeholder=t("F.eks. stue","e.g. living room");filter.disabled=busy;
  list.className="lights-options";selections.className="light-picks";
  const update=()=>{
    count.textContent=tile.entity_ids.length+t(" valgt"," selected");
    selections.replaceChildren(...tile.entity_ids.map(entity=>{
      const b=document.createElement("button");b.type="button";b.textContent=nameFor(entity)+" ×";
      b.setAttribute("aria-label",t("Fjern ","Remove ")+nameFor(entity)+t(" fra "," from ")+type);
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
      note.textContent=all.length?t("Viser 24 af ","Showing 24 of ")+all.length+t(". Søg for at indsnævre.",". Refine your search to see fewer results."):isGroup?t("Ingen lys eller kontakter matcher søgningen.","No lights or switches match your search."):openings?t("Ingen døre eller vinduer matcher søgningen.","No doors or windows match your search."):t("Ingen lys matcher søgningen.","No lights match your search.");
      list.append(note);
    }
  };
  const notice=document.createElement("input");
  notice.type="checkbox";notice.checked=tile.tab_alert===true;notice.disabled=busy;
  notice.onchange=()=>{if(notice.checked)tile.tab_alert=true;else delete tile.tab_alert;changed();};
  filter.oninput=allSensors.onchange=update;update();
  const heading=document.createElement("strong");heading.textContent=openings?t("Vinduer og døre","Windows and doors"):isGroup?t("Lysgruppe","Light group"):t("Lysoversigt","Light overview");
  const remove=document.createElement("button");remove.textContent=t("Fjern ","Remove ")+type;remove.disabled=busy;
  remove.onclick=()=>{profile.tiles.splice(index,1);changed(true);};
  block.append(heading,field(t("Visningsnavn","Display name"),name),field(t("Fane","Tab"),section),selectSize(tile,type),appearanceEditor(tile,type),...(openings?[field(t("Vis alle binære sensorer","Show all binary sensors"),allSensors),field(t("Vis en advarsel i topmenuen, hvis noget er åbent eller ikke svarer","Show a tab alert when something is open or unavailable"),notice)]:isGroup?[]:[field(t("Vis navne ved højst så mange tændte lys","Show names for up to this many lights left on"),limit),hint,field(t("Vis en advarsel i topmenuen, hvis lys er tændt eller ikke svarer","Show a tab alert when lights are on or unavailable"),notice)]),field(openings?t("Søg i vinduer og døre","Search windows and doors"):isGroup?t("Søg i lys og kontakter","Search lights and switches"):t("Søg i lamper","Search lights"),filter),count,selections,list,...reorder(block,profile,index,type),remove);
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
    time.setAttribute("aria-label",t("Starttid ","Start time ")+(i+1));time.oninput=()=>{entry.at=time.value;changed();};
    theme.replaceChildren(...Object.entries(themes).map(([v,n])=>new Option(n,v)));
    theme.value=entry.theme;theme.disabled=busy;theme.setAttribute("aria-label",t("Design fra tidspunkt ","Theme from start time ")+(i+1));
    theme.onchange=()=>{entry.theme=theme.value;changed();};
    remove.type="button";remove.textContent=t("Fjern tidspunkt","Remove time");remove.disabled=busy;
    remove.onclick=()=>{rows.splice(i,1);if(!rows.length)delete p.schedule;changed(true);};
    row.append(time,theme,remove);return row;
  }));
}
function sectionEditor(p) {
  const list=sectionsOf(p), target=chosenSection(p), picker=get("catalog-section");
  picker.replaceChildren(...list.map(s=>new Option(displaySection(p,s),s)));picker.value=target;
  picker.disabled=!p||busy;
  get("add-section").disabled=!p||busy||list.length>=10;
  get("section-rows").replaceChildren(...(p?list:[]).map((section,index)=>{
    const row=document.createElement("div"), name=document.createElement("input");
    row.className="bar section-editor";
    name.value=displaySection(p,section);name.maxLength=24;name.disabled=busy;
    name.setAttribute("aria-label",t("Navn på fane ","Name of tab ")+(index+1));
    name.onchange=()=>{
      const next=name.value.trim();
      if(!next||list.some((s,i)=>i!==index&&s.toLocaleLowerCase(locale())===next.toLocaleLowerCase(locale()))){
        name.value=displaySection(p,section);message(t("Giv fanen et unikt navn.","Give the tab a unique name."));return;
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
      button.setAttribute("aria-label",label+" "+displaySection(p,section));button.disabled=busy||disabled;button.onclick=fn;
      return button;
    };
    function move(step){const a=[...list];[a[index],a[index+step]]=[a[index+step],a[index]];p.sections=a;changed(true);}
    row.append(name,action(t("Op","Up"),()=>move(-1),index===0),action(t("Ned","Down"),()=>move(1),index===list.length-1),
      action(t("Fjern fane","Remove tab"),()=>{p.sections=list.filter(s=>s!==section);changed(true);},
        list.length===1||p.tiles.some(t=>t.section===section)));
    return row;
  }));
}
get("catalog-section").onchange=catalogView;
get("add-section").onclick=()=>{
  const p=current(), existing=sectionsOf(p);
  if(!p||busy||existing.length>=10)return;
  let n=1;while(existing.some(s=>s.toLocaleLowerCase(locale())===t("fane ","tab ")+n))n++;
  p.sections=[...existing,t("Fane ","Tab ")+n];changed(true);
  get("section-rows").lastElementChild?.querySelector("input").select();
};
const renderHeaderFields=mountHeaderFields(get("clock-style").previousElementSibling,
  ()=>current()?.header, header=>{
    const p=current();if(!p||busy)return;
    if(header)p.header=header;else delete p.header;
    clock();changed();
  });
function renderClockFields(p) {
  renderHeaderFields(!p||busy);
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
      message(t("Natvisning kræver to forskellige klokkeslæt og 5–120 sekunder.","Night mode needs two different times and a delay of 5–120 seconds."));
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
  const label=tile.action==="night"?t("Godnat","Goodnight"):t("Sluk alt","Turn off all");
  block.className="tile-row";heading.textContent=label;
  name.value=tile.label;name.maxLength=48;name.placeholder=label;
  name.setAttribute("aria-label",t("Visningsnavn for ","Display name for ")+label);name.disabled=busy;
  name.oninput=()=>{tile.label=name.value;changed();};
  section.replaceChildren(...sectionsOf(profile).map(s=>new Option(displaySection(profile,s),s)));section.value=tile.section;
  section.setAttribute("aria-label",t("Fane for ","Tab for ")+label);section.disabled=busy;
  section.onchange=()=>{tile.section=section.value;editSection(profile,tile.section);changed(true);};
  const remove=document.createElement("button");remove.textContent=t("Fjern ","Remove ")+label;remove.disabled=busy;
  remove.onclick=()=>{profile.tiles.splice(index,1);changed(true);};
  block.append(heading,name,section,selectSize(tile,label),appearanceEditor(tile,label),...reorder(block,profile,index,label),remove);
  return block;
}
let nightPlans={}, nightPanel, nightBusy=false, nightLights=[], nightSensors=[], nightPreviewStep="confirm";
const nightMode=get("night-mode"), nightAutomation=get("night-automation"), nightStatus=get("night-status");
const nightNote=get("night-note"), nightTheme=get("night-theme");
nightTheme.replaceChildren(new Option(t("Behold temaet","Keep current theme"),""),...Object.entries(themes).map(([id,name])=>new Option(name,id)));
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
function validNightNote(){
  return nightNote.value.split("\n").length<=5 && nightNote.value.length<=240;
}
function renderNightPreview(){
  const body=get("night-preview-body"), preview=get("night-preview");
  get("night-note-count").textContent=nightNote.value.length+" / "+nightNote.maxLength;
  preview.hidden=nightMode.value==="off";
  get("night-preview-confirm").setAttribute("aria-pressed",String(nightPreviewStep==="confirm"));
  get("night-preview-message").setAttribute("aria-pressed",String(nightPreviewStep==="message"));
  if(preview.hidden){body.replaceChildren();return;}
  if(nightPreviewStep==="message"){
    body.dataset.theme=nightTheme.value||get("preview-frame").dataset.theme||"warm";
    if(nightNote.value.trim()){
      body.replaceChildren(createGoodnightMessage(nightNote.value,{preview:true}));
    }else{
      const empty=document.createElement("p");
      empty.textContent=t("Ingen besked endnu. Skriv en ovenfor, så vises den her.","No message yet. Write one above to preview it here.");
      body.replaceChildren(empty);
    }
    return;
  }
  body.dataset.theme=get("preview-frame").dataset.theme||"warm";
  const heading=document.createElement("h4"), action=document.createElement("p"), checks=document.createElement("p"), list=document.createElement("ul");
  heading.textContent=t("Start Godnat?","Start Goodnight?");
  action.textContent=nightMode.value==="notice"?t("Viser kun Godnatbeskeden.","Only displays the Goodnight message."):
    nightMode.value==="automation"?t("Kører: ","Runs: ")+(nightAutomation.value?nightAutomation.selectedOptions[0]?.textContent:t("Ingen automation valgt","No automation selected")):
    (nightMode.value==="lights"?offSaved[active]?.length||0:nightLights.length)+t(" valgte lys slukkes."," selected lights turn off.");
  checks.textContent=nightSensors.length?t("Skærmen tjekker disse vinduer og døre:","The screen checks these windows and doors:"):
    t("Der er ikke valgt vinduer eller døre til kontrol.","No windows or doors are selected for checking.");
  list.className="goodnight-preview-checks";
  list.replaceChildren(...nightSensors.map(id=>{const item=document.createElement("li");item.textContent=nameFor(id);return item;}));
  body.replaceChildren(heading,action,checks,...(nightSensors.length?[list]:[]));
}
function nightUI(){
  if(nightPanel!==active){
    nightPanel=active;nightPreviewStep="confirm";
    const plan=nightPlans[active];
    nightMode.value=plan?.mode||"off";nightNote.value=plan?.note||"";nightTheme.value=plan?.theme||"";
    nightLights=[...(plan?.light_ids||[])];nightSensors=[...(plan?.sensors||[])];
    nightAutomation.replaceChildren(new Option(t("Vælg automation","Select automation"),""));
    if(plan?.automation){nightAutomation.append(new Option(plan.name,plan.automation));nightAutomation.value=plan.automation;}
    get("night-light-find").value=get("night-sensor-find").value="";
    nightStatus.textContent="";
  }
  const enabled=saved.has(active)&&offReady&&!busy&&!nightBusy;
  get("night-prerequisite").hidden=!current()||saved.has(active)||!offReady;
  get("night-save-panel").disabled=busy||get("save").disabled;
  nightNote.setCustomValidity(validNightNote()?"":t("Brug højst 5 linjer og 240 tegn.","Use no more than 5 lines and 240 characters."));
  nightMode.disabled=nightNote.disabled=nightTheme.disabled=nightAutomation.disabled=!enabled;
  get("find-automations").disabled=!enabled;
  get("night-picker").hidden=nightMode.value!=="automation";get("night-custom").hidden=nightMode.value!=="custom";
  get("night-extras").hidden=nightMode.value==="off";
  get("night-light-find").disabled=get("night-sensor-find").disabled=!enabled;
  get("save-night").disabled=!enabled || !validNightNote() || (nightMode.value==="automation"&&!nightAutomation.value) ||
    (nightMode.value==="lights"&&!offSaved[active]?.length)||(nightMode.value==="custom"&&!nightLights.length);
  nightOptions("night-light",nightLights,"light.",ids=>{nightLights=ids;});
  nightOptions("night-sensor",nightSensors,"binary_sensor.",ids=>{nightSensors=ids;});
  renderNightPreview();
}
nightMode.onchange=nightAutomation.onchange=get("night-light-find").oninput=get("night-sensor-find").oninput=nightUI;
nightNote.oninput=()=>{
  nightUI();
  if(nightPreviewStep!=="message"){nightPreviewStep="message";renderNightPreview();}
};
nightTheme.onchange=()=>{nightPreviewStep="message";renderNightPreview();};
for(const step of ["confirm","message"])get("night-preview-"+step).onclick=()=>{nightPreviewStep=step;renderNightPreview();};
get("night-save-panel").onclick=async()=>{
  if(get("save").disabled)return;
  await get("save").onclick();
  if(!saved.has(active))nightStatus.textContent=get("status").textContent;
};
get("find-automations").onclick=async()=>{
  const panel=active,previous=nightAutomation.value;
  nightBusy=true;nightUI();
  try{
    const options=(await api("api/lan/night-options")).automations;
    if(panel!==active)return;
    nightAutomation.replaceChildren(new Option(t("Vælg automation","Select automation"),""),...options.map(a=>new Option(a.name,a.id)));
    if(options.some(a=>a.id===previous))nightAutomation.value=previous;
  }catch{if(panel===active)nightStatus.textContent=t("Kunne ikke hente automationerne.","Could not load automations.");}
  finally{nightBusy=false;nightUI();}
};
get("save-night").onclick=async()=>{
  if(get("save-night").disabled)return;
  const panel=active, data={panel,mode:nightMode.value,automation:nightAutomation.value,
    note:nightNote.value,theme:nightTheme.value,sensors:nightSensors,light_ids:nightLights};
  nightBusy=true;nightUI();
  try{
    const result=await api("api/lan/night",data);
    nightPlans[panel]=result.plan;
    if(panel===active)nightStatus.textContent=t("Godnat er gemt. Start Cast igen.","Goodnight settings saved. Cast again to apply them.");
  }catch{if(panel===active)nightStatus.textContent=t("Kunne ikke gemme Godnat.","Could not save Goodnight settings.");}
  finally{nightBusy=false;nightUI();}
};
function render() {
  const p = current();
  renderClockFields(p);
  get("profiles").replaceChildren(...profiles.map(row=>new Option(row.name||t("Nyt panel","New panel"),row.id)));
  get("profiles").value = active||"";
  get("name").value = p?.name||""; get("theme").value = p?.theme||"warm";
  get("columns").value = String(p?.layout?.columns ?? 0); get("gap").value = p?.layout?.gap || "normal";
  get("rows").value=String(p?.layout?.rows??0);
  get("compact-controls").checked=p?.layout?.compact_controls===true;
  get("compact-height").value=p?.layout?.button_height??28;
  showCompactHeight();
  for (const id of ["profiles","name","theme","find","ha-groups-only","catalog-kind","remove","columns","rows","gap","compact-controls","compact-height"]) get(id).disabled = !p || busy;
  get("new").disabled = !token || profiles.length>=8 || busy;
  get("copy").disabled = !p || get("new").disabled;
  get("export-panel").disabled = !p || busy;
  get("import-panel").disabled = get("new").disabled;
  get("add-lights").disabled = get("add-light-group").disabled = get("add-openings").disabled = !p || p.tiles.length>=24 || busy;
  get("add-lights-off-card").disabled=!p||busy||p.tiles.length>=24||p.tiles.some(t=>t.action==="lights_off");
  get("add-night-card").disabled=!p||busy||p.tiles.length>=24||p.tiles.some(t=>t.action==="night");
  for(const button of toolButtons)button.disabled=!p||busy;
  get("save").disabled = !token || busy || !dirty;
  if(visualCardDialog.open)renderVisualCard();
  const canShow = saved.has(active) && !dirty && !busy;
  get("show-screen").hidden = !canShow;
  get("show-screen").href = "settings.html?show=1&panel="+encodeURIComponent(active||"");
  get("open").hidden = !canShow;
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
    button.type="button";button.textContent=displaySection(p,section);
    button.setAttribute("aria-label",t("Kortindstillinger for ","Card settings for ")+displaySection(p,section));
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
    const empty=document.createElement("p");empty.textContent=t("Ingen kort på fanen ","No cards on the tab ")+displaySection(p,currentSection)+".";
    get("items").append(empty);
  }
}
function renderTileEditor(tile,index,p){
    if (["lights","light_group","openings"].includes(tile.kind)) return lightsEditor(tile,index,p);
    if (tile.kind==="panel_action")return panelActionEditor(tile,index,p);
    const row = document.createElement("div"), heading = document.createElement("strong");
    row.className="tile-row"; heading.textContent=nameFor(tile.entity_id);
    const label=document.createElement("input"), section=document.createElement("select"), kind=document.createElement("select");
    label.placeholder=t("Valgfrit navn","Optional name"); label.maxLength=48; label.value=tile.label;
    label.setAttribute("aria-label",t("Navn for ","Name for ")+heading.textContent);
    label.oninput=()=>{tile.label=label.value; changed();};
    section.setAttribute("aria-label",t("Fane for ","Tab for ")+heading.textContent);
    section.replaceChildren(...sectionsOf(current()).map(s=>new Option(displaySection(current(),s),s))); section.value=tile.section;
    section.onchange=()=>{
      if(p.tiles.some(t=>t!==tile && t.entity_id===tile.entity_id && t.section===section.value)) {
        section.value=tile.section; message(t("Feltet findes allerede på den fane.","This entity is already on that tab.")); return;
      }
      tile.section=section.value;editSection(p,tile.section);changed(true);
    };
    kind.setAttribute("aria-label",t("Visning for ","Display type for ")+heading.textContent);
    const options = [new Option(t("Værdi","Value"),"value")];
    const domain = tile.entity_id.split(".")[0];
    const numeric = catalog.find(r=>r.entity_id===tile.entity_id)?.numeric;
    if (numeric || tile.kind==="graph") options.push(new Option(t("Mini-graf","Mini chart"),"graph"));
    if (["light","switch","fan","input_boolean"].includes(domain)) options.push(new Option(t("Tænd / sluk","On / off"),"toggle"));
    if (["button","input_button"].includes(domain)) options.push(new Option(t("Trykknap","Push button"),"press"));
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
    icon.setAttribute("aria-label",t("Ikon for ","Icon for ")+heading.textContent);
    icon.replaceChildren(...[["",t("Automatisk","Automatic")],["bulb",t("Pære","Light bulb")],["switch",t("Kontakt","Switch")],["fan",t("Ventilator","Fan")],["power",t("Tænd/sluk","Power")]].map(([value,label])=>new Option(label,value)));
    icon.value=tile.visual||"";
    icon.disabled=busy;
    icon.onchange=()=>{if(icon.value)tile.visual=icon.value;else delete tile.visual;changed();};
    label.disabled=section.disabled=busy;
    const field = (text,input)=>{const l=document.createElement("label");l.append(text,input);return l;};
    const button=(text,description,fn,disabled=false)=>{
      const b=document.createElement("button");b.textContent=text;b.setAttribute("aria-label",description+" "+heading.textContent);b.disabled=busy||disabled;b.onclick=fn;return b;
    };
    row.append(heading,field(t("Visningsnavn","Display name"),label),field(t("Fane","Tab"),section),field(t("Korttype","Card type"),kind),
      ...(tile.kind==="toggle"?[field(t("Ikon","Icon"),icon)]:[]),
      selectSize(tile,heading.textContent),appearanceEditor(tile,heading.textContent),...reorder(row,p,index,heading.textContent),
      button(t("Fjern","Remove"),t("Fjern","Remove"),()=>{p.tiles.splice(index,1);changed(true);}));
    return row;
}
get("profiles").onchange=e=>{active=e.target.value; offFind.value=""; render();};
const newPanelId=()=>"panel-"+Array.from(crypto.getRandomValues(new Uint8Array(8)),n=>n.toString(16).padStart(2,"0")).join("");
function addPanel(panel){
  profiles.push(panel);active=panel.id;changed(true);get("name").focus();get("name").select();
}
get("new").onclick=()=>addPanel({id:newPanelId(),name:t("Nyt panel","New panel"),theme:"warm",tiles:[]});
get("copy").onclick=()=>{
  const p=current();
  if(!p||busy||profiles.length>=8)return;
  const copy=JSON.parse(JSON.stringify(p)), name=t("Kopi af ","Copy of ")+(p.name.trim()||t("Nyt panel","New panel"));
  let suffix="";
  for(let n=2;profiles.some(row=>row.name===name.slice(0,40-suffix.length)+suffix);n++)suffix=" ("+n+")";
  copy.id=newPanelId();
  copy.name=name.slice(0,40-suffix.length)+suffix;
  addPanel(copy);
  message(t("Panelet er kopieret til kladden. Gem paneler for at tage kopien i brug.","Panel copied to the draft. Save panels to use the copy."));
};
get("remove").onclick=()=>{profiles=profiles.filter(p=>p.id!==active);active=profiles[0]?.id;changed(true);message(t("Panelet er fjernet fra kladden. Gem for at anvende.","Panel removed from the draft. Save to apply the change."));};
get("name").oninput=e=>{
  current().name=e.target.value;get("profiles").selectedOptions[0].textContent=e.target.value||t("Nyt panel","New panel");changed();
};
get("theme").onchange=e=>{current().theme=e.target.value;changed();};
function showCompactHeight(){
  get("compact-height-field").hidden=!get("compact-controls").checked;
  get("compact-height-value").value=get("compact-height").value+" px";
}
function applyLayout(){
  const p=current(); if(!p)return;
  const columns=Number(get("columns").value),rows=Number(get("rows").value),gap=get("gap").value;
  const columnsChanged=columns!==(p.layout?.columns||0);
  const compact=get("compact-controls").checked;
  const height=get("compact-height").valueAsNumber;
  const customHeight=Number.isInteger(height)&&height>=22&&height<=44&&height!==28;
  if (!columns && !rows && gap==="normal" && !compact && !customHeight)delete p.layout;
  else p.layout={columns,gap,...(rows?{rows}:{}),...(compact?{compact_controls:true}:{}),...(customHeight?{button_height:height}:{})};
  showCompactHeight();
  if(columnsChanged)renderEditor(p);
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
get("find").oninput=catalogView;
get("ha-groups-only").onchange=()=>{
  if (get("ha-groups-only").checked) get("catalog-kind").value="light";
  catalogView();
};
get("catalog-kind").onchange=()=>{
  if (get("catalog-kind").value!=="light") get("ha-groups-only").checked=false;
  catalogView();
};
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
    transferStatus.textContent=t("Opsætningen er kopieret.","Setup copied.");
  }catch{transferStatus.textContent=t("Opsætningen er markeret. Brug Kopiér for at kopiere teksten.","Setup selected. Use Copy to copy the text.");}
};
get("import-panel").onclick=async()=>{
  if(!token||busy||profiles.length>=8)return;
  if(!transfer.value.trim()||transfer.value.length>131072){
    transferStatus.textContent=t("Indsæt en gyldig panelopsætning først.","Paste a valid panel setup first.");return;
  }
  busy=true;render();
  try{
    const source=JSON.parse(transfer.value);
    if(new TextEncoder().encode(JSON.stringify(source)).length>65536)throw new Error("Too large");
    const result=await api("api/panels/import",source);
    if(result.missing.length){
      transferStatus.textContent=t("Kan ikke importere endnu. Disse entiteter mangler: ","Could not import yet. These entities are missing: ")+result.missing.join(", ")+".";
      return;
    }
    const panel=result.panel;
    if(profiles.some(row=>row.name===panel.name)){
      const name=t("Import af ","Import of ")+panel.name;
      let suffix="";
      for(let n=2;profiles.some(row=>row.name===name.slice(0,40-suffix.length)+suffix);n++)suffix=" ("+n+")";
      panel.name=name.slice(0,40-suffix.length)+suffix;
    }
    addPanel(panel);
    transferStatus.textContent=t("Importeret til kladden. Tryk Gem paneler for at tage det i brug.","Imported into the draft. Select Save panels to use it.");
  }catch{transferStatus.textContent=t("Opsætningen kunne ikke importeres. Kopiér hele teksten fra en udgave med eksport.","Could not import the setup. Copy the full text from a version that supports export.");}
  finally{busy=false;render();}
};
get("save").onclick=async()=>{
  if(profiles.some(p=>!p.name.trim())) return message(t("Giv hvert panel et navn.","Give each panel a name."));
  if(profiles.some(p=>p.schedule && (p.schedule.some(row=>!row.at)||new Set(p.schedule.map(row=>row.at)).size!==p.schedule.length))) return message(t("Brug et gyldigt og forskelligt klokkeslæt til hvert tema.","Use a valid, distinct time for each theme."));
  if(profiles.some(p=>p.tiles.some(t=>["lights","light_group","openings"].includes(t.kind) && !t.entity_ids.length))) return message(t("Vælg mindst én enhed til hver oversigt eller gruppe.","Select at least one device for each overview or group."));
  busy=true;render();
  try {
    const result=await api("api/panels",{panels:profiles,revision});
    revision=result.revision;saved=new Set(profiles.map(p=>p.id));dirty=false;message(t("Panelerne er gemt.","Panels saved."));
  } catch {message(t("Kunne ikke gemme. Kontrollér navne og dubletter, og prøv igen.","Could not save. Check names and duplicates, then try again."));}
  finally {busy=false;render();}
};
render();
try {
  const [settings, entities, lan]=await Promise.all([api("api/panels"),api("api/entities"),api("api/lan/status").catch(()=>null)]);
  offReady=!!lan; offSaved=lan?.offLights || {}; nightPlans=lan?.nightPlans || {};
  token=settings.csrf;revision=settings.revision;profiles=settings.panels;catalog=entities.entities;
  saved=new Set(profiles.map(p=>p.id));const selected=new URLSearchParams(location.search).get("panel");
  active=saved.has(selected)?selected:profiles[0]?.id;render();message(profiles.length?"":t("Tryk Nyt panel for at komme i gang.","Select New panel to get started."));
} catch {message(t("Forbindelsen til Home Assistant kunne ikke oprettes.","Could not connect to Home Assistant."));}
