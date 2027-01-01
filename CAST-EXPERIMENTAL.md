# Experimental custom Google Cast receiver

This is a developer experiment, not the production Nest Panel casting route. For normal use, follow the [DashCast guide](CAST.md). The regular app does not require Google Cast developer registration.

## Test the standalone sender and receiver

1. Host only `cast_receiver/` as static HTTPS files on a host you trust. It does not contain Home Assistant credentials, house data, or a Home Assistant API.
2. Register `cast.html` as a **Custom Receiver** in the [Google Cast Developer Console](https://developers.google.com/cast/docs/registration) and register your test screen. Keep the Receiver ID. No pre-registered receiver is provided, and this experiment has not been verified on physical hardware.
3. Open `sender.html` over HTTPS in a desktop browser that supports Google Cast. Enter the Receiver ID, then select the test screen. The standalone demo uses fictional values.
4. Stop sending updates from the sender page or close the Cast session in the browser's Cast menu.

An authorized experimental live sender can forward only the selected panel's display data. It does not send Home Assistant credentials, access tokens, Ingress paths, or entity IDs. Do not share sensitive values. The experimental receiver is read-only, does not reconnect automatically, and does not expose a Home Assistant API.

The receiver acknowledges displayed data and clears it when the sender disconnects or after 45 seconds without a valid update. The sender does not start casting automatically.
