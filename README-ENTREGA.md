# Smoke Digital — delivery, 2026-10-22

The deployment ZIP includes the site and a ready-to-serve `public/` folder. The updated DLL is delivered separately.

## Deployment

1. Deploy the site files to the root of the Node/Discloud application, keeping `server/`, `public/`, `package.json`, and `discloud.config`.
2. Discloud installs the dependencies from `package.json`; startup runs `node server/index.mjs` (configured in `discloud.config`).
3. To use remote customization, also distribute the new `d3d10.dll` with the executor installation.
4. Sign in to the Multiloader again if the executor displays “Session expired”; the site cannot renew the previous token.

In the panel, publish `.lua` files under **Executor Menus**. The site confirms whether each published menu appears at the endpoint used by the executor. Under **EXE Customization → Lua Executor**, adjust the colors and select a public PNG/JPG logo from the library, then click **Publish changes**. The DLL checks for changes periodically.

The server's private settings remain in environment variables. The package does not contain `.env` or local user data.

The panel also includes a **Games** tab with GTA V embedded from `https://gta.deloskiyt.pl/`. The owner and administrators can manage the catalog and provide an HTTPS cover URL for each game (HTTP game links are converted to HTTPS); embedding depends on the provider allowing iframes.
