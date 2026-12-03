import test from 'node:test';
import assert from 'node:assert/strict';
import { applyRequestedOwnerGrant } from '../server/owner-grant.mjs';
import { createAuthHandler } from '../server/auth.mjs';
function fixture(users) {
 let data={users,revision:0,audit:[]},etag=1;
 return {snapshot:()=>structuredClone(data),async getWithMetadata(){return {data:structuredClone(data),etag:String(etag)};},async setJSON(key,value,condition){if(condition.onlyIfMatch!==String(etag))return {modified:false};data=structuredClone(value);return {modified:true,etag:String(++etag)};},edit(fn){fn(data);etag++;}};
}
const users=()=>[{id:'original',username:'friend',role:'owner'},{id:'target',username:'derrubafederall',role:'reseller',sessionVersion:3,identities:[{provider:'discord',subject:'123456789012345678'}]},{id:'other',username:'member',role:'client'},{id:'rebrand',username:'rebrand',role:'reseller'}];
test('one-time promotion affects only the existing Discord reseller',async()=>{
 const before=users(),store=fixture(before);assert.equal((await applyRequestedOwnerGrant(store,()=>1000)).status,'promoted');
 const after=store.snapshot();assert.equal(after.users[1].role,'owner');assert.equal(after.users[1].sessionVersion,4);
 for(const i of [0,2,3])assert.deepEqual(after.users[i],before[i]);assert.equal(after.users.filter(u=>u.role==='owner').length,2);assert.equal(after.audit[0].action,'owner_grant');
 store.edit(s=>{s.users[1].role='reseller';});assert.equal((await applyRequestedOwnerGrant(store)).status,'already-processed');assert.equal(store.snapshot().users[1].role,'reseller');
});
test('ineligible accounts cannot claim owner now or after signup/rename',async()=>{
 for(const edit of [u=>u.splice(1,1),u=>u.push({...u[1],id:'duplicate'}),u=>u[1].role='client',u=>u[1].identities=[],u=>u[1].blacklisted=true,u=>u[1].suspendedUntil=2000,u=>u[2].role='owner']){
  const original=users();edit(original);const store=fixture(original);await applyRequestedOwnerGrant(store,()=>1000);assert.deepEqual(store.snapshot().users,original);
  store.edit(s=>{s.users=users();});assert.equal((await applyRequestedOwnerGrant(store)).status,'already-processed');assert.equal(store.snapshot().users[1].role,'reseller');
 }
});
test('conditional-write retry preserves concurrent changes',async()=>{
 const store=fixture(users()),save=store.setJSON.bind(store);let conflict=true;
 store.setJSON=async(...args)=>{if(conflict){conflict=false;store.edit(s=>{s.concurrentValue='preserved';});return {modified:false};}return save(...args);};
 assert.equal((await applyRequestedOwnerGrant(store)).status,'promoted');assert.equal(store.snapshot().concurrentValue,'preserved');
});
test('API denies owner promotion for members, admins and even existing owner',async()=>{
 let data=null,etag=0;const store={async getWithMetadata(){return data?{data:structuredClone(data),etag:String(etag)}:null;},async setJSON(key,value){data=structuredClone(value);return {modified:true,etag:String(++etag)};}};
 const handler=createAuthHandler({getStore:()=>store,env:{AUTH_SECRET:'test-secret-with-at-least-thirty-two-characters',OWNER_USERNAME:'original',OWNER_EMAIL:'original@example.test',OWNER_PASSWORD:'local-owner-password-1234',REQUIRE_DISCORD_AUTH:'false'}});
 const call=async(action,payload={},token)=>{const response=await handler(new Request('https://smoke.test/api/auth',{method:'POST',headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify({action,...payload})}));return {status:response.status,...await response.json()};};
 const owner=await call('login',{username:'original',password:'local-owner-password-1234'});assert.equal(owner.status,200);
 const source=structuredClone(data.users[0]);data.users.push({...source,id:'target',username:'derrubafederall',email:'target@example.test',role:'reseller'},{...source,id:'admin',username:'admin',email:'admin@example.test',role:'admin'});
 const target=await call('login',{username:'derrubafederall',password:'local-owner-password-1234'}),admin=await call('login',{username:'admin',password:'local-owner-password-1234'});
 for(const token of [target.token,admin.token])assert.equal((await call('user_update',{id:'target',role:'owner'},token)).status,403);
 assert.equal((await call('user_update',{id:'target',role:'owner'},owner.token)).status,400);
 await call('register',{username:'publicmember',email:'public@example.test',password:'local-client-password-1234',role:'owner'});assert.equal(data.users.find(u=>u.username==='publicmember')?.role,'client');
});
