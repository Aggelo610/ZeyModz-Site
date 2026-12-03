# Smoke Digital · Discloud

## Smoke Store & Efí Bank

The public store is available at `/loja`, and the admin panel is under **Site > Manage Store**. The first time you open store management, a **Test** product is created automatically as a draft, with no price, publication, or purchases enabled. Add and publish store products after entering a price and sales description.

To enable Pix charges, create an Efí application with the `cob.write` and `cob.read` scopes, download the P12 certificate for the corresponding environment, and configure these private variables in the Discloud panel: `EFI_CLIENT_ID`, `EFI_CLIENT_SECRET`, `EFI_CERT_P12_BASE64` (the P12 file encoded as Base64), `EFI_CERT_PASSPHRASE` if applicable, and `EFI_ENV=sandbox` or `production`. The receiving Pix key must be configured in the Efí account; also set it in the private `EFI_PIX_KEY` variable if the application requires the `chave` field when creating a charge. The API URL is `https://pix-h.api.efipay.com.br` for sandbox and `https://pix.api.efipay.com.br` for production.

Checkout requires login and generates a Pix QR code. Confirm payments through the query endpoint using the mTLS certificate. Before releasing a license, payment confirmation checks the charge directly with the Efí API using the P12 certificate. Efí documents the certificate as required for every Pix API request, including OAuth.

## Browser games

The **Games** tab is available in the panel to customers and administrators. **GTA V** opens `https://gta.deloskiyt.pl/` in an embedded player. The provider must allow iframe embedding; if it blocks embedding, the player offers the option to open the address in a new tab. Owners and administrators can set a banner image using an HTTPS URL in the cover field.

Owners and administrators can add, edit, publish as a draft, or remove games directly in the **Games** section. The catalog is saved with the site's persistent state; keep the same `DATABASE_URL` and `AURORA_STORE` across deployments. Game URLs can use HTTP or HTTPS; HTTP links are converted to HTTPS. Cover images must use HTTPS.

## Publishing

### Branding

Under **Site > Logo and Colors**, upload a PNG, JPG, or WEBP logo and publish the site palette. The **Manage Site** tab remains available for text and other visual options. Images are stored in the database configured for the application, so keep the same `DATABASE_URL` and `AURORA_STORE` across deployments.

### Deployment

Upload the ZIP contents to a Discloud application configured with `TYPE=site`, `MAIN=server/index.mjs`, and `START=node server/index.mjs`. Configure `DATABASE_URL`, `PUBLIC_SITE_URL`, `AUTH_SECRET`, the owner/OAuth account's private variables, and the Efí secrets in the Discloud panel. Never put secret values in `.env.example` or in the browser.

The package includes a prebuilt `public/` directory. To rebuild the public files locally, run `npm run build` before packaging. Do not include `.env`, `node_modules`, `data/`, executables, or backups in the upload. After deployment, check `/healthz`, the `/loja` page, login, and store management in the panel.

## Audio and video connectivity

Rooms use peer-to-peer WebRTC to share media; Ably, when configured, only transports signaling. Without Ably, the server uses authenticated polling as a fallback. The server provides STUN and already issues signed, temporary TURN credentials when `TURN_URLS` and `TURN_SHARED_SECRET` are configured. For networks with restrictive NAT/firewall rules, configure a TURN service that supports REST/shared-secret authentication (for example, coturn); without a real TURN relay, some participants may be unable to establish media connections. Set the TURN addresses and secret as private variables in the Discloud application. Do not publish TURN credentials in the frontend.
