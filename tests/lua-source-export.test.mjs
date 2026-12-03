import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { integrationFixture } from './helpers/integration-fixture.mjs';
import { createAuthHandler } from '../server/auth.mjs';

test('owner exports stored bytes unchanged, without publishing or counting an execution download',async()=>{
 const {post,snapshot}=integrationFixture();
 const {menuId}=await(await post('lua_menu_save',{name:'Smoke Menu',accessType:'premium'})).json();
 const bytes=Buffer.from('\ufeff-- ação\r\nprint("teste")\r\n');
 assert.equal((await post('lua_menu_file_upload',{menuId,name:'original.lua',contentBase64:bytes.toString('base64')})).status,200);
 const before=snapshot();const res=await post('lua_menu_source_export',{id:menuId});assert.equal(res.status,200);
 const out=await res.json();assert.deepEqual(Buffer.from(out.contentBase64,'base64'),bytes);
 assert.equal(out.sha256,createHash('sha256').update(bytes).digest('hex'));assert.equal(out.size,bytes.length);
 assert.equal(out.fileName,'Smoke Menu.lua');assert.deepEqual(snapshot(),before);
 assert.equal((await post('lua_menu_source_export',{id:'absent'})).status,404);
});

for(const role of ['owner','admin','reseller','support','client'])test(`source export authorization: ${role}`,async()=>{
 const token='test-session-token',code='-- legado\nreturn 1\n';
 let state={schema:1,revision:0,users:[{id:'u',username:'Test',role,sessionVersion:0}],sessions:[{id:'session',userId:'u',version:0,hash:createHash('sha256').update(token).digest('hex'),expiresAt:Date.now()+60000,origin:'site'}],luaMenus:[{id:'m',name:'Legacy',luaCode:code,published:false,status:'maintenance'}]};
 const store={async getWithMetadata(){return {data:structuredClone(state),etag:'1'};},async setJSON(_key,value){state=structuredClone(value);return {modified:true};}};
 const handler=createAuthHandler({getStore:()=>store,env:{AUTH_SECRET:'isolated-export-test-secret',REQUIRE_DISCORD_AUTH:'false'}});
 const call=auth=>handler(new Request('http://127.0.0.1/api/auth',{method:'POST',headers:{'Content-Type':'application/json',...(auth?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action:'lua_menu_source_export',id:'m'})}));
 const res=await call(true);assert.equal(res.status,role==='owner'?200:403);
 const body=await res.json();if(role==='owner')assert.equal(Buffer.from(body.contentBase64,'base64').toString(),code);else assert.equal(body.contentBase64,undefined);
 assert.equal((await call(false)).status,401);
});
