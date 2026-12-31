import {render} from "./display.js";
const status = document.getElementById("status");
status.textContent = "Venter på en afsender…";
const namespace = "urn:x-cast:dk.hanestpanel.display";
if (window.cast?.framework) {
  const context = cast.framework.CastReceiverContext.getInstance();
  const options = new cast.framework.CastReceiverOptions();
  options.customNamespaces = {[namespace]:cast.framework.system.MessageType.JSON};
  let activeSender = null, expiry;
  function clearScreen() {
    clearTimeout(expiry);
    activeSender = null;
    document.getElementById("title").textContent = "Nest Panel";
    document.getElementById("cards").replaceChildren();
    document.getElementById("tabs").replaceChildren();
    status.textContent = "Venter på en afsender…";
  }
  context.addCustomMessageListener(namespace, event => {
    if (!event.senderId || (activeSender && event.senderId !== activeSender)) return;
    const {id, panel} = event.data || {};
    if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id)) return;
    if (render(panel)) {
      activeSender = event.senderId;
      clearTimeout(expiry);
      expiry = setTimeout(clearScreen,45000);
      context.sendCustomMessage(namespace, event.senderId, {version:1, rendered:true, id});
    }
  });
  context.addEventListener(cast.framework.system.EventType.SENDER_DISCONNECTED, event => {
    if (event.senderId !== activeSender) return;
    clearScreen();
  });
  context.start(options);
} else status.textContent = "Denne side startes af en Google Cast-modtager.";
