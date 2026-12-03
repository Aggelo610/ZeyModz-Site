import { randomBytes } from 'node:crypto';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
// This mode is local-only and never used by the Netlify entry point.
const directory=new URL('../.preview-data/',import.meta.url);await mkdir(directory,{recursive:true});
let previewSecret;try{previewSecret=await readFile(new URL('auth-secret',directory),'utf8');}catch(e){if(e.code!=='ENOENT')throw e;previewSecret=randomBytes(32).toString('hex');await writeFile(new URL('auth-secret',directory),previewSecret,{mode:0o600,flag:'wx'});}
process.env.AUTH_SECRET=previewSecret;
process.env.OWNER_USERNAME='smokeadmin';
process.env.OWNER_PASSWORD='SmokePreview!2026';
process.env.OWNER_EMAIL='preview@smoke.invalid';
process.env.SMOKE_LOCAL_DATA='.preview-data';
process.env.SMOKE_PREVIEW='1';
process.env.PORT=process.env.PORT||'8890';
process.env.PUBLIC_SITE_URL=`http://localhost:${process.env.PORT}`;
// Production credentials must never be inherited into a demonstration process.
for(const key of ['GOOGLE_CLIENT_ID','GOOGLE_CLIENT_SECRET','DISCORD_CLIENT_ID','DISCORD_CLIENT_SECRET','ABLY_API_KEY','RESEND_API_KEY','UPDATE_PRIVATE_KEY','DISCORD_LOG_WEBHOOK_URL','DISCORD_BOT_TOKEN','DISCORD_GUILD_ID'])delete process.env[key];
await import('./dev.mjs');
