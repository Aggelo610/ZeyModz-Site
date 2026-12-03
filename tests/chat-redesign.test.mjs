import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { integrationFixture } from './helpers/integration-fixture.mjs';
const window={};vm.runInNewContext(await readFile(new URL('../chat-format.js',import.meta.url),'utf8'),{window,Intl,Date,Map,String});const format=window.SmokeConversation;

test('typing is authorized per private room, excludes the sender and expires without database writes',async()=>{
 const f=integrationFixture(),created=await (await f.post('chat_open',{},'a')).json(),id=created.room.id;
 assert.equal((await f.post('chat_typing',{roomId:id,typing:true},'b')).status,403);
 const revision=f.snapshot().revision;
 assert.equal((await f.post('chat_typing',{roomId:id,typing:true},'a')).status,200);
 const self=await (await f.post('chat_messages',{roomId:id},'a')).json();assert.equal(self.typing.length,0);
 const team=await (await f.post('chat_messages',{roomId:id})).json();assert.equal(team.typing[0].username,'ContaA');
 assert.equal(f.snapshot().revision,revision);f.advanceTime(5001);
 assert.equal((await (await f.post('chat_messages',{roomId:id})).json()).typing.length,0);
});
test('typing validates state, can be cleared, and cannot be written to a closed room',async()=>{
 const f=integrationFixture(),room=(await (await f.post('chat_open',{},'a')).json()).room;
 assert.equal((await f.post('chat_typing',{roomId:room.id,typing:'yes'},'a')).status,400);
 await f.post('chat_typing',{roomId:room.id,typing:true},'a');await f.post('chat_typing',{roomId:room.id,typing:false},'a');
 assert.equal((await (await f.post('chat_messages',{roomId:room.id})).json()).typing.length,0);
 await f.post('chat_close',{roomId:room.id});assert.equal((await f.post('chat_typing',{roomId:room.id,typing:true},'a')).status,409);
});
test('message retries remain idempotent and private history cannot be read by another customer',async()=>{
 const f=integrationFixture(),room=(await (await f.post('chat_open',{},'a')).json()).room,payload={roomId:room.id,body:'Mensagem\ncom quebra de linha',clientId:randomUUID()};
 const first=await (await f.post('chat_send',payload,'a')).json(),second=await (await f.post('chat_send',payload,'a')).json();assert.equal(first.message.id,second.message.id);
 const log=await (await f.post('chat_messages',{roomId:room.id},'a')).json();assert.equal(log.messages.length,1);assert.equal(log.messages[0].body,payload.body);assert.equal((await f.post('chat_messages',{roomId:room.id},'b')).status,403);
});
test('refreshing latest messages preserves previously loaded history and removes overlapping IDs',()=>{
 const older=Array.from({length:80},(_,i)=>({id:String(i),at:i,body:'Message '+i})),latest=Array.from({length:50},(_,i)=>({id:String(i+40),at:i+40,body:'Message '+(i+40)}));const merged=format.mergeHistory(older,latest);assert.equal(merged.length,90);assert.equal(merged[0].id,'0');assert.equal(merged.at(-1).id,'89');
});
test('chat rendering escapes user content, attributes and names while preserving newlines',()=>{
 const html=format.renderMessages([{id:'"><script>',userId:'a',username:'<img onerror=alert(1)>',body:'<script>alert(1)</script>\nSecond line',role:'client',at:Date.now()}],'a');assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;\nSecond line'));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('<img onerror'));assert.ok(html.includes('chat-message own'));
});
test('date separators use São Paulo day boundaries and one separator per day',()=>{
 const early=Date.parse('2026-10-21T02:59:00Z'),late=Date.parse('2026-10-21T03:01:00Z');assert.notEqual(format.dayKey(early),format.dayKey(late));assert.equal(format.dayLabel(late,late),'Hoje');assert.equal(format.dayLabel(early,late),'Ontem');const html=format.renderMessages([early,early+1000,late].map((at,i)=>({id:String(i),userId:'a',username:'A',body:'Olá',at})),'b');assert.equal((html.match(/class="chat-day"/g)||[]).length,2);
});
