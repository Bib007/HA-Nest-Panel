import {render} from "./display.js";
const status = document.getElementById("status");
status.textContent = "Venter på en afsender…";
const namespace = "urn:x-cast:dk.hanestpanel.display";
if (window.cast?.framework) {
  const context = cast.framework.CastReceiverContext.getInstance();
  const options = new cast.framework.CastReceiverOptions();
  options.customNamespaces = {[namespace]:cast.framework.system.MessageType.JSON};
  let activeSender = null;
  context.addCustomMessageListener(namespace, event => {
    if (!event.senderId || (activeSender && event.senderId !== activeSender)) return;
    if (render(event.data)) {
      activeSender = event.senderId;
      context.sendCustomMessage(namespace, event.senderId, {version:1, rendered:true});
    }
  });
  context.addEventListener(cast.framework.system.EventType.SENDER_DISCONNECTED, event => {
    if (event.senderId !== activeSender) return;
    activeSender = null;
    document.getElementById("title").textContent = "Nest Panel";
    document.getElementById("cards").replaceChildren();
    document.getElementById("tabs").replaceChildren();
    status.textContent = "Venter på en afsender…";
  });
  context.start(options);
} else status.textContent = "Denne side startes af en Google Cast-modtager.";
