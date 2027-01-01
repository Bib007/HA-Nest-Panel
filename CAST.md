# Nest Panel: local screens and DashCast

Use **Settings** to configure casting and the **Panel builder** to choose what the screen shows. English is the default app language; Danish is optional.

1. Enable `lan_display` in the app's Home Assistant configuration. Under **Network**, assign a host port to `8100/tcp`. Save and restart the app.
2. Open **Nest Panel → Settings**. Enter Home Assistant's private IPv4 address and the chosen host port. Save, then open the screen-port test in a new tab. If it does not respond, check the address and port before trying to cast.
3. Select a saved panel. Create a screen link and open it in a new tab to test the actual panel on your local network.
4. For Nest Hub, use the app's screen discovery, choose an available screen, then cast the panel. Install [Home Assistant's Google Cast integration](https://www.home-assistant.io/integrations/cast/) and [DashCast](https://github.com/AlexxIT/DashCast). No Google Cast developer registration or custom receiver is needed for this route.

## If Nest Hub only shows the DashCast logo or does not respond to touch

- Try the local screen link on a phone on the same trusted network. If it does not open there either, verify the local address and port.
- If the link works in a browser, end the old DashCast session. In **Settings**, choose to open the page directly on the screen before casting again. This uses DashCast's alternate display mode. It is also worth trying when the panel shows up but touches do not work.
- A chime only means that the receiver started. The app reports separately whether the screen reached the page, loaded the panel data, and confirmed the display.
- Automatic reconnection is opt-in. It respects the configured quiet hours and does not take over a screen showing another app. A separate opt-in lets Nest Panel close a stalled receiver it recognizes as DashCast.

You can close the builder once the panel is showing. **Close screen link** revokes access and clears the display on its next update. To end the Cast session itself, use Google Home. A screen link expires after 24 hours, after an app restart, or if you edit or delete the panel. A new link for the same panel replaces the old one.

Local screen links use unencrypted HTTP. Do not expose them with port forwarding or a public proxy, share them, or show sensitive values. Use a trusted local network. Administration stays behind Home Assistant Ingress. Browser tests do not verify operation on your physical Nest Hub.

## Control devices from a screen

1. In the **Panel builder**, choose a toggle card for a light, switch, fan, or input boolean, or a push button card for a button or input button. Save the panel.
2. In **Settings**, select that panel and screen and choose to allow controls before casting. The current browser remembers the Cast choice for this panel and screen. For an ordinary screen link, allow controls when creating that link. A link without permission is read-only.
3. Revoke access by closing the screen link. Create a new link after the current link expires, after restarting the app, or after editing the panel.

A push button card may trigger a Home Assistant automation. Grant access only to controls you want available from that screen. The link cannot administer Home Assistant or control devices that are not configured on its panel.
