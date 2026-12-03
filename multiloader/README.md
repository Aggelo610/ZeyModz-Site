# Smoke Multiloader web UI

This module is served at `/multiloader/` by the existing Smoke Node server.

## Build and local use

Install the project dependencies, run `npm run build`, then start the server with the existing local or Discloud configuration. The build copies this folder into `public/multiloader/`. The app uses the current same-origin `/api/auth` service and `SmokeSession`; it does not connect directly to Supabase or store database credentials in the browser.

The page loads the authenticated account, catalog, notifications, EXE client configuration, releases and activity from the existing API. It refreshes those resources every 20 seconds, uses signed download tickets, and keeps only the public EXE configuration in local storage for presentation during a connection outage. License and download authorization always remain on the server.

## Existing API actions used

- `auth_options`, `login`, `logout`
- `sync`, `notifications`, `notification_read`, `notification_read_all`, `activity`
- `exe_client_config`, `releases`, `favorite_toggle`, `license_redeem`
- `download_ticket`, `preferences_save`
- Public product and hosted media routes, plus authenticated avatar image delivery

The app follows the existing EXE configuration contract for text, color, typography, layout order, visible sections and hosted banner media. Existing administrator tools remain in the Smoke dashboard under the EXE customization editor.

Window minimize and close controls are intentionally disabled in the browser page. A future WebView2 host must connect those controls to native C++ window actions.
