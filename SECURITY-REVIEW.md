# Smoke security review — 2026-10-20

## Review results

- The Supabase project associated with the site contains `public.smoke_store` with three records in the `smoke-discloud-v1` namespace. The record contents were not opened or changed.
- The table had Row Level Security (RLS) disabled and permissions granted to public roles. I enabled RLS and removed permissions from `PUBLIC`, `anon`, and `authenticated` without creating public policies. A query confirmed that RLS is active, there are zero policies, and `anon` and `authenticated` have no SELECT privilege. The backend uses private PostgreSQL credentials.
- After the change, the site's `/healthz` continued to return HTTP 200 with `success: true` and `status: online`.
- The dashboard showed egress usage above the Free quota. The project remained healthy. The package cannot reduce already-counted usage or change the plan.
- After redeployment, `/healthz` returned `success: true` and `status: online`; `/multiloader/` loaded the dashboard; and `/api/auth?exe_config=1` returned the public configuration. The configuration still uses defaults (`publishedAt: null`).

## Code protections

- Parameterized PostgreSQL queries and ETag-based conditional updates.
- Backend authorization for administrative routes, user resources, rooms, and downloads.
- OAuth with `state` bound to an HttpOnly/SameSite cookie, expiration, and PKCE S256; the Discord callback requires `iss=https://discord.com`.
- Passwords hashed with scrypt; Discord OAuth tokens encrypted; session tokens stored as hashes.
- Request and upload limits, header validation, path traversal protection, and a restrictive CSP.
- Security headers, including `nosniff`, X-Frame-Options, Referrer-Policy, Permissions-Policy, and HSTS over HTTPS.
- `.discloudignore` excludes `.env`, local data, logs, tests, `node_modules`, and old ZIP files.

## Validation

- Local build with Node 24: succeeded, generating 35 files in `public/`; the Ably SDK is copied from `assets/`, and the static build step does not depend on `node_modules`.
- `node --check`: 67 JavaScript files checked.
- `node --test tests/session.test.mjs tests/database-diagnostics.test.mjs`: five tests passed.
- The full suite was attempted; ten test files failed to load because this backup does not have `node_modules` (`sharp`, `pg`, and `ably`). Test files that do not depend on these packages passed. The full suite could not be completed in this environment.
- The npm advisory audit could not be completed because npm and the dependencies are unavailable in this environment; this does not confirm the absence of vulnerabilities.
- The new WinForms/WebView2 desktop host built in Release x64. It opens the deployed Multiloader HTTPS route. The executable is unsigned and depends on .NET Desktop Runtime 10 and WebView2 Runtime.

## Limitations and operations

- The published-site test used the browser session that was already open to confirm the dashboard loads; it did not submit forms, sign out, or change data. The desktop build was not tested with a separate account.
- The original C++17 source is not in this backup. The delivered desktop executable is a WebView2 rebuild that uses the hosted Multiloader, not a rebuild of that original source.
- Google, Discord, email, Ably, and TURN depend on valid credentials in the Discloud panel. Local tests do not verify these external providers.
- TOTP MFA is optional in the code. Making it mandatory for administrators requires planning enrollment and recovery to preserve access.
- Free-tier backups should be exported and kept outside the project. Back up data before making any changes.
- Use `DATABASE_URL`, `AUTH_SECRET`, and OAuth credentials only as private Discloud variables. Do not put secret values in the ZIP.
