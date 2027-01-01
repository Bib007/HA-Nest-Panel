<p align="center"><img src="nest_panel/logo.png" width="360" alt="Nest Panel"></p>

# Nest Panel Beta for Home Assistant

> **Preview channel: 0.12.0-beta.1.** Install **Nest Panel Beta** using the beta repository link below. [Go to the stable channel](https://github.com/Bib007/HA-Nest-Panel).

[Buy me a coffee](https://buymeacoffee.com/bib_007)

Build one touch-friendly panel per room or screen. Display it on Google Nest Hub via DashCast or in a browser on your local network. Your existing Home Assistant dashboards stay unchanged.

[Share feedback, suggest a feature, or report a bug](#feedback-and-feature-requests)

[![Add Nest Panel in Home Assistant](https://my.home-assistant.io/badges/supervisor_add_addon_repository.svg)](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FBib007%2FHA-Nest-Panel)
[Open the separate beta repository](https://my.home-assistant.io/redirect/supervisor_add_addon_repository/?repository_url=https%3A%2F%2Fgithub.com%2FBib007%2FHA-Nest-Panel%23preview)

## Install and cast

**Start here: three steps on Home Assistant OS.**

1. **Install.** Use the **Add Nest Panel in Home Assistant** button above to add the app repository. Install and start **Nest Panel**, then open its web UI. The separate beta repository is optional.
2. **Build your first panel.** In **Panel builder**, create a panel, add one light or sensor, check the preview and save. In **Settings**, enter Home Assistant’s local IPv4 address and screen port. Generate a screen link for your saved panel and open it on a phone or computer on the same network. **Browser-only? You’re done. DashCast is not needed.**
3. **Cast to a Nest Hub.** Set up Home Assistant’s Google Cast integration and [DashCast](https://my.home-assistant.io/redirect/hacs_repository/?owner=AlexxIT&repository=DashCast&category=integration). In Nest Panel’s **Settings**, load the available screens, choose your Nest Hub and cast the saved panel. No custom Google Cast receiver registration is needed.

Keep screen links on a trusted local network. Administration stays behind Home Assistant Ingress. Enable device controls only on screens you trust. See the [full setup guide](CAST.md) for details.

## Demo

https://github.com/user-attachments/assets/a9db8b6f-0af1-488f-a88f-7a41b951512a

[Open the 27-second demo in your browser](https://github.com/user-attachments/assets/a9db8b6f-0af1-488f-a88f-7a41b951512a) · Real app UI with sample data.

## Troubleshooting

- **The Nest Hub only shows “DASHCAST”.** Open a fresh screen link on a phone on the same network. If it fails there too, check the local IP address and screen port. If it works, end the old cast session, select the option to open the page directly on the screen in Nest Panel’s **Settings**, and cast again. A chime alone does not mean the panel loaded.
- **Light buttons are grey or don’t react.** Check that the light has a control card in the builder. Enable screen controls for the selected panel and screen before casting, then recast. In a browser, generate a screen link with controls enabled. If the panel displays but touches still don’t work on Nest Hub, try opening the page directly on the screen as above.
- **Still stuck?** See [what to include in a bug report](#feedback-and-feature-requests).

## Feedback and feature requests

Tried Nest Panel? I’d love to hear what worked, what was confusing, or what you wish it could do. **You don’t need to find a bug to open an issue.** Ideas for new cards, panel layouts or a smoother setup are welcome.

[Browse existing issues](https://github.com/Bib007/HA-Nest-Panel/issues) or choose **New issue** to share something new. For a casting or touch bug, include your Nest Hub model, your Nest Panel version, what you expected, and whether the local screen link works in a browser. Please leave out private screen links, tokens and local addresses.

## What you can do

- Customize tabs, card sizes, rows and columns, and rearrange cards in the live builder preview.
- Show a separate night clock, sensor history charts, light groups, or a window and door overview.
- Control selected devices and add **Turn off all** or **Goodnight** to a panel. Enable controls only on a trusted screen.
- Use the app in English by default, or select Danish from **Language** in the app header. Your Home Assistant entity names stay as they are.

[App guide](nest_panel/DOCS.md) · [Detailed Cast setup](CAST.md) · [Experimental Cast development](CAST-EXPERIMENTAL.md) · [Changelog](nest_panel/CHANGELOG.md) · [Issues](https://github.com/Bib007/HA-Nest-Panel/issues)
