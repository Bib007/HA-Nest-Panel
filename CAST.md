# Experimental receiver

This branch includes a synthetic browser sender and a read-only custom [Google Cast Web Receiver](https://developers.google.com/cast/docs/web_receiver). It is not registered, hosted, or tested on a physical Nest Hub. The Home Assistant app has no Cast button in this candidate and does not open a display port.

For a future compatibility test, host only `cast.html`, `cast.js`, `display.js`, `panel.css`, `sender.html` and `sender.js` as static files. Do not copy the Home Assistant server, the builder or data, or any Home Assistant URLs or credentials. The [Google registration flow](https://developers.google.com/cast/docs/registration) requires a registered receiver and test device; published receiver URLs require HTTPS. The admin service does **not** serve `cast.html` so the Cast SDK never runs on the authenticated admin page.

- Open the synthetic `sender.html` over HTTPS in a Cast-enabled desktop browser. Enter the registered Receiver ID and explicitly choose the verified screen. A success message requires an acknowledgement from the receiver. This sender never reads Home Assistant.
- Namespace: `urn:x-cast:dk.hanestpanel.display`. Payload is the version 1 read-only display model: `version`, `name`, `theme`, `tiles`. Each tile carries only a label, section, display value and unit.
- The receiver accepts valid snapshots from its active sender only. It never requests the Home Assistant API, sends device controls, or accepts credentials. On a sender disconnect it removes the displayed cards.
- Use only fictional data for the first physical test. For actual use, let an administrator explicitly select the panels and approved display data sent to the device.
- A future reconnect worker must not launch over an active or unknown receiver and should use bounded retries. No watchdog is included here.
