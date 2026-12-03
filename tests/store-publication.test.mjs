import test from 'node:test';
import assert from 'node:assert/strict';
import { integrationFixture } from './helpers/integration-fixture.mjs';

test('sample product is persisted once and keeps its ID across repeated admin requests',async()=>{
 const f=integrationFixture();const first=await (await f.post('store_admin')).json(),sample=first.products.find(p=>p.name==='Teste');assert.ok(sample);assert.ok(f.snapshot().products.some(p=>p.id===sample.id));const second=await (await f.post('store_admin')).json();assert.equal(second.products.filter(p=>p.name==='Teste').length,1);assert.equal(second.products.find(p=>p.name==='Teste').id,sample.id);
});
test('publishing and hiding an admin product immediately changes the public storefront, without client write access',async()=>{
 const f=integrationFixture(),admin=await (await f.post('store_admin')).json(),sample=admin.products.find(p=>p.name==='Teste');const publicStore=async()=>await (await f.handler(new Request('http://127.0.0.1/api/auth?store=1'))).json();
 const before=await publicStore();assert.ok(!before.store.products.some(p=>p.id===sample.id));
 assert.equal((await f.post('store_product_save',{productId:sample.id,priceCents:1990,storeDescription:'Descrição publicada',published:true},'a')).status,403);
 assert.equal((await f.post('store_product_save',{productId:sample.id,priceCents:1990,storeDescription:'Descrição publicada',published:true})).status,200);
 const shown=(await publicStore()).store.products.find(p=>p.id===sample.id);assert.equal(shown.priceCents,1990);assert.equal(shown.description,'Descrição publicada');
 await f.post('store_product_save',{productId:sample.id,priceCents:1990,published:false});assert.ok(!(await publicStore()).store.products.some(p=>p.id===sample.id));
});
