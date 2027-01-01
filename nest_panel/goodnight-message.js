import {t} from "./i18n.js";

// Shared message for the editor sample and the live panel, with no control actions.
export function createGoodnightMessage(text,{preview=false}={}){
  const card=document.createElement("section"), moon=document.createElement("span");
  const heading=document.createElement(preview?"h4":"h2"), greeting=document.createElement("p");
  card.className="goodnight-message-card";
  moon.className="goodnight-message-moon";moon.setAttribute("aria-hidden","true");moon.textContent="☾";
  heading.textContent=t("Godnat","Goodnight");
  greeting.className="goodnight-message-text";greeting.textContent=text;
  card.append(moon,heading,greeting);
  return card;
}
