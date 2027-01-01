export const language = () => typeof document !== "undefined" && document.documentElement?.lang === "da" ? "da" : "en";
export const locale = () => language() === "da" ? "da-DK" : "en-GB";
export const t = (da, en) => language() === "da" ? da : en;

const standardText = Object.freeze({Hjem:"Home",Lys:"Lights",Klima:"Climate",Energi:"Energy",Musik:"Music",Mere:"More"});
export function systemText(value) {
  return language() === "en" && Object.prototype.hasOwnProperty.call(standardText,value) ? standardText[value] : value;
}

function languageMenu() {
  const nav = document.querySelector(".app-nav");
  if (!nav || nav.querySelector(".app-language")) return;
  const label = document.createElement("label"), select = document.createElement("select"), status = document.createElement("span");
  label.className = "app-language";
  const caption = t("Sprog","Language");
  select.setAttribute("aria-label",caption);
  label.append(caption, select, status);
  select.append(new Option("English","en"), new Option("Dansk","da"));
  select.value = language();
  status.setAttribute("role","status");
  select.onchange = async () => {
    const next = select.value;
    select.disabled = true; status.textContent = "";
    try {
      const session = await fetch("api/config",{cache:"no-store"});
      if (!session.ok) throw new Error();
      const {csrf} = await session.json();
      const response = await fetch("api/language",{method:"POST",cache:"no-store",
        headers:{"Content-Type":"application/json","X-Panel-CSRF":csrf},body:JSON.stringify({language:next})});
      if(!response.ok) throw new Error();
      location.reload();
    } catch {
      select.value = language(); select.disabled = false;
      status.textContent = t("Sproget kunne ikke gemmes.","Could not save the language.");
    }
  };
  nav.append(label);
}
if (typeof document !== "undefined" && document.querySelector) {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded",languageMenu,{once:true});
  else languageMenu();
}
