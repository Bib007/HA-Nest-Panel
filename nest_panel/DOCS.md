# Nest Panel

Open **Nest Panel** in the Home Assistant sidebar. If it does not appear there, enable the sidebar shortcut from the app's Info page. The stable app uses English by default. You can select Danish in the app settings. The separate `#preview` repository is for beta versions.

Nest Panel does not edit your Home Assistant dashboards. Existing saved panels and entity names stay unchanged when you open the app.

## Build a panel

- Create one panel per room or screen. Use **Add a card on the panel** in the preview, filter by card type, then search for a device. Add it to the current tab and give it a display name if you want. Edit one tab at a time in the builder. The same entity can appear on multiple tabs.
- Set card rows and columns independently under **Screen layout**. A fixed number of rows fits the screen height; extra cards scroll inside the panel. Compact controls can be set to **22–44 px** without changing regular mode.
- The builder previews the **1024 × 600** Nest layout at a scale that fits the browser. Move cards within a tab by dragging in the preview or using the arrows in the numbered card list. Expand a card to edit it, or collapse it to see the list.
- Set card width, minimum height, text size, or button size. Blank fields use the defaults, and a card cannot exceed the screen width. Graph cards also have an adjustable graph height.
- For compact controls, choose **¼, ½ or ¾ row** under the card's **Size and text** settings. Four quarter-height buttons, or two half-height buttons, can stack in one regular slot. With fixed columns, drag them into the smaller slots or set the row in quarter increments (for example 1, 1.25, 1.5, 1.75).
- Choose a theme or up to four daily theme changes, based on the screen's local time.
- Set different clock styles for the normal screen and the night screen. With night mode enabled, the screen shows only the clock during the chosen hours. Tap the screen to see the panel. The countdown shows when it will return to the clock.
- Sensor graphs use the last six hours of recorded values. Open a graph for timestamps, values, and units. If there are too few samples, the card still shows the current value.
- Use the light overview to track up to 48 lights and see which are on or unavailable. Window and door overviews report open and unavailable contacts separately. Open either overview for details, or enable an alert badge on its tab.
- Use a light group to control selected lights and switches as one card. Adjust brightness for supported lights in the group without changing switches. Home Assistant light-group helpers are also searchable as individual light entities. General `group.*` entities containing mixed devices are not treated as lights.

## Screen settings, Cast, and controls

After saving in the builder, choose **Show on screen**, then **Open in browser** or **Cast to Nest Hub**. Local screen access is off by default: enable it in the app’s Home Assistant configuration. If needed, enter the local IPv4 address and screen port once under **Local connection**. Cast finds available screens automatically when selected. The optional sound, reconnection and restart controls are under **Advanced**. For a browser link, DashCast is not needed. See the [DashCast setup guide](https://github.com/Bib007/HA-Nest-Panel/blob/main/CAST.md). The [earlier beta guide](https://github.com/Bib007/HA-Nest-Panel/blob/beta/toggle-style/CAST.md) is retained for reference.

Controls require a link explicitly permitted to control the panel. Supported lights and fans may also show a level slider. The current browser remembers Cast control permission for each panel and screen. For ordinary browser links, choose that permission separately when creating each link.

If a known old DashCast receiver is still open, you can choose to close it before casting the panel. The app does not close another active app. Optional automatic reconnection requires a confirmed display and respects quiet hours. A separate choice allows recovery of a recognized stalled DashCast receiver. Check the reconnect status under **Settings**. After restarting the app, start Cast again.

Optionally reduce the screen's volume while the panel opens. On an available screen that reports its volume and is not muted, Nest Panel briefly lowers it to 5%, then restores the previous volume if it has not changed in the meantime. Check the device's volume if restoration cannot be confirmed.

### Restart Cast from Home Assistant

Create a **Button** helper under **Settings → Devices & services → Helpers** in Home Assistant. In Nest Panel, select the panel and screen, then select that helper under the option to restart from Home Assistant. Start Cast. Once the screen has confirmed the first display, the app checks for button presses about every 15 seconds. The helper is attached to one Cast session. Start Cast again after an app restart. A busy screen showing another app, a revoked or expired link, and quiet hours are respected. Presses made during quiet hours are not replayed later.

### Lights off and Goodnight

Choose the lights for **Lights off** in the builder. **Goodnight** can turn off lights, run an existing automation when its conditions are met, or show a message without running an action. Its confirmation lists open selected windows and doors, not the lights that will be switched off. You can also show a message and use a temporary theme.

Both buttons include an icon and text. Place either action on a tab to move it from the bottom of the screen to a card. Removing the action card restores the bottom button. The same confirmation and control permissions apply in either location.

## Copy, export, and legacy settings

- **Copy a panel:** Copies the layout, cards, and theme schedule. It does not inherit screen links or separate Lights off and Goodnight settings.
- **Export or import a panel:** Copy the exported configuration text and paste it into a compatible installation. The same entities must exist there. An import creates a new draft that you can save. It does not carry over screen access, Lights off, or Goodnight. Stable 0.10.2 did not support importing.
- **Legacy setup:** The original panel setup is available under **Settings**. Its old control key is separate from local screen links.
