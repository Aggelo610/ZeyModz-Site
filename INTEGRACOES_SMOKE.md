# Smoke integrations · Discloud

Follow [README-DISCLOUD.md](README-DISCLOUD.md) to host the site and configure private variables. Never include `.env`, tokens, passwords, client secrets, signing keys, a Discord webhook, or user backups in the ZIP.

## Google and Discord OAuth

Set `PUBLIC_SITE_URL` to the exact HTTPS URL of the Discloud application. Register these URLs in the respective developer portals:

- Google: `https://smoke-digital.discloud.dev/api/auth?oauth=google&stage=callback`
- Discord: `https://smoke-digital.discloud.dev/api/auth?oauth=discord&stage=callback`

Discord login requests `identify email guilds.join`: name/avatar, email, and consent to rejoin the server. Rejoining is performed only when the user chooses that action, and it also requires `DISCORD_BOT_TOKEN` and `DISCORD_GUILD_ID`.

## Netlify store migration

The site does not read the Netlify database. To preserve existing data, export the original store with `website/scripts/backup.mjs` and import it once into PostgreSQL with `npm run migrate:netlify -- <backup-folder>`. The importer verifies SHA-256 and refuses to run against a non-empty database. You must keep the original `AUTH_SECRET` for existing licenses to remain valid. See the README for the steps and backup limitations.
