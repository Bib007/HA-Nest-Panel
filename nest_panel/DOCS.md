# Nest Panel

Open **Nest Panel** in the Home Assistant sidebar, then **Indstillinger** to choose entities. Enable the sidebar entry on the app's Info page if needed. Configuration is saved in the app's own data directory and does not change any Home Assistant dashboards or entities. Existing entity choices from app options are used until updated here.

The first panel is intended for the bedroom. Pick the actual bedroom entities by name. Light and fan on/off controls are limited to selected entities and require the existing control key (at least 16 characters, configured privately in app options). It is not sent by the server to the browser. The Supervisor token remains server-side.

The HTTP service accepts only the Supervisor ingress proxy; the direct LAN port is removed. Do not expose the app directly or configure a port forward. Multiple read-only display profiles can be created from the panel builder. Experimental browser casting requires a separately hosted, registered receiver; see [Cast setup](https://github.com/Bib007/HA-Nest-Panel/blob/beta/live-cast/CAST.md). Physical-screen brightness and automatic casting are not implemented.

To run the checks: `python -m unittest discover -s tests -v`. The GitHub workflow builds the app for amd64 and ARM64; a successful image build does not verify HAOS Ingress or a physical Nest Hub.

## Several screens

Open **Panelbygger** under **Indstillinger**. Create a panel, choose a theme, add cards, give them names and move them into tabs. Changes go live only when saved. **Åbn visning** opens the selected panel in read-only mode. These profiles are separate from the original panel and never change Home Assistant's device settings. All views still require supervisor Ingress.
