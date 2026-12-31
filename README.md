# HA Nest Panel

Build lightweight Home Assistant panels for a Nest Hub or a local browser. Create one panel per room or screen, search entities, arrange cards, choose up to four columns and schedule themes by time of day. Preview the actual layout before saving. The app does not change your Home Assistant dashboards.

## Setup

Add this repository to the Home Assistant app store, install **Nest Panel**, then open it in the sidebar. Choose **Panelbygger** to create your first panel. Open **Indstillinger** for casting configuration.

- **Local screen:** Enable LAN display and map its port in the app settings. Create a read-only screen link for a trusted local network.
- **Nest Hub:** With Google Cast and DashCast already set up in Home Assistant, choose a screen and start casting in Settings. No custom Google Cast receiver registration.
- **Administration:** Remains in Home Assistant Ingress. Do not expose the screen port to the internet.

See the [local casting guide in Danish](CAST.md) and [changelog](nest_panel/CHANGELOG.md). Check the branch and version before installing.
