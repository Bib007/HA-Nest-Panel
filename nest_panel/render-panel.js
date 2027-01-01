import {t, locale} from "./i18n.js";
const CLOCK_STYLES = ["digital","seconds","analog"];
const CLOCK_SIZES = ["small","normal","large"];
const CLOCK_TIME = /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/;
export function nightClockActive(night, now) {
  if(!night)return false;
  const time=String(now.getHours()).padStart(2,"0")+":"+String(now.getMinutes()).padStart(2,"0");
  return night.start<night.end ? night.start<=time&&time<night.end : time>=night.start||time<night.end;
}
export function updatePanelClock(el, now, style="digital", size="normal") {
  const format={hour:"2-digit",minute:"2-digit",...(style==="seconds"?{second:"2-digit"}:{})};
  const text=now.toLocaleTimeString(locale(),format);
  if(style!=="analog"){
    if(el.textContent!==text||el.dataset.style!==style)el.textContent=text;
    el.dataset.style=style;
    delete el.dataset.clockSize;
    el.removeAttribute("role");el.removeAttribute("aria-label");return;
  }
  if(el.dataset.style!=="analog"){
    el.replaceChildren(...["hour","minute"].map(kind=>{
      const hand=document.createElement("span");hand.className="clock-hand "+kind;return hand;
    }));
    el.dataset.style=style;el.setAttribute("role","img");
  }
  el.dataset.clockSize=CLOCK_SIZES.includes(size)?size:"normal";
  el.setAttribute("aria-label",text);
  el.style.setProperty("--hour-turn",((now.getHours()%12)+now.getMinutes()/60)*30+"deg");
  el.style.setProperty("--minute-turn",now.getMinutes()*6+"deg");
}
export const sections = ["Hjem","Lys","Klima","Energi","Musik","Mere"];
const sectionLabels = {Hjem:"Home",Lys:"Lights",Klima:"Climate",Energi:"Energy",Musik:"Music",Mere:"More"};
export function sectionText(section,isDefault = true) {
  return isDefault && Object.prototype.hasOwnProperty.call(sectionLabels,section) ? t(section,sectionLabels[section]) : section;
}
export const themes = {warm:t("Varmt mørkt","Warm dark"),night:t("Nat","Night"),day:t("Dagslys","Daylight"),forest:t("Skov","Forest"),dim:t("Dæmpet","Dimmed"),ocean:t("Hav","Ocean"),paper:t("Papir","Paper"),plum:t("Blomme","Plum")};
const knownTheme = name => Object.prototype.hasOwnProperty.call(themes,name);
const minutesOf = at => Number(at.slice(0,2))*60+Number(at.slice(3,5));
export function themeAt(payload, minutes) {
  if (minutes === undefined) { const now=new Date(); minutes=now.getHours()*60+now.getMinutes(); }
  const entries = payload.schedule;
  if (!entries?.length) return payload.theme;
  let previous, last;
  for (const entry of entries) {
    const at = minutesOf(entry.at);
    if (!last || at>last.at) last={at,theme:entry.theme};
    if (at<=minutes && (!previous || at>previous.at)) previous={at,theme:entry.theme};
  }
  return (previous||last).theme;
}
const svgNS = "http://www.w3.org/2000/svg";
function bulb(lit) {
  const icon = document.createElementNS(svgNS,"svg");
  icon.setAttribute("viewBox","0 0 32 32");
  icon.setAttribute("aria-hidden","true");
  icon.setAttribute("focusable","false");
  icon.classList.add("bulb-icon");
  function path(name,d) {
    const p = document.createElementNS(svgNS,"path");
    p.classList.add(name); p.setAttribute("d",d); icon.append(p);
  }
  path("bulb-glass","M12 22c0-2-2.5-3.1-2.5-7a6.5 6.5 0 1 1 13 0c0 3.9-2.5 5-2.5 7z");
  path("bulb-base","M12 25h8m-6 3h4");
  if (lit) path("bulb-rays","M16 2v3M5 6l2 2m18 0 2-2M2 15h3m22 0h3");
  return icon;
}
const togglePaths = {
  switch: "M8 10h16a6 6 0 0 1 0 12H8a6 6 0 0 1 0-12z",
  fan: "M18 14c5-7 11-2 8 2-1 2-5 2-8 1m-2 2c-2 8-9 7-9 2 0-2 3-4 6-5m1-2c-6-4-4-10 0-9 2 0 3 4 3 8",
  power: "M16 5v10m-5-7a9 9 0 1 0 10 0"
};
function toggleIcon(type,lit) {
  if (type === "bulb") return bulb(lit);
  const icon = document.createElementNS(svgNS,"svg");
  icon.setAttribute("viewBox","0 0 32 32");
  icon.setAttribute("aria-hidden","true");
  icon.setAttribute("focusable","false");
  icon.classList.add("bulb-icon");
  const path = document.createElementNS(svgNS,"path");
  path.setAttribute("d",togglePaths[type]);
  icon.append(path);
  if (type !== "power") {
    const center = document.createElementNS(svgNS,"circle");
    center.setAttribute("cx", type === "fan" ? "16" : lit ? "24" : "8");
    center.setAttribute("cy","16");
    center.setAttribute("r",type === "fan" ? "2" : "3");
    icon.append(center);
  }
  return icon;
}
function graph(points, unit) {
  const box = document.createElement("figure");
  box.className = "spark";
  const caption = document.createElement("figcaption");
  caption.textContent = points.length > 1 ? t("Seneste 6 timer","Last 6 hours") : t("Ikke nok historik endnu","Not enough history yet");
  if (points.length > 1) {
    const svg = document.createElementNS(svgNS,"svg");
    svg.setAttribute("viewBox","0 0 160 50");
    svg.setAttribute("preserveAspectRatio","none");
    svg.setAttribute("role","img");
    svg.setAttribute("aria-label",t("Målinger de seneste 6 timer","Measurements over the last 6 hours"));
    const path = document.createElementNS(svgNS,"polyline");
    const values = points.map(p=>p[1]), low = Math.min(...values), high = Math.max(...values);
    path.setAttribute("points",points.map(([x,y])=>[3+x*154,high===low?25:46-42*(y-low)/(high-low)].join(",")).join(" "));
    for(const y of [5,25,45]){
      const line=document.createElementNS(svgNS,"line");
      line.setAttribute("x1","3");line.setAttribute("x2","157");
      line.setAttribute("y1",y);line.setAttribute("y2",y);
      line.setAttribute("vector-effect","non-scaling-stroke");line.classList.add("spark-grid");
      svg.append(line);
    }
    path.setAttribute("vector-effect","non-scaling-stroke");
    svg.append(path);
    box.append(svg);
    const format=new Intl.NumberFormat(locale(),{maximumSignificantDigits:5});
    caption.textContent+=" · "+format.format(low)+(high===low?"":"–"+format.format(high))+(unit?" "+unit:"");
  }
  box.append(caption);
  return box;
}
function expandGraph(tile, opener, theme) {
  const box=document.createElement("dialog");
  box.className="sensor-dialog";
  box.dataset.theme=theme;
  const heading=document.createElement("h2"), summary=document.createElement("p"), close=document.createElement("button");
  heading.id="expanded-sensor-title";heading.textContent=tile.label;
  box.setAttribute("aria-labelledby",heading.id);
  summary.textContent=[tile.value,tile.unit].filter(Boolean).join(" ");
  close.type="button";close.textContent=t("Luk graf","Close chart");close.className="close-graph";
  const header=document.createElement("header");header.append(heading,close);
  const xStart=74,xEnd=605,yStart=28,yEnd=240;
  const svg=document.createElementNS(svgNS,"svg");
  svg.setAttribute("viewBox","0 0 640 290");
  svg.setAttribute("role","img");
  svg.setAttribute("aria-label",t("Sensorgraf med tidsskala og værdiskala","Sensor chart with time and value axes"));
  function node(tag,attrs={},text) {
    const n=document.createElementNS(svgNS,tag);
    for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));
    if(text!==undefined)n.textContent=text;
    svg.append(n);
    return n;
  }
  const numbers=tile.graph.map(p=>p[1]), low=Math.min(...numbers), high=Math.max(...numbers);
  const pad=low===high?Math.max(0.1,Math.abs(low)*0.02):(high-low)*0.05;
  const bottom=low-pad, top=high+pad;
  const y=v=>yEnd-(v-bottom)/(top-bottom)*(yEnd-yStart);
  const x=ratio=>xStart+(xEnd-xStart)*ratio;
  const format=new Intl.NumberFormat(locale(),{maximumSignificantDigits:5});
  const end=Number.isFinite(tile.graphUntil)?tile.graphUntil*1000:null;
  for(let i=0;i<4;i++){
    const ratio=i/3, value=bottom+(top-bottom)*ratio;
    node("line",{x1:xStart,x2:xEnd,y1:y(value),y2:y(value),class:"graph-grid"});
    node("text",{x:xStart-9,y:y(value)+4,"text-anchor":"end",class:"graph-tick"},format.format(value));
    const label=end===null?(i===3?t("Nu","Now"):"−"+(6-i*2)+t(" t"," h")):
      new Date(end-(1-ratio)*21600000).toLocaleTimeString(locale(),{hour:"2-digit",minute:"2-digit"});
    node("text",{x:x(ratio),y:yEnd+23,"text-anchor":"middle",class:"graph-tick"},label);
  }
  node("line",{x1:xStart,x2:xStart,y1:yStart,y2:yEnd,class:"graph-axis"});
  node("line",{x1:xStart,x2:xEnd,y1:yEnd,y2:yEnd,class:"graph-axis"});
  node("text",{x:xStart,y:18,class:"graph-tick"},tile.unit||t("Værdi","Value"));
  node("text",{x:xEnd,y:yEnd+43,"text-anchor":"end",class:"graph-tick"},t("Tid","Time"));
  node("polyline",{points:tile.graph.map(([u,v])=>x(u)+","+y(v)).join(" "),class:"graph-line"});
  box.append(header,summary,svg);
  function cleanup(){box.remove();if(opener.isConnected)opener.focus();}
  close.onclick=()=>typeof box.close==="function"?box.close():cleanup();
  box.addEventListener("close",cleanup,{once:true});
  document.body.append(box);
  if(typeof box.showModal==="function")box.showModal();
  else box.setAttribute("open","");
  close.focus();
}
function valid(payload) {
  return payload && payload.version === 1 && typeof payload.name === "string" && payload.name.length <= 40 &&
    knownTheme(payload.theme) &&
    (payload.clock===undefined || (payload.clock && CLOCK_STYLES.includes(payload.clock.style) &&
      (payload.clock.night_style===undefined || CLOCK_STYLES.includes(payload.clock.night_style)) &&
      (payload.clock.size===undefined || (payload.clock.style==="analog" && CLOCK_SIZES.includes(payload.clock.size))) &&
      (payload.clock.night===undefined || (payload.clock.night &&
        (payload.clock.night.style===undefined || CLOCK_STYLES.includes(payload.clock.night.style)) && CLOCK_TIME.test(payload.clock.night.start) &&
        CLOCK_TIME.test(payload.clock.night.end) && payload.clock.night.start!==payload.clock.night.end &&
        Number.isInteger(payload.clock.night.timeout) && payload.clock.night.timeout>=5 && payload.clock.night.timeout<=120)))) &&
    (payload.schedule === undefined || (Array.isArray(payload.schedule) && payload.schedule.length <= 4 &&
      payload.schedule.every(row => row && /^(?:[01][0-9]|2[0-3]):[0-5][0-9]$/.test(row.at) && knownTheme(row.theme)))) &&
    (payload.layout === undefined || (payload.layout && [0,2,3,4,5,6].includes(payload.layout.columns) && ["compact","normal","spacious"].includes(payload.layout.gap) &&
      (payload.layout.compact_controls===undefined || typeof payload.layout.compact_controls==="boolean") &&
      (payload.layout.button_height===undefined || Number.isInteger(payload.layout.button_height) && payload.layout.button_height>=22 && payload.layout.button_height<=44) &&
      (payload.layout.rows===undefined || Number.isInteger(payload.layout.rows) && payload.layout.rows>=1 && payload.layout.rows<=6))) && Array.isArray(payload.tiles) && payload.tiles.length <= 24 &&
    (payload.sections===undefined || (Array.isArray(payload.sections) && payload.sections.length>0 &&
      payload.sections.length<=10 && payload.sections.every(s=>typeof s==="string"&&s.length>0&&s.length<=24) &&
      new Set(payload.sections).size===payload.sections.length)) &&
    payload.tiles.every(tile => tile && (payload.sections||sections).includes(tile.section) &&
      (tile.tabAlert===undefined || typeof tile.tabAlert==="boolean") &&
      (tile.panelAction===undefined || ["lights_off","night"].includes(tile.panelAction)) &&
      (tile.overview===undefined || (tile.overview && ["lights","openings"].includes(tile.overview.kind) &&
        Array.isArray(tile.overview.items) && tile.overview.items.length<=48 && tile.overview.items.every(item=>
          item && typeof item.name==="string" && item.name.length<=120 && ["on","off","unknown"].includes(item.state)))) &&
      typeof tile.label === "string" && tile.label.length <= 120 &&
      typeof tile.value === "string" && tile.value.length <= 96 &&
      typeof tile.unit === "string" && tile.unit.length <= 24 &&
      (tile.size === undefined || ["wide","full","span3","span4","span5","span6"].includes(tile.size)) &&
      (tile.placement===undefined || validCardPlacement(tile.placement)) &&
      (tile.card_style===undefined || ["outline","tinted","minimal","accent"].includes(tile.card_style)) &&
      (tile.appearance===undefined || (tile.appearance && !Array.isArray(tile.appearance) &&
       Object.entries(tile.appearance).every(([key,n])=>{
         if(key==="rows"&&[.25,.5,.75].includes(n))return true;
         const bounds={rows:[2,6],width:[120,1024],height:[tile.panelAction?30:52,600],text:[12,40],button:[44,100],graph:[48,240]}[key];
         return (key!=="graph"||Array.isArray(tile.graph))&&Array.isArray(bounds)&&Number.isInteger(n)&&n>=bounds[0]&&n<=bounds[1];
       }))) &&
      (tile.lights === undefined || (tile.lights && Array.isArray(tile.lights.on) && tile.lights.on.length <= 48 &&
        tile.lights.on.every(name => typeof name === "string" && name.length <= 120) &&
        Number.isInteger(tile.lights.unknown) && tile.lights.unknown >= 0 && tile.lights.unknown <= 48)) &&
      (tile.icon === undefined || (["bulb","switch","fan","power"].includes(tile.icon) && tile.control === "toggle")) &&
      (tile.control === undefined || ["toggle","press","light_group"].includes(tile.control)) &&
      (tile.level===undefined || (tile.level && (tile.control==="toggle" && ["light","fan"].includes(tile.level.kind) ||
        tile.control==="light_group" && tile.level.kind==="light") &&
        (tile.level.value===null || Number.isInteger(tile.level.value) && tile.level.value>=0 && tile.level.value<=100) &&
        (tile.level.speed_count===undefined || tile.level.kind==="fan" && Number.isInteger(tile.level.speed_count)
          && tile.level.speed_count>=2 && tile.level.speed_count<100))) &&
      (tile.control !== "light_group" || ["on","off","mixed","unknown","unavailable"].includes(tile.groupState)) &&
      (tile.slot === undefined || (Number.isInteger(tile.slot) && tile.slot >= 0 && tile.slot < 24)) &&
      (tile.graphUntil === undefined || (Number.isFinite(tile.graphUntil) && tile.graphUntil > 0 && tile.graphUntil < 8640000000000)) &&
      (tile.graph === undefined || (Array.isArray(tile.graph) && tile.graph.length <= 30 &&
        tile.graph.every(point => Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) && point[0] >= 0 && point[0] <= 1))));
}
function showOverview(tile) {
  const box=document.createElement("dialog"), heading=document.createElement("h2");
  const grid=document.createElement("div"), close=document.createElement("button");
  const labels=tile.overview.kind==="openings"?{on:t("Åben","Open"),off:t("Lukket","Closed"),unknown:t("Intet svar","Unavailable")}:
    {on:t("Tændt","On"),off:t("Slukket","Off"),unknown:t("Intet svar","Unavailable")};
  box.className="sensor-dialog";heading.textContent=tile.label;
  box.setAttribute("aria-label",tile.label);grid.className="overview-detail-grid";
  for(const item of tile.overview.items){
    const card=document.createElement("div"), name=document.createElement("strong"), badge=document.createElement("small");
    card.dataset.state=item.state;name.textContent=item.name;badge.textContent=labels[item.state];
    card.append(name,badge);grid.append(card);
  }
  close.textContent=t("Luk oversigt","Close overview");close.onclick=()=>box.close();
  box.addEventListener("close",()=>box.remove(),{once:true});
  box.append(heading,grid,close);document.body.append(box);box.showModal();
}

function discreteLevel(level) {
  if(level.value===null)return null;
  if(!level.value)return 0;
  // Accept both rounded and truncated reporting (e.g. 66% or 67% for step 2/3).
  return Math.max(1,Math.min(level.speed_count,Math.round(level.value*level.speed_count/100)));
}
const stepText=n=>n===0?t("Slukket","Off"):t("Trin ","Step ")+n;

function editLevel(tile,apply) {
  const box=document.createElement("dialog"), heading=document.createElement("h2"), input=document.createElement("input");
  const field=document.createElement("label"), output=document.createElement("output"), buttons=document.createElement("div");
  const cancel=document.createElement("button"), save=document.createElement("button");
  const label=tile.level.kind==="light"?t("Lysstyrke","Brightness"):t("Hastighed","Speed");
  box.className="sensor-dialog level-dialog";heading.textContent=label+" · "+tile.label;box.setAttribute("aria-label",heading.textContent);
  const count=tile.level.speed_count;
  input.type="range";input.min="0";input.max=String(count||100);input.step="1";
  input.value=String(count?(discreteLevel(tile.level)??Math.ceil(count/2)):(tile.level.value??50));
  input.setAttribute("aria-label",label+(count?t(" i trin"," in steps"):t(" i procent"," in percent")));
  const update=()=>{
    output.textContent=count?stepText(input.valueAsNumber):input.value+" %";
    input.setAttribute("aria-valuetext",output.textContent);
  };input.oninput=update;update();
  field.append(input,output);
  const scope=document.createElement("small");
  scope.textContent=t("Kun lamper i gruppen, der kan dæmpes og svarer. Kontakter ændres ikke.","Only available dimmable lights in the group are adjusted. Switches are not changed.");
  cancel.type=save.type="button";cancel.textContent=t("Annullér","Cancel");save.textContent=t("Anvend","Apply");
  cancel.onclick=()=>box.close();
  save.onclick=async()=>{save.disabled=cancel.disabled=true;const n=input.valueAsNumber;box.close();await apply(tile.slot,count?Math.floor(n*100/count):n);};
  buttons.className="bar";buttons.append(cancel,save);box.append(heading,field);
  if(tile.control==="light_group")box.append(scope);
  box.append(buttons);
  box.addEventListener("close",()=>box.remove(),{once:true});
  document.body.append(box);box.showModal();
}

function setPreviewDragImage(transfer, card, label) {
  if(typeof transfer.setDragImage!=="function")return;
  const ghost=document.createElement("div");
  const width=Math.min(180,Math.max(1,Math.round(card.getBoundingClientRect().width)));
  const colors=getComputedStyle(card);
  ghost.className="preview-drag-image";ghost.textContent=label||t("Kort","Card");
  ghost.setAttribute("aria-hidden","true");ghost.style.width=width+"px";
  ghost.style.backgroundColor=colors.backgroundColor;ghost.style.color=colors.color;
  (card.closest("dialog")||document.body).append(ghost);
  try{transfer.setDragImage(ghost,Math.round(width/2),Math.round(ghost.offsetHeight/2));}
  finally{requestAnimationFrame(()=>ghost.remove());}
}

// Positions are 1-based. Reserve explicit positions first, then pack remaining cards
// without overwriting an occupied cell. A pin that no longer fits rolls into auto layout.
function validCardPlacement(pos) {
  return pos && typeof pos==="object" && Object.keys(pos).length===2 &&
    Number.isInteger(pos.column) && pos.column>=1 && pos.column<=6 &&
    typeof pos.row==="number" && Number.isInteger(pos.row*4) && pos.row>=1 && pos.row<=24;
}
function cardGridSize(tile, columns) {
  const width=tile.size==="full"?columns:tile.size==="wide"?2:Number(tile.size?.match(/^span([3-6])$/)?.[1])||1;
  return {width:Math.min(columns,width),height:tile.appearance?.rows||1};
}
function usesQuarterRows(entries) {
  return entries.some(({tile})=>tile.appearance?.rows<1 ||
    (validCardPlacement(tile.placement) && !Number.isInteger(tile.placement.row)));
}
function intersects(a,b) {
  return a.column < b.column+b.width && b.column < a.column+a.width &&
    a.row < b.row+b.height && b.row < a.row+a.height;
}
export function planCardGrid(entries, columns, ignored) {
  const assigned=new Map(), units=usesQuarterRows(entries)?4:1;
  const fits=rect=>rect.column>=1 && rect.column+rect.width-1<=columns &&
    ![...assigned.values()].some(other=>intersects(rect,other));
  for(const {tile,index} of entries) {
    if(index===ignored || !validCardPlacement(tile.placement))continue;
    const rect={...tile.placement,...cardGridSize(tile,columns)};
    if(fits(rect))assigned.set(index,rect);
  }
  for(const {tile,index} of entries) {
    if(index===ignored || assigned.has(index))continue;
    const size=cardGridSize(tile,columns);
    for(let n=0; n<columns*units*(24+24*6); n++){
      const rect={column:n%columns+1,row:Math.floor(n/columns)/units+1,...size};
      if(fits(rect)){assigned.set(index,rect);break;}
    }
  }
  return assigned;
}
export function canPlaceCard(entries, columns, index, cell, assigned=planCardGrid(entries,columns)) {
  const tile=entries.find(entry=>entry.index===index)?.tile;
  if(!tile || !validCardPlacement(cell))return false;
  const rect={...cell,...cardGridSize(tile,columns)};
  return rect.column+rect.width-1<=columns &&
    ![...assigned].some(([other,otherRect])=>other!==index && intersects(rect,otherRect));
}

export function createPanelRenderer({frame,title,tabs,cards,status,perform,performLevel,performPanel,move,edit,place}) {
  let active, shown, dragged;
  const pending = new Map();
  let previewMinutes;
  function render(payload, minutes) {
    if (!valid(payload)) return false;
    shown = payload;
    if (arguments.length > 1) previewMinutes = minutes;
    frame.dataset.theme = themeAt(payload,previewMinutes);
    title.textContent = payload.name;
    const rows=payload.layout?.rows||0;
    frame.dataset.fixedRows=String(rows>0);
    cards.dataset.rows=String(rows);
    if(rows){
      cards.style.setProperty("--screen-rows",rows);
      cards.style.setProperty("--screen-row-gaps",rows-1);
    }
    cards.dataset.columns = String(payload.layout?.columns || 0);
    cards.dataset.gap = payload.layout?.gap || "normal";
    cards.dataset.compactControls = frame.dataset.compactControls = String(payload.layout?.compact_controls===true);
    frame.style.setProperty("--compact-button-height",(payload.layout?.button_height??28)+"px");
    const visible = (payload.sections||sections).filter(section => payload.tiles.some(tile => tile.section === section));
    if (!visible.includes(active)) active = visible[0];
    tabs.replaceChildren(...visible.map(section => {
      const b = document.createElement("button");
      const label=sectionText(section,!payload.sections);
      b.textContent = label;
      const alerts=payload.tiles.filter(tile=>tile.section===section&&tile.tabAlert).length;
      if(alerts){
        const badge=document.createElement("small");
        badge.className="tab-alert";badge.textContent=String(alerts);badge.setAttribute("aria-hidden","true");
        b.append(badge);
        b.setAttribute("aria-label",label+" · "+alerts+(alerts===1?t(" advarsel"," alert"):t(" advarsler"," alerts")));
      }
      b.setAttribute("aria-pressed", String(section === active));
      b.onclick = () => {active = section; render(payload);};
      return b;
    }));
    const entries=payload.tiles.map((tile,index)=>({tile,index})).filter(({tile})=>tile.section===active);
    const columns=payload.layout?.columns||0;
    const gridEditing=!!(columns && place && edit?.enabled());
    const units=usesQuarterRows(entries)?4:1;
    const positioned=!!(columns && entries.length && (units===4 || gridEditing || entries.some(({tile})=>tile.placement)));
    const gridLine=row=>(row-1)*units+1;
    cards.toggleAttribute("data-quarter-grid",units===4);
    const assigned=positioned?planCardGrid(entries,columns):new Map();
    cards.toggleAttribute("data-positioned-grid",positioned);
    cards.toggleAttribute("data-edit-grid",gridEditing);
    const gridCards=entries.map(({tile,index}) => {
      const card = document.createElement("article"), number = document.createElement("strong");
      card.className = "tile";
      if(move){
        card.draggable=true;card.classList.add("preview-draggable");
        card.ondragstart=event=>{
          if(event.target!==card){event.preventDefault();return;}
          dragged={index,payload};
          event.dataTransfer.setData("text/plain",String(index));event.dataTransfer.effectAllowed="move";
          setPreviewDragImage(event.dataTransfer,card,tile.label);
        };
        function resetDrag(){
          dragged=undefined;
          for(const node of cards.querySelectorAll(".preview-drop"))node.classList.remove("preview-drop");
        }
        card.ondragend=resetDrag;
        card.ondragover=event=>{
          if(dragged?.payload!==payload||dragged.index===index)return;
          event.preventDefault();event.dataTransfer.dropEffect="move";card.classList.add("preview-drop");
        };
        card.ondragleave=event=>{if(!card.contains(event.relatedTarget))card.classList.remove("preview-drop");};
        card.ondrop=event=>{
          if(dragged?.payload!==payload||dragged.index===index)return;
          event.preventDefault();
          if(gridEditing && (tile.placement || payload.tiles[dragged.index]?.placement)){resetDrag();return;}
          const from=dragged.index, bounds=card.getBoundingClientRect();
          resetDrag();
          move(from,index,event.clientX>bounds.left+bounds.width/2 || (card.dataset.size==="full" && event.clientY>bounds.top+bounds.height/2));
        };
      }
      if (tile.size) card.dataset.size = tile.size;
      if (/^span[3-6]$/.test(tile.size||""))card.style.setProperty("--tile-cols",cardGridSize(tile,columns||2).width);
      const rect=assigned.get(index);
      const span=(tile.appearance?.rows||1)*units;
      if(units===4)card.style.setProperty("--grid-height",span);
      if(rect){
        card.dataset.gridTile="";
        card.style.setProperty("--grid-column",rect.column);
        card.style.setProperty("--grid-row",gridLine(rect.row));
        card.style.setProperty("--grid-width",rect.width);
        card.style.setProperty("--grid-height",span);
      }
      if (tile.card_style) card.dataset.cardStyle = tile.card_style;
      if (tile.appearance?.rows) card.dataset.cardRows = String(tile.appearance.rows);
      if(tile.appearance?.rows<1)card.dataset.shortCard="";
      for(const [key,n] of Object.entries(tile.appearance||{}))if(key!=="rows")card.style.setProperty("--tile-"+key,n+"px");
      const names = {unavailable:t("Ikke tilgængelig","Unavailable"),unknown:t("Ukendt","Unknown"),on:t("Tændt","On"),off:t("Slukket","Off")};
      number.textContent = Object.prototype.hasOwnProperty.call(names,tile.value) ? names[tile.value] : [tile.value,tile.unit].filter(Boolean).join(" ");
      const hasIcon = !!tile.icon || tile.control==="light_group";
      const info = hasIcon ? document.createElement("div") : card;
      if (hasIcon) {
        card.classList.add("light-tile");
        info.className = "light-info";
        card.append(info);
      }
      if(tile.panelAction){
        const button=document.createElement("button");
        const night=tile.panelAction==="night";
        const label=tile.label.trim()||(night?t("Godnat","Goodnight"):t("Sluk alt","Turn off all"));
        const icon=document.createElement("span"), text=document.createElement("span");
        button.className="tile-action panel-action screen-action";
        button.title=label;
        icon.textContent=night?"☾":"⏻";icon.className="screen-action-icon";icon.setAttribute("aria-hidden","true");
        text.textContent=label;text.className="screen-action-label";
        button.append(icon,text);
        const names=tile.panelAction==="night"?payload.night?.names:payload.lightsOff;
        button.disabled=!performPanel||!Array.isArray(names)||(!names.length&&!(tile.panelAction==="night"&&payload.night?.mode==="notice"));
        card.dataset.panelAction=tile.panelAction;
        if(tile.appearance?.rows<1 || tile.appearance?.height && tile.appearance.height<52 && !tile.appearance.rows)card.dataset.slimAction="";
        if(edit?.enabled()){
          button.disabled=false;
          button.setAttribute("aria-label",t("Redigér ","Edit ")+label);
          card.dataset.editIndex=String(index);
          card.setAttribute("aria-label",t("Redigér ","Edit ")+label);
          button.onclick=event=>{event.stopPropagation();edit.open(index);};
          card.onclick=()=>edit.open(index);
        }else button.onclick=()=>performPanel(tile.panelAction);
        card.append(button);
        return card;
      }
      info.append(tile.label);
      if (tile.control !== "press") info.append(number);
      if (tile.control === "light_group") {
        const button=document.createElement("button"), isOn=tile.groupState==="on";
        const action=isOn?"turn_off":"turn_on", label=isOn?t("Sluk","Turn off"):t("Tænd","Turn on");
        button.className="tile-action light-action";
        button.dataset.lit=String(isOn);
        button.dataset.mixed=String(tile.groupState==="mixed");
        button.setAttribute("aria-label",label+" "+tile.label);
        button.setAttribute("aria-pressed",tile.groupState==="mixed"?"mixed":String(isOn));
        button.replaceChildren(toggleIcon("bulb",isOn));
        button.disabled=!perform || tile.slot===undefined || pending.has(tile.slot) || tile.groupState==="unavailable";
        if(pending.has(tile.slot)){
          const hint=document.createElement("small");
          hint.setAttribute("role","status");hint.textContent=pending.get(tile.slot);
          info.append(hint);
        }
        button.onclick=async()=>{
          if(button.disabled || pending.has(tile.slot))return;
          pending.set(tile.slot,isOn?t("Slukker…","Turning off…"):t("Tænder…","Turning on…"));
          render(shown);
          try{ await perform(tile.slot,action,true); }
          finally{pending.delete(tile.slot);if(shown)render(shown);}
        };
        card.append(button);
      } else if (tile.control) {
        const button = document.createElement("button");
        button.className = "tile-action";
        const isOn = tile.value === "on", isToggle = tile.control === "toggle";
        if (isToggle) button.setAttribute("aria-pressed", String(isOn));
        button.textContent = isToggle ? (isOn ? t("Sluk","Turn off") : t("Tænd","Turn on")) : t("Tryk","Press");
        button.setAttribute("aria-label",button.textContent+" "+tile.label);
        if (hasIcon) {
          button.classList.add("light-action");
          button.dataset.lit = String(isOn);
          button.dataset.icon = tile.icon;
          button.replaceChildren(toggleIcon(tile.icon,isOn));
        }
        const stateOk = isToggle ? ["on","off"].includes(tile.value) : tile.value !== "unavailable";
        button.disabled = !perform || tile.slot === undefined || !stateOk || pending.has(tile.slot);
        if (pending.has(tile.slot)) {
          const message = document.createElement("small");
          message.className = "control-hint";
          message.setAttribute("role","status");
          message.textContent = pending.get(tile.slot);
          info.append(message);
        }
        button.onclick = async () => {
          if (button.disabled || pending.has(tile.slot)) return;
          pending.set(tile.slot, isToggle ? (isOn ? t("Slukker…","Turning off…") : t("Tænder…","Turning on…")) : t("Sender…","Sending…"));
          render(shown);
          try { await perform(tile.slot, isToggle ? (isOn ? "turn_off" : "turn_on") : "press"); }
          finally { pending.delete(tile.slot); if (shown) render(shown); }
        };
        card.append(button);
        if (!stateOk && tile.slot !== undefined) {
          const unavailable=document.createElement("small");
          unavailable.className = "control-hint";
          unavailable.textContent = t("Enheden svarer ikke i Home Assistant.","The device is not responding in Home Assistant.");
          info.append(unavailable);
        }
      }
      if (tile.lights) {
        card.classList.add("lights-card");
        if (tile.lights.on.length) {
          const names=document.createElement("ul");
          names.setAttribute("aria-label",t("Lys der er tændt","Lights left on"));
          for (const name of tile.lights.on) {
            const row=document.createElement("li");row.textContent=name;names.append(row);
          }
          card.append(names);
        }
        if (tile.lights.unknown) {
          const warning=document.createElement("small");
          warning.textContent=tile.lights.unknown+t(" uden forbindelse"," unavailable");
          card.append(warning);
        }
      }
      if(tile.level){
        const button=document.createElement("button");
        button.className="tile-action level-button";
        const label=tile.level.kind==="light"?t("Lysstyrke","Brightness"):t("Hastighed","Speed");
        button.textContent=tile.level.value===null?label:tile.level.speed_count?stepText(discreteLevel(tile.level)):tile.level.value+" %";
        button.setAttribute("aria-label",t("Indstil ","Set ")+label.toLocaleLowerCase(locale())+" for "+tile.label);
        button.disabled=!performLevel||tile.slot===undefined;
        button.onclick=()=>editLevel(tile,performLevel);
        info.append(button);
      }
      if (tile.overview?.items.length) {
        const expand=document.createElement("button");
        expand.className="tile-action overview-details";expand.textContent=t("Se detaljer","View details");
        expand.setAttribute("aria-label",t("Se detaljer for ","View details for ")+tile.label);
        expand.onclick=()=>showOverview(tile);card.append(expand);
      }
      if (tile.graph) {
        card.classList.add("graph-card");
        card.append(graph(tile.graph,tile.unit));
        if (tile.graph.length > 1) {
          const expand=document.createElement("button");
          expand.type="button";expand.className="expand-graph";expand.textContent=t("Forstør graf","Expand chart");
          expand.setAttribute("aria-label",t("Forstør graf for ","Expand chart for ")+tile.label);
          expand.onclick=()=>expandGraph(tile,expand,frame.dataset.theme);
          card.append(expand);
        }
      }
      if(edit?.enabled()){
        const button=document.createElement("button"), name=t("Redigér ","Edit ")+tile.label;
        card.dataset.editIndex=String(index);
        card.setAttribute("aria-label",name);
        button.type="button";button.className="visual-edit-chip";
        button.textContent=t("✎ Redigér","✎ Edit");
        button.setAttribute("aria-label",name);
        button.onclick=event=>{event.stopPropagation();edit.open(index);};
        card.append(button);
        card.onclick=event=>{if(!event.target.closest("button,a,input,select"))edit.open(index);};
      }
      return card;
    });
    const cells=[];
    if(gridEditing && entries.length) {
      const bottom=Math.max(1,...[...assigned.values()].map(rect=>rect.row+rect.height));
      const limit=Math.min(24,Math.max(payload.layout.rows||3,Math.floor(bottom)));
      for(let row=1;row<=limit;row+=1/units)for(let column=1;column<=columns;column++){
        if([...assigned.values()].some(rect=>intersects({row,column,width:1,height:1/units},rect)))continue;
        const cell=document.createElement("span"), coords={row,column};
        cell.className="visual-grid-cell";
        cell.dataset.gridCell=row+":"+column;
        cell.setAttribute("aria-hidden","true");
        cell.style.gridArea=gridLine(row)+" / "+column;
        cell.ondragover=event=>{
          if(dragged?.payload!==payload || !canPlaceCard(entries,columns,dragged.index,coords,assigned))return;
          event.preventDefault();event.dataTransfer.dropEffect="move";cell.classList.add("preview-drop");
        };
        cell.ondragleave=()=>cell.classList.remove("preview-drop");
        cell.ondrop=event=>{
          if(dragged?.payload!==payload || !canPlaceCard(entries,columns,dragged.index,coords,assigned))return;
          event.preventDefault();
          const from=dragged.index;dragged=undefined;
          cell.classList.remove("preview-drop");place(from,coords);
        };
        cells.push(cell);
      }
    }
    cards.replaceChildren(...gridCards,...cells);
    const controls = payload.tiles.filter(t=>t.control);
    status.textContent = !cards.children.length ? t("Ingen felter på panelet endnu.","There are no cards on this panel yet.") :
      controls.length && !controls.some(t=>t.slot !== undefined) ?
      (perform ? t("Kun visning. Start en ny Cast-session med «Tillad betjening fra denne skærm».","View only. Start a new Cast session with “Allow controls from this screen”.") :
        t("Forhåndsvisning. Knapper virker først på en skærm med betjening slået til.","Preview only. Buttons work on a screen with controls enabled.")) : "";
    return true;
  }
  render.refresh = () => { if(shown)render(shown); };
  render.selectSection = section => { active=section; if(shown)render(shown); };
  render.clear = () => { shown = null; active = undefined; };
  return render;
}
