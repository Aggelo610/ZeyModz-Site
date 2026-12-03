# Smoke Store setup

The catalog and license issuance use the existing server storage and Smoke Auth. The site does not need a custom domain: set `PUBLIC_SITE_URL` to `https://smoke-digital.discloud.dev`.

## Efí Bank · Pix

Configure these private variables in the Discloud panel:

- `EFI_CLIENT_ID`
- `EFI_CLIENT_SECRET`
- `EFI_CERT_P12_BASE64`
- `EFI_CERT_PASSPHRASE`, if the certificate requires a password
- `EFI_PIX_KEY`
- `EFI_ENV=sandbox` para homologação ou `EFI_ENV=production` para produção
- `EFI_WEBHOOK_HMAC` com pelo menos 32 caracteres aleatórios

In the Efí application, enable the `cob.write`, `cob.read`, `pix.read`, `pix.write`, `webhook.write`, and `payloadlocation.read` scopes. The **Register Efí PIX webhook** button under **Manage Store** registers the app's public address, and the server verifies the notification by checking the charge and Pix directly with Efí.

Test first with sandbox credentials and a sandbox certificate. Switch to production credentials only after the account, Pix key, and scopes have been enabled by Efí.

## Resend · transactional email

Configure `RESEND_API_KEY` and `MAIL_FROM`; the sender address must be verified with Resend. Under Webhooks, register `https://smoke-digital.discloud.dev/api/resend/webhook` and copy the signing secret to `RESEND_WEBHOOK_SECRET`. The system distinguishes email acceptance by the provider from the `email.delivered` event; permanent rejections are available for manual intervention.

## Discord · audit

Configure `DISCORD_LOG_WEBHOOK_URL` as a private secret. The system sends audit events without full keys; if you need separate channels, create separate webhooks in Discord.

## Security and operations

- Keep `AUTH_SECRET` stable and at least 32 characters long; the delivery key is encrypted with it to allow idempotent resending.
- Do not put certificates, tokens, the HMAC secret, Resend keys, or webhooks in public files or in the browser.
- Refunds use `PUT /v2/pix/:e2eId/devolucao/:id` and are confirmed by a query. An order is marked refunded and its license revoked only after Efí returns `DEVOLVIDO`.
- The Smoke Auth backend is part of this project; no separate external API needs to be configured to issue licenses.
