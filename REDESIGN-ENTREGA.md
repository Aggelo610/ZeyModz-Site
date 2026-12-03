# Smoke — integrated redesign

Implemented directly in the source on 2026-10-21. Deployment to Discloud was not performed as part of this delivery.

## Interface

- Global palette: primary action `#22C55E`, background `#0B0D10`, panels `#14171B`, borders `#272B30`, text `#F3F4F6`, and secondary text `#9CA3AF`.
- Pages use `design-tokens.css`, `foundation.css`, and `interface.css`. The dashboard also uses `workspace.css`. The six old theme stylesheets are no longer loaded or copied during the build.
- The sidebar, header, overview, catalog, redemption, support, forms, tables, modals, and store now have consistent components and visual scale.
- Store management was split into Showcase, Products, Coupons, Integrations, and Orders. Product editing uses forms that stack on mobile, search, and a visibility filter.
- Supported read-only tables now have search, status filtering where available, sorting, and local pagination of 20 records. Audit and licenses retain their specific controls.
- Edit forms show unsaved changes; periodic updates preserve edits. There is a leave-page warning and an option to show passwords.
- Animation and compactness preferences are applied. Transitions respect reduced-motion settings.

## Chat and support

`chat.js` was restructured to use the same authenticated API and Ably channels. `chat-format.js` centralizes content escaping, Brasília dates, and history merging.

The chat distinguishes sent and received messages and includes proportional avatars, date separators, copying, new-message notices, scrolling based on the reading position, sending with Enter, and line breaks with Shift+Enter. Text and the send identifier are retained after failures for idempotent retries.

The internal `chat_typing` endpoint validates the session and room. Typing status expires after five seconds, does not store text, and does not cause periodic database writes. Message transport remains authenticated; polling works when Ably is not configured.

Support preserves the reading position and text being edited when new replies arrive, and asks for confirmation before closing tickets.

## Fixes and validation

- The sample Test product is now persisted in a transaction, preserving its ID between dashboard visits.
- Tests confirm that publishing and hiding a product updates the public storefront and that customers cannot perform the administrative change.
- The Sharp dependency was updated to 0.35.5 after the audit identified vulnerabilities in the previous version. Image-processing tests passed.
- The Netlify Blobs development dependency was declared to run the legacy suite. OAuth fixtures were updated for the current flow without changing production authentication rules.
- Result: **102 automated tests passed, zero failures**. The log is in `test-artifacts/redesign-tests.log` in the workspace.
- Production build completed with `node scripts/build-site.mjs`; syntax checks passed for the modified scripts.
- Checked in the local browser at 1280 px and 390 px: dashboard, chat, mobile navigation, sending, line breaks, copying, edit notice, and publishing a product to the storefront. Test content remained only in the isolated local database.

## Deployment and limitations

The ZIP includes the active source and rebuilt `public/`, without `.env`, local databases, credentials, or preview data. It is compatible with the existing Discloud configuration and does not require a custom domain.

Real Efí, Resend, Discord, and PostgreSQL credentials remain in the hosting provider's private variables. No real payment or commercial email was sent during this check. No physical Android or iPhone devices were tested.

Key files: `design-tokens.css`, `foundation.css`, `workspace.css`, `interface.css`, `interface.js`, `dashboard.html`, `dashboard.js`, `store.html`, `store.css`, `chat.js`, `chat-format.js`, `support.js`, `server/chat.mjs`, `server/auth.mjs`, `scripts/build-site.mjs`, public pages, and dependency files.
