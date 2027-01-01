<p align="center"><img src="nest_panel/logo.png" width="360" alt="Nest Panel"></p>

# Nest Panel for Home Assistant

[Buy me a coffee](https://buymeacoffee.com/bib_007)

Build one touch-friendly panel per room or screen. Display it on Google Nest Hub via DashCast or in a browser on your local network. Your existing Home Assistant dashboards stay unchanged.

[![Add Nest Panel in Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FBib007%2FHA-Nest-Panel)
[Open the separate beta repository](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FBib007%2FHA-Nest-Panel%23preview)

## Demo

https://github.com/user-attachments/assets/a9db8b6f-0af1-488f-a88f-7a41b951512a

[Open the 27-second demo in your browser](https://github.com/user-attachments/assets/a9db8b6f-0af1-488f-a88f-7a41b951512a) · Real app UI with sample data.



## Install and cast

1. **Home Assistant Apps:** Add the repository above and install **Nest Panel**. For the preview, add the beta repository instead and choose **Nest Panel Beta**. The Home Assistant Marketplace is for integrations, dashboards, themes and templates; it does not install Supervisor apps.
2. **Panel builder:** Create a panel, find entities, choose tabs, and preview before saving. Choose **Settings** to configure your local screen address, screen port and Cast target.
3. **DashCast (only for Nest Hub):** Install the [DashCast integration](https://my.home-assistant.io/redirect/hacs_repository/?owner=AlexxIT&repository=DashCast&category=integration) through Marketplace or HACS, then add it under **Settings → Devices & services**. It is not required for a normal browser. No custom Google Cast receiver registration is needed.
4. **Privacy:** Administration stays behind Home Assistant Ingress. Local screen links are opt-in and should stay on a trusted LAN. Grant device control only on the intended screen.

## What you can do

- Customize tabs, card sizes, rows and columns, and rearrange cards in the live builder preview.
- Show a separate night clock, sensor history charts, light groups, or a window and door overview.
- Control selected devices and add **Turn off all** or **Goodnight** to a panel. Enable controls only on a trusted screen.
- Use the app in English by default, or select Danish from **Language** in the app header. Your Home Assistant entity names stay as they are.

[App guide](nest_panel/DOCS.md) · [Detailed Cast setup](CAST.md) · [Experimental Cast development](CAST-EXPERIMENTAL.md) · [Changelog](nest_panel/CHANGELOG.md) · [Issues](https://github.com/Bib007/HA-Nest-Panel/issues)
