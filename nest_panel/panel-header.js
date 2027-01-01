import {locale,t} from "./i18n.js";

const formats={
  numeric:{day:"2-digit",month:"2-digit",year:"numeric"},
  short:{day:"numeric",month:"short"},
  long:{weekday:"long",day:"numeric",month:"long"},
  weekday:{weekday:"long"}
};
const formatters=new Map();
const localISO=now=>[now.getFullYear(),now.getMonth()+1,now.getDate()].map((n,i)=>String(n).padStart(i?2:4,"0")).join("-");
function dateText(now,style){
  if(style==="iso")return localISO(now);
  if(!Object.prototype.hasOwnProperty.call(formats,style))return "";
  const key=locale()+":"+style;
  if(!formatters.has(key))formatters.set(key,new Intl.DateTimeFormat(locale(),formats[style]));
  return formatters.get(key).format(now);
}

export function paintPanelHeader(clock,title,now,config){
  const header=clock.parentElement;
  let meta=header.querySelector(".panel-header-meta");
  if(config&&!meta){
    meta=document.createElement("div");
    meta.className="panel-header-meta";
    const date=document.createElement("time"), note=document.createElement("span");
    note.className="panel-header-note";
    meta.append(date,note);header.append(meta);
  }
  if(!config){
    delete header.dataset.clockPosition;title.hidden=false;clock.hidden=false;
    if(meta)meta.hidden=true;
    return;
  }
  header.dataset.clockPosition=config.clock||"left";
  title.hidden=config.title===false;
  clock.hidden=config.clock==="hidden";
  const [date,note]=meta.children, value=dateText(now,config.date);
  date.hidden=!value;
  if(value){
    const stamp=localISO(now);
    if(date.dateTime!==stamp)date.dateTime=stamp;
    if(date.textContent!==value)date.textContent=value;
  }
  note.hidden=!config.note;
  if(note.textContent!==(config.note||""))note.textContent=config.note||"";
  meta.hidden=date.hidden&&note.hidden;
}

export function mountHeaderFields(after,read,write){
  const box=document.createElement("fieldset");
  box.className="panel-header-fields";
  const title=document.createElement("legend");
  title.textContent=t("Toplinje","Top bar");
  box.append(title);after.after(box);
  const control=(name,element)=>{
    const label=document.createElement("label");
    element.setAttribute("aria-label",name);label.append(name,element);box.append(label);return element;
  };
  const select=(name,options)=>{
    const el=control(name,document.createElement("select"));
    el.replaceChildren(...options.map(([value,da,en])=>new Option(t(da,en),value)));
    return el;
  };
  const clock=select(t("Placering af ur","Clock position"),[
    ["left","Venstre","Left"],["center","Midten","Centre"],["right","Højre","Right"],["hidden","Skjul","Hide"]
  ]);
  const date=select(t("Dato i toplinjen","Top bar date"),[
    ["","Ingen dato","No date"],["numeric","Dato med tal","Numeric date"],["short","Dag og måned","Day and month"],
    ["long","Ugedag, dag og måned","Weekday, day and month"],["weekday","Kun ugedag","Weekday only"],["iso","ÅÅÅÅ-MM-DD","YYYY-MM-DD"]
  ]);
  const note=control(t("Ekstra tekst i toplinjen","Extra text in top bar"),document.createElement("input"));
  note.maxLength=32;note.placeholder=t("Fx Soveværelse","e.g. Bedroom");
  const show=control(t("Vis titel i toplinjen","Show title in top bar"),document.createElement("input"));
  show.type="checkbox";
  show.parentElement.className="inline";
  function save(){
    const clean=note.value.trim();
    const next={...(clock.value!=="left"?{clock:clock.value}:{}),...(date.value?{date:date.value}:{}),...(clean?{note:clean}:{}),...(!show.checked?{title:false}:{})};
    write(Object.keys(next).length?next:undefined);
  }
  clock.onchange=date.onchange=show.onchange=save;
  note.oninput=save;
  return disabled=>{
    const config=read();
    box.disabled=disabled;
    clock.value=config?.clock||"left";
    date.value=config?.date||"";
    if(document.activeElement!==note)note.value=config?.note||"";
    show.checked=config?.title!==false;
  };
}
