import test from 'node:test';
import assert from 'node:assert/strict';
import { integrationFixture } from './helpers/integration-fixture.mjs';

test('records failed EXE authentication with correlation and masked IP only',async()=>{
 const f=integrationFixture();
 const response=await f.post('login',{username:'missing-user',password:'never-store-this',origin:'exe'},'admin',{'x-nf-client-connection-ip':'203.0.113.42','x-request-id':'request-correlation-123'});
 assert.equal(response.status,401);
 const event=f.snapshot().audit.at(-1);
 assert.equal(event.action,'login');assert.equal(event.origin,'exe');assert.equal(event.result,'failure');
 assert.equal(event.ipMasked,'203.0.113.xxx');assert.equal(event.correlationId,'request-correlation-123');
 assert.equal(event.timeZone,'UTC');assert.equal(event.occurredAtUtc,new Date(event.at).toISOString());
 assert.equal(JSON.stringify(event).includes('203.0.113.42'),false);
 assert.equal(JSON.stringify(f.snapshot()).includes('never-store-this'),false);
});

test('pseudonymizes EXE device identifiers and filters/export logs without revealing raw device ID',async()=>{
 const f=integrationFixture();
 const sent=await f.post('exe_telemetry',{event:'exe_authentication',deviceId:'raw-hwid-must-not-persist',productId:'first',details:'Login ok'},'a');
 assert.equal(sent.status,200);
 const stored=f.snapshot().audit.at(-1);assert.match(stored.deviceId,/^DEV-[A-F0-9]{8}$/);assert.equal(JSON.stringify(stored).includes('raw-hwid-must-not-persist'),false);
 const filtered=await f.post('audit',{productId:'first'});const result=await filtered.json();assert.equal(result.total,1);assert.equal(result.logs[0].id,stored.id);
 const csv=await f.post('audit',{format:'csv',productId:'first'});const text=await csv.text();assert.match(text,/exe_authentication/);assert.equal(text.includes('raw-hwid-must-not-persist'),false);
});
