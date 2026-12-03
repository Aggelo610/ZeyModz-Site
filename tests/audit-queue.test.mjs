import test from 'node:test';
import assert from 'node:assert/strict';
import { integrationFixture } from './helpers/integration-fixture.mjs';

test('persists Discord audit delivery failures and retries once without duplicating the event',async()=>{
 let attempts=0,payloads=[];
 const f=integrationFixture({env:{DISCORD_LOG_WEBHOOK_URL:'https://discord.com/api/webhooks/123456789012345678/secretWebhookToken'},fetchRemote:async(_url,init)=>{attempts++;payloads.push(JSON.parse(init.body));return attempts===1?new Response('unavailable',{status:503}):new Response(null,{status:204});}});
 const response=await f.post('avatar_update',{preset:'cat'});assert.equal(response.status,200);
 await new Promise(resolve=>setTimeout(resolve,0));
 let state=f.snapshot(),events=state.audit.filter(event=>event.action==='avatar_update');
 assert.equal(events.length,1,'the avatar change must create one audit event');
 assert.equal(state.discordAuditQueue.length,1,'failed Discord delivery must remain in the database state');
 assert.equal(state.discordAuditQueue[0].attempts,1);
 assert.equal(JSON.stringify(state.discordAuditQueue).includes('secretWebhookToken'),false);
 f.advanceTime(11000);await f.handler.flushAuditQueue();state=f.snapshot();
 assert.equal(attempts,2);assert.equal(state.discordAuditQueue.length,0);
 assert.equal(payloads[0].embeds[0].fields.some(field=>field.value.includes('secretWebhookToken')),false);
});
