import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createAuthHandler } from '../server/auth.mjs';
import sharp from 'sharp';

function fixture(products=[], hostedFiles=[]){
  const now=1_800_000_000_000,token='owner-test-session-token',owner={id:'owner-id',username:'Smoke',role:'owner',sessionVersion:0};
  let state={schema:1,revision:0,users:[owner],sessions:[{id:'session-id',hash:createHash('sha256').update(token).digest('hex'),userId:owner.id,version:0,expiresAt:now+86400000}],products:structuredClone(products),hostedFiles:structuredClone(hostedFiles),licenses:[],posts:[],releases:[],tickets:[],audit:[],rates:{},mailTokens:[]},etag=0;
  const binary=new Map();
  const store={async getWithMetadata(){return{data:structuredClone(state),etag:String(etag)};},async setJSON(_key,value,condition){if(condition.onlyIfMatch!==undefined&&String(condition.onlyIfMatch)!==String(etag))return{modified:false};state=structuredClone(value);etag++;return{modified:true,etag:String(etag)};},async get(key){return binary.get(key)||null;},async set(key,value){binary.set(key,Buffer.from(value));return{modified:true};},async delete(key){return{deleted:binary.delete(key)};},snapshot:()=>structuredClone(state)};
  const handler=createAuthHandler({getStore:()=>store,now:()=>now,env:{AUTH_SECRET:'hosting-test-auth-secret-long-enough-456',OWNER_USERNAME:'Smoke',OWNER_EMAIL:'smoke@example.test',OWNER_PASSWORD:'unused-owner-password-long-enough',REQUIRE_DISCORD_AUTH:'false'}});
  const post=(action,values={})=>handler(new Request('https://smoke.test/api/auth',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${token}`},body:JSON.stringify({action,...values})}));
  return{handler,post,store,binary};
}

test('stores hosted files independently, gives public links and short-lived private links',async()=>{
  const {handler,post,store,binary}=fixture();
  const upload=await post('hosted_file_upload',{name:'manual.txt',contentBase64:Buffer.from('Smoke file').toString('base64'),visibility:'public',category:'Docs'});
  assert.equal(upload.status,200);const result=await upload.json();assert.ok(result.url);assert.equal(store.snapshot().products.length,0);assert.equal(store.snapshot().hostedFiles.length,1);
  const publicFile=await handler(new Request(`https://smoke.test${result.url}`));assert.equal(publicFile.status,200);assert.equal(await publicFile.text(),'Smoke file');
  const privateUpload=await post('hosted_file_upload',{name:'private.txt',contentBase64:Buffer.from('Private').toString('base64'),visibility:'private'});assert.equal(privateUpload.status,200);assert.equal((await privateUpload.json()).url,null);
  const privateFile=store.snapshot().hostedFiles.find(file=>file.visibility==='private');
  const denied=await handler(new Request(`https://smoke.test/api/auth?hosted_file=${privateFile.id}`));assert.equal(denied.status,404);
  const ticket=await post('hosted_file_ticket',{id:privateFile.id}),ticketBody=await ticket.json();assert.equal(ticket.status,200);assert.match(ticketBody.url,/hosted_download=/);
  const temporary=await handler(new Request(new URL(ticketBody.url,'https://smoke.test')));assert.equal(temporary.status,200);assert.equal(await temporary.text(),'Private');
  const renamed=await post('hosted_file_rename',{id:privateFile.id,name:'private-renamed.txt'});assert.equal(renamed.status,200);assert.equal(store.snapshot().hostedFiles.find(file=>file.id===privateFile.id).name,'private-renamed.txt');
  const removed=await post('hosted_file_remove',{id:privateFile.id});assert.equal(removed.status,200);assert.equal(store.snapshot().hostedFiles.some(file=>file.id===privateFile.id),false);assert.equal(binary.has(`hosted/${privateFile.id}`),false);
});

test('refuses removing a hosted file that is still linked to a product',async()=>{
  const product={id:'landing',name:'Landing',description:'',category:'Smoke',version:'1.0',status:'active',published:false,archived:false,files:[]};
  const fileId='hosted-landing';
  const {post,store}=fixture([{...product,bannerFileId:fileId}],[{id:fileId,name:'landing.png',size:8,sha256:'',type:'image/png',visibility:'public',category:'Geral',createdAt:1}]);
  const removed=await post('hosted_file_remove',{id:fileId});
  assert.equal(removed.status,409);
  assert.match(await removed.text(),/está em uso/);
  assert.equal(store.snapshot().hostedFiles.some(file=>file.id===fileId),true);
});

test('keeps avatar metadata tied to the authenticated account and serves it privately',async()=>{
  const {handler,post}=fixture();
  const png=await sharp({create:{width:256,height:256,channels:4,background:'#456789'}}).png({compressionLevel:9}).toBuffer();
  const saved=await post('avatar_update',{name:'avatar.png',type:'image/png',contentBase64:png.toString('base64')});
  assert.equal(saved.status,200);
  const sync=await post('sync');
  const body=await sync.json();
  assert.equal(body.user.avatar.kind,'upload');
  assert.equal(body.user.avatarId,body.user.avatar.fileId);
  assert.equal(body.user.avatarType,'image/png');
  assert.ok(body.user.avatarUpdatedAt);
  const image=await handler(new Request('https://smoke.test/api/auth?avatar_image=1',{headers:{authorization:'Bearer owner-test-session-token'}}));
  assert.equal(image.status,200);
  assert.equal(image.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()),png);
});

test('links an uploaded product banner, returns it in sync, and serves the image bytes',async()=>{
  const product={id:'smoke-menu',name:'Smoke Menu',description:'',category:'Smoke',version:'1.0',status:'active',published:false,archived:false,files:[]};
  const {handler,post,store,binary}=fixture([product]);
  const image=Buffer.from([137,80,78,71,13,10,26,10,0,0,0,0]);
  const upload=await post('file_upload',{productId:product.id,name:'cover.png',contentBase64:image.toString('base64')});
  assert.equal(upload.status,200);
  const uploaded=await upload.json();
  assert.ok(uploaded.fileId);
  const saved=await post('product_save',{productId:product.id,name:'Smoke Menu',description:'Capa atualizada',category:'Smoke',version:'1.1',status:'active',published:true,bannerFileId:uploaded.fileId});
  assert.equal(saved.status,200);
  const replacement=Buffer.from([137,80,78,71,13,10,26,10,1,2,3,4]);
  const secondUpload=await post('file_upload',{productId:product.id,name:'cover-updated.png',contentBase64:replacement.toString('base64')});
  assert.equal(secondUpload.status,200);
  const secondFile=await secondUpload.json();
  const resaved=await post('product_save',{productId:product.id,name:'Smoke Menu',description:'Capa atualizada',category:'Smoke',version:'1.1',status:'active',published:true,bannerFileId:secondFile.fileId});
  assert.equal(resaved.status,200);
  const synced=await post('sync');
  const state=await synced.json();
  const updated=state.products.find(item=>item.id===product.id);
  assert.equal(updated.bannerFileId,secondFile.fileId);
  assert.equal(updated.description,'Capa atualizada');
  assert.equal(updated.files.find(file=>file.id===secondFile.fileId).name,'cover-updated.png');
  const media=await handler(new Request(`https://smoke.test/api/auth?media_image=${secondFile.fileId}&v=${updated.files.find(file=>file.id===secondFile.fileId).sha256}`));
  assert.equal(media.status,200);
  assert.equal(media.headers.get('content-type'),'image/png');
  assert.deepEqual(Buffer.from(await media.arrayBuffer()),replacement);
  assert.ok(binary.has(`file/${uploaded.fileId}`));
  assert.ok(binary.has(`file/${secondFile.fileId}`));
  assert.equal(store.snapshot().products[0].bannerFileId,secondFile.fileId);
});

test('publishes only validated theme settings and preserves migration defaults',async()=>{
  const {handler,post}=fixture();
  const saved=await post('designer_config_save',{config:{accentColor:'#abcdef',pageColor:'#010203',surfaceColor:'#101112',fontFamily:'Inter',cornerRadius:'12',density:'compact',homeHeadline:'Teste editável',homeHeroVisible:false,dashboardOwnerTitle:'Olá, proprietário',dashboardOwnerDescription:'Resumo da plataforma.',dashboardOwnerCta:'Abrir produtos',dashboardOwnerTarget:'products',dashboardClientTitle:'Sua biblioteca',dashboardClientDescription:'Seus produtos licenciados.',dashboardClientCta:'Abrir downloads',dashboardClientTarget:'downloads'}});
  assert.equal(saved.status,200);
  const response=await handler(new Request('https://smoke.test/api/auth?site_config=1'));
  const {config}=await response.json();assert.equal(config.accentColor,'#abcdef');assert.equal(config.homeHeadline,'Teste editável');assert.equal(config.homeHeroVisible,false);assert.equal(config.homeShowcaseVisible,true);assert.equal(config.dashboardOwnerTitle,'Olá, proprietário');assert.equal(config.dashboardClientTarget,'downloads');
  const invalid=await post('designer_config_save',{config:{accentColor:'red'}});assert.equal(invalid.status,400);
  await post('designer_config_save',{config:{accentColor:'#101010',pageColor:'#111111',surfaceColor:'#121212'},operation:'draft'});
  const publicWhileDraft=await handler(new Request('https://smoke.test/api/auth?site_config=1'));assert.equal((await publicWhileDraft.json()).config.accentColor,'#abcdef');
  await post('designer_config_save',{config:{accentColor:'#222222',pageColor:'#111111',surfaceColor:'#121212',dashboardOwnerTarget:'https://example.com',dashboardClientTarget:'downloads'},operation:'publish'});
  const sync=await post('sync'),data=await sync.json();assert.equal(data.designerHistory.length,1);assert.equal(data.designerDraftConfig,null);assert.equal(data.dashboardConfig.dashboardOwnerTarget,'products');assert.equal(data.dashboardConfig.dashboardClientTarget,'downloads');
  await post('designer_history_restore',{id:data.designerHistory[0].id});
  const restored=await handler(new Request('https://smoke.test/api/auth?site_config=1'));assert.equal((await restored.json()).config.accentColor,'#abcdef');
});
