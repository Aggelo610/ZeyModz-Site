import test from 'node:test';
import assert from 'node:assert/strict';
import { integrationFixture } from './helpers/integration-fixture.mjs';

test('admin creates a free lua menu', async () => {
  const { post, snapshot } = integrationFixture();
  const res = await post('lua_menu_save', {
    name: 'Smoke ESP', description: 'ESP gratuito', category: 'Visual',
    game: 'FiveM', version: '1.0', accessType: 'free'
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.menuId);
  assert.equal(body.message, 'Menu criado.');
  assert.equal((await post('lua_menu_key_create',{menuId:body.menuId,count:1},'admin')).status,400);
  const s = snapshot();
  assert.equal(s.luaMenus.length, 1);
  assert.equal(s.luaMenus[0].name, 'Smoke ESP');
  assert.equal(s.luaMenus[0].accessType, 'free');
  assert.equal(s.luaMenus[0].requiresKey, false);
  assert.equal(s.luaMenus[0].published, false);
  assert.equal(s.luaMenuRevision, 1);
});

test('admin edits an existing lua menu', async () => {
  const { post, snapshot } = integrationFixture();
  const create = await (await post('lua_menu_save', {
    name: 'Menu A', description: 'desc', accessType: 'free'
  })).json();
  const edit = await post('lua_menu_save', {
    id: create.menuId, name: 'Menu A v2', description: 'updated',
    accessType: 'free', version: '2.0'
  });
  assert.equal(edit.status, 200);
  const body = await edit.json();
  assert.equal(body.message, 'Menu atualizado.');
  const s = snapshot();
  assert.equal(s.luaMenus.length, 1);
  assert.equal(s.luaMenus[0].name, 'Menu A v2');
  assert.equal(s.luaMenus[0].version, '2.0');
});

test('non-admin cannot create a lua menu', async () => {
  const { post } = integrationFixture();
  const res = await post('lua_menu_save', {
    name: 'Hack', description: 'nope', accessType: 'free'
  }, 'a');
  assert.equal(res.status, 403);
});

test('publish and unpublish a lua menu', async () => {
  const { post, snapshot } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Pub Menu', description: '', accessType: 'free'
  })).json();

  const pub = await post('lua_menu_publish', { id: menuId, published: true });
  assert.equal(pub.status, 200);
  assert.equal((await pub.json()).published, true);
  assert.equal(snapshot().luaMenus[0].published, true);

  const unpub = await post('lua_menu_publish', { id: menuId, published: false });
  assert.equal(unpub.status, 200);
  assert.equal((await unpub.json()).published, false);
  assert.equal(snapshot().luaMenus[0].published, false);
});

test('upload lua file to a menu', async () => {
  const { post, snapshot, blobs } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Script Menu', description: '', accessType: 'free'
  })).json();

  const luaCode = 'print("hello smoke")';
  const res = await post('lua_menu_file_upload', {
    menuId, name: 'script.lua',
    contentBase64: Buffer.from(luaCode).toString('base64')
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(body.fileId);
  const s = snapshot();
  const menu = s.luaMenus[0];
  assert.equal(menu.luaFileId, body.fileId);
  assert.ok(menu.luaSha256);
  assert.equal(menu.luaSize, Buffer.from(luaCode).length);
  assert.equal(menu.versionHistory.length, 1);
});

test('upload rejects non-lua file extension', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Bad Upload', description: '', accessType: 'free'
  })).json();

  const res = await post('lua_menu_file_upload', {
    menuId, name: 'hack.exe',
    contentBase64: Buffer.from('not lua').toString('base64')
  });
  assert.equal(res.status, 400);
});

test('lua_menu_admin returns all menus for admin', async () => {
  const { post } = integrationFixture();
  await post('lua_menu_save', { name: 'Menu 1', description: '', accessType: 'free' });
  await post('lua_menu_save', { name: 'Menu 2', description: '', accessType: 'premium', productId: 'first' });

  const res = await post('lua_menu_admin');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.menus.length, 2);
  assert.ok(body.products.length >= 2);
});

test('lua_menu_admin blocked for non-admin', async () => {
  const { post } = integrationFixture();
  const res = await post('lua_menu_admin', {}, 'a');
  assert.equal(res.status, 403);
});

test('lua_menu_list returns only published+active menus for clients', async () => {
  const { post } = integrationFixture();
  const { menuId: m1 } = await (await post('lua_menu_save', {
    name: 'Published', description: '', accessType: 'free'
  })).json();
  await post('lua_menu_save', { name: 'Draft', description: '', accessType: 'free' });
  await post('lua_menu_publish', { id: m1, published: true });

  const adminList = await (await post('lua_menu_list')).json();
  assert.equal(adminList.menus.length, 2);

  const clientList = await (await post('lua_menu_list', {}, 'a')).json();
  assert.equal(clientList.menus.length, 1);
  assert.equal(clientList.menus[0].name, 'Published');
});

test('lua_menu_detail returns menu info', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Detail Menu', description: 'detailed desc', accessType: 'free'
  })).json();
  await post('lua_menu_publish', { id: menuId, published: true });

  const res = await post('lua_menu_detail', { id: menuId }, 'a');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.menu.name, 'Detail Menu');
  assert.equal(body.menu.description, 'detailed desc');
});

test('lua_menu_detail rejects unpublished menu for non-admin', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Hidden Menu', description: '', accessType: 'free'
  })).json();

  const res = await post('lua_menu_detail', { id: menuId }, 'a');
  assert.equal(res.status, 404);
});

test('lua_menu_sync makes published free menus available to every account without a key', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Free Sync', description: '', accessType: 'free'
  })).json();
  await post('lua_menu_publish', { id: menuId, published: true });

  const res = await post('lua_menu_sync', { luaMenuRevision: 0 }, 'a');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.menus.length, 1);
  assert.equal(body.menus[0].hasAccess, true);
  assert.equal(body.menus[0].keyRequired, false);
  assert.ok(body.revision > 0);
});

test('lua_menu_sync lists free drafts for every account while keeping them non-executable', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Draft Test Menu', description: '', accessType: 'free'
  })).json();

  const adminBody = await (await post('lua_menu_sync', { luaMenuRevision: 0 }, 'admin')).json();
  assert.equal(adminBody.menus.length, 1);
  assert.equal(adminBody.menus[0].id, menuId);
  assert.equal(adminBody.menus[0].published, false);
  assert.equal(adminBody.menus[0].status, 'active');
  assert.equal(adminBody.menus[0].hasAccess, true);

  const clientBody = await (await post('lua_menu_sync', { luaMenuRevision: 0 }, 'a')).json();
  assert.equal(clientBody.menus.length, 1);
  assert.equal(clientBody.menus[0].id, menuId);
  assert.equal(clientBody.menus[0].hasAccess, true);
  assert.equal(clientBody.menus[0].published, false);
});

test('lua_menu_sync returns every free menu and reports execution availability', async () => {
  const { post } = integrationFixture();
  const add = async (name, accessType = 'free') => (await (await post('lua_menu_save', {
    name, description: '', accessType
  })).json()).menuId;
  const withLua = await add('Smoke teste');
  const withoutLuaA = await add('Snack teste');
  const withoutLuaB = await add('Zenix teste');
  const draft = await add('DSADAS');
  for (const id of [withLua, withoutLuaA, withoutLuaB]) await post('lua_menu_publish', { id, published: true });
  await post('lua_menu_file_upload', {
    menuId: withLua, name: 'smoke.lua', contentBase64: Buffer.from('print("ok")').toString('base64')
  });
  await post('lua_menu_file_upload', {
    menuId: draft, name: 'draft.lua', contentBase64: Buffer.from('print("draft")').toString('base64')
  });

  const admin = await (await post('lua_menu_sync', { luaMenuRevision: 0 }, 'admin')).json();
  const client = await (await post('lua_menu_sync', { luaMenuRevision: 0 }, 'a')).json();
  assert.equal(admin.menus.length, 4);
  assert.equal(client.menus.length, 4);
  assert.equal(client.menus.find(menu => menu.id === withLua).hasLua, true);
  assert.equal(client.menus.find(menu => menu.id === withoutLuaA).hasLua, false);
  assert.equal(client.menus.find(menu => menu.id === withoutLuaB).hasLua, false);
  assert.equal(client.menus.find(menu => menu.id === draft).published, false);
  assert.equal(admin.menus.find(menu => menu.id === draft).published, false);
});

test('lua_menu_sync refreshes user-specific menu access when the global revision matches', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Rev Test', description: '', accessType: 'free'
  })).json();
  await post('lua_menu_publish', { id: menuId, published: true });

  const first = await (await post('lua_menu_sync', { luaMenuRevision: 0 }, 'a')).json();
  const second = await (await post('lua_menu_sync', { luaMenuRevision: first.revision }, 'a')).json();
  assert.equal(second.unchanged, undefined);
  assert.equal(second.menus.length, 1);
  assert.equal(second.menus[0].id, menuId);
});

test('lua_menu_sync lists premium menus while keeping them locked until their key is redeemed', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Premium Menu', description: '', accessType: 'premium', productId: 'first'
  })).json();
  await post('lua_menu_publish', { id: menuId, published: true });

  const res = await (await post('lua_menu_sync', { luaMenuRevision: 0 }, 'a')).json();
  assert.equal(res.menus.length, 1);
  assert.equal(res.menus[0].id, menuId);
  assert.equal(res.menus[0].hasAccess, false);
  assert.equal(res.menus[0].keyRequired, true);
  assert.equal(res.menus[0].luaSha256, null);
  assert.equal(res.menus[0].luaSize, 0);
});

test('lua_menu_sync grants premium menu access only after its menu key is redeemed', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Premium Licensed', description: '', accessType: 'premium', productId: 'first'
  })).json();
  await post('lua_menu_publish', { id: menuId, published: true });

  const luaCode = 'print("premium")';
  await post('lua_menu_file_upload', {
    menuId, name: 'premium.lua',
    contentBase64: Buffer.from(luaCode).toString('base64')
  });

  const productKey = await (await post('license_create', {
    productIds: ['first'], count: 1, days: 30, deviceLimit: 3
  })).json();
  await post('license_redeem', { licenseKey: productKey.keys[0] }, 'a');
  const beforeMenuKey=await (await post('lua_menu_sync',{luaMenuRevision:0},'a')).json();
  assert.equal(beforeMenuKey.menus.length,1,'the premium catalog entry stays visible before redemption');
  assert.equal(beforeMenuKey.menus[0].hasAccess,false,'a product license alone must not grant menu access');
  assert.equal(beforeMenuKey.menus[0].keyRequired,true);
  assert.equal(beforeMenuKey.menus[0].luaSha256,null,'locked Lua metadata stays hidden');
  const menuKey=await (await post('lua_menu_key_create',{menuId,count:1},'admin')).json();
  await post('lua_menu_key_redeem',{key:menuKey.keys[0]},'a');

  const res = await (await post('lua_menu_sync', { luaMenuRevision: 0 }, 'a')).json();
  assert.equal(res.menus.length,1);
  assert.equal(res.menus[0].hasAccess, true);
  assert.ok(res.menus[0].luaSha256);
});

test('premium menu keys can be generated for every active premium menu and inactive menus are rejected', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save',{name:'Active reward',description:'',accessType:'premium',productId:'first'})).json();
  const result=await post('lua_menu_key_create',{menuId,count:2},'admin');
  assert.equal(result.status,200);
  assert.equal((await result.json()).keys.length,2);
  const { menuId:inactiveId }=await (await post('lua_menu_save',{name:'Paused reward',description:'',accessType:'premium',productId:'first',status:'maintenance'},'admin')).json();
  assert.equal((await post('lua_menu_key_create',{menuId:inactiveId,count:1},'admin')).status,400);
});
test('premium menu keys are single-use, private at rest and locked to the first account and device', async () => {
  const { post, postFromDevice, snapshot } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Download Premium', description: '', accessType: 'premium', productId:'first'
  })).json();
  await post('lua_menu_publish', { id: menuId, published: true });

  const luaCode = 'print("premium key download")';
  await post('lua_menu_file_upload', {
    menuId, name: 'premium-key.lua',
    contentBase64: Buffer.from(luaCode).toString('base64')
  });

  const generated = await (await post('lua_menu_key_create', { menuId, count: 1, durationDays: 30 }, 'admin')).json();
  assert.equal(generated.keys.length, 1);
  assert.match(generated.keys[0], /^SMK-MENU-[A-F0-9]{48}$/);
  assert.equal(snapshot().luaMenuKeys[0].hash.includes(generated.keys[0]), false);
  assert.equal(JSON.stringify(snapshot().luaMenuKeys).includes(generated.keys[0]), false);
  const blocked = await post('lua_menu_download', { id: menuId }, 'a');
  assert.equal(blocked.status, 403);
  const redeemed = await post('lua_menu_key_redeem', { key: generated.keys[0] }, 'a');
  assert.equal(redeemed.status, 200);
  const sync = await (await post('lua_menu_sync', { luaMenuRevision: 0 }, 'a')).json();
  assert.equal(sync.menus[0].hasAccess, true);
  assert.equal(sync.menus[0].hasMenuKey, true);
  const res = await post('lua_menu_download', { id: menuId }, 'a');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.code, luaCode);
  assert.equal(body.name, 'Download Premium');
  assert.ok(body.sha256);

  assert.equal(snapshot().luaMenus[0].downloads, 1);
  const stolen = await post('lua_menu_key_redeem', { key: generated.keys[0] }, 'b');
  assert.equal(stolen.status, 409);
  const otherDevice = await post('lua_menu_key_redeem', { key: generated.keys[0], deviceId:'device-a-other' }, 'a');
  assert.equal(otherDevice.status, 403);
  const otherDeviceDownload = await post('lua_menu_download', { id:menuId, deviceId:'device-a-other' }, 'a');
  assert.equal(otherDeviceDownload.status, 403);
  assert.equal((await postFromDevice('lua_menu_key_redeem',{key:generated.keys[0]},'a','device-a-new-session')).status,409);
  assert.equal((await postFromDevice('lua_menu_download',{id:menuId},'a','device-a-new-session')).status,403);
});

test('site Resgatar keys accepts SMK-MENU keys and lists the premium menu reward', async () => {
  const { post, postFromSite } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save',{name:'Site redeemed menu',description:'',accessType:'premium',productId:'first'})).json();
  await post('lua_menu_publish',{id:menuId,published:true});
  const { keys } = await (await post('lua_menu_key_create',{menuId,count:1},'admin')).json();
  const redeemed=await postFromSite('license_redeem',{licenseKey:' '+keys[0]+' '},'a');
  assert.equal(redeemed.status,200,await redeemed.clone().text());
  assert.match((await redeemed.json()).message,/Site redeemed menu/);
  const siteRepeat=await postFromSite('lua_menu_key_redeem',{key:keys[0]},'a');
  assert.equal(siteRepeat.status,200,await siteRepeat.clone().text());
  const sync=await (await postFromSite('sync',{},'a')).json();
  assert.equal(sync.luaMenuRewards.length,1);
  assert.equal(sync.luaMenuRewards[0].name,'Site redeemed menu');
  assert.equal(sync.luaMenuRewards[0].status,'active');
});
test('site-redeemed premium menu syncs to the authenticated executor and binds its first device', async () => {
  const { post, postFromSite, postFromDevice, snapshot } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save',{name:'Site to executor menu',description:'',accessType:'premium',productId:'first'})).json();
  await post('lua_menu_publish',{id:menuId,published:true});
  await post('lua_menu_file_upload',{menuId,name:'site-to-executor.lua',contentBase64:Buffer.from('print("ok")').toString('base64')});
  const { keys } = await (await post('lua_menu_key_create',{menuId,count:1},'admin')).json();
  const redeem = await postFromSite('lua_menu_key_redeem',{key:keys[0]});
  assert.equal(redeem.status,200,await redeem.clone().text());
  assert.equal(snapshot().luaMenuEntitlements[0].deviceFingerprint,null);
  const sync = await postFromDevice('lua_menu_sync',{luaMenuRevision:0},'a','first-real-executor');
  assert.equal(sync.status,200,await sync.clone().text());
  const body=await sync.json();
  assert.equal(body.menus[0].hasAccess,true);
  assert.equal(body.menus[0].hasLua,true);
  const fingerprint=(await import('node:crypto')).createHash('sha256').update('first-real-executor').digest('hex');
  assert.equal(snapshot().luaMenuEntitlements[0].deviceFingerprint,fingerprint);
  const other=await postFromDevice('lua_menu_download',{id:menuId},'a','second-executor');
  assert.equal(other.status,403);
});
test('executor can redeem a premium menu key using its authenticated web-issued session and binds that device', async () => {
  const { post, postWebSessionFromExecutor, snapshot } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {name:'Executor session key',description:'',accessType:'premium',productId:'first'})).json();
  await post('lua_menu_publish',{id:menuId,published:true});
  const { keys } = await (await post('lua_menu_key_create',{menuId,count:1},'admin')).json();
  const deviceId='device-web-executor';
  const redeemed=await postWebSessionFromExecutor('lua_menu_key_redeem',{key:keys[0]},'a',deviceId);
  assert.equal(redeemed.status,200,await redeemed.clone().text());
  const grant=snapshot().luaMenuEntitlements[0];
  assert.equal(grant.userId,'a');
  assert.equal(grant.deviceFingerprint,(await import('node:crypto')).createHash('sha256').update(deviceId).digest('hex'));
  const upgradedSession=snapshot().sessions.find(item=>item.origin==='exe'&&item.deviceFingerprint===grant.deviceFingerprint);
  assert.ok(upgradedSession,'successful redemption should promote the session for menu sync and download');
  assert.equal((await postWebSessionFromExecutor('lua_menu_key_redeem',{key:keys[0]},'a','another-device')).status,409);
});
test('first executor key redemption repairs an old device fingerprint when the account has no menu grants', async () => {
  const { post, postFromDevice, snapshot } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save',{name:'Legacy executor key',description:'',accessType:'premium',productId:'first'})).json();
  const { keys } = await (await post('lua_menu_key_create',{menuId,count:1},'admin')).json();
  const response=await postFromDevice('lua_menu_key_redeem',{key:keys[0]},'a','device-after-update');
  assert.equal(response.status,200,await response.clone().text());
  const fingerprint=(await import('node:crypto')).createHash('sha256').update('device-after-update').digest('hex');
  assert.ok(snapshot().sessions.find(item=>item.origin==='exe'&&item.deviceFingerprint===fingerprint));
});
test('menu key redemption deadline and revocation are enforced', async () => {
  const { post, advanceTimeKeepingSessions } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {name:'Key lifecycle',description:'',accessType:'premium',productId:'first'})).json();
  await post('lua_menu_publish',{id:menuId,published:true});
  const [lateKey] = (await (await post('lua_menu_key_create',{menuId,count:1,redeemByDays:1},'admin')).json()).keys;
  advanceTimeKeepingSessions(2*86400000);
  assert.equal((await post('lua_menu_key_redeem',{key:lateKey},'a')).status,410);
  const created=await (await post('lua_menu_key_create',{menuId,count:1,durationDays:30},'admin')).json();
  const list=await (await post('lua_menu_key_list',{menuId},'admin')).json();
  assert.equal(list.keys.length,2);
  assert.equal(Object.hasOwn(list.keys[0],'hash'),false);
  const keyId=list.keys.find(item=>item.status==='active').id;
  await post('lua_menu_key_redeem',{key:created.keys[0]},'a');
  await post('lua_menu_key_revoke',{id:keyId},'admin');
  assert.equal((await post('lua_menu_download',{id:menuId},'a')).status,403);
  const rewards=await (await post('lua_menu_rewards',{},'a')).json();
  assert.equal(rewards.rewards[0].status,'revoked');
});

test('timed menu access expires in sync and at download authorization', async () => {
  const { post, advanceTimeKeepingSessions } = integrationFixture();
  const {menuId}=await (await post('lua_menu_save',{name:'Timed menu',description:'',accessType:'premium',productId:'first'})).json();
  await post('lua_menu_publish',{id:menuId,published:true});
  await post('lua_menu_file_upload',{menuId,name:'timed.lua',contentBase64:Buffer.from('print(1)').toString('base64')});
  const {keys}=await (await post('lua_menu_key_create',{menuId,count:1,durationDays:1},'admin')).json();
  await post('lua_menu_key_redeem',{key:keys[0]},'a');
  const before=await (await post('lua_menu_sync',{luaMenuRevision:0},'a')).json();
  assert.equal(before.menus[0].hasAccess,true);
  advanceTimeKeepingSessions(2*86400000);
  const after=await (await post('lua_menu_sync',{luaMenuRevision:before.revision},'a')).json();
  assert.equal(after.unchanged,undefined);
  assert.deepEqual(after.menus,[]);
  assert.equal((await post('lua_menu_download',{id:menuId},'a')).status,403);
});

test('free menu download is open to every account without creating or redeeming a key', async () => {
  const {post}=integrationFixture();
  const {menuId}=await (await post('lua_menu_save',{name:'Free for all',description:'',accessType:'free'})).json();
  await post('lua_menu_publish',{id:menuId,published:true});
  const code='print("free")';
  await post('lua_menu_file_upload',{menuId,name:'free.lua',contentBase64:Buffer.from(code).toString('base64')});
  const users=await Promise.all([post('lua_menu_sync',{luaMenuRevision:0},'a'),post('lua_menu_sync',{luaMenuRevision:0},'b')]);
  for(const response of users){const body=await response.json();assert.equal(body.menus[0].hasAccess,true);assert.equal(body.menus[0].keyRequired,false);}
  assert.equal((await post('lua_menu_download',{id:menuId},'a')).status,200);
  assert.equal((await post('lua_menu_download',{id:menuId},'b')).status,200);
});

test('download premium lua menu blocked without license', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Premium Block', description: '', accessType: 'premium', productId: 'first'
  })).json();
  await post('lua_menu_publish', { id: menuId, published: true });

  const luaCode = 'print("premium only")';
  await post('lua_menu_file_upload', {
    menuId, name: 'p.lua',
    contentBase64: Buffer.from(luaCode).toString('base64')
  });

  const res = await post('lua_menu_download', { id: menuId }, 'a');
  assert.equal(res.status, 403);
});

test('download premium lua menu requires a redeemed menu key', async () => {
  const { post } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Premium OK', description: '', accessType: 'premium', productId: 'first'
  })).json();
  await post('lua_menu_publish', { id: menuId, published: true });

  const luaCode = 'print("premium access granted")';
  await post('lua_menu_file_upload', {
    menuId, name: 'ok.lua',
    contentBase64: Buffer.from(luaCode).toString('base64')
  });

  const productKey = await (await post('license_create', {
    productIds: ['first'], count: 1, days: 30, deviceLimit: 3
  })).json();
  await post('license_redeem', { licenseKey: productKey.keys[0] }, 'a');

  const blocked = await post('lua_menu_download', { id: menuId }, 'a');
  assert.equal(blocked.status,403);
  const menuKey=await (await post('lua_menu_key_create',{menuId,count:1},'admin')).json();
  await post('lua_menu_key_redeem',{key:menuKey.keys[0]},'a');
  const res = await post('lua_menu_download', { id: menuId }, 'a');
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.code, luaCode);
});

test('delete a lua menu', async () => {
  const { post, snapshot } = integrationFixture();
  const { menuId } = await (await post('lua_menu_save', {
    name: 'Delete Me', description: '', accessType: 'free'
  })).json();
  assert.equal(snapshot().luaMenus.length, 1);

  const res = await post('lua_menu_delete', { id: menuId });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).message, 'Menu removido.');
  assert.equal(snapshot().luaMenus.length, 0);
});

test('delete non-existent menu returns 404', async () => {
  const { post } = integrationFixture();
  const res = await post('lua_menu_delete', { id: 'ghost' });
  assert.equal(res.status, 404);
});

test('premium menu save validates product exists', async () => {
  const { post } = integrationFixture();
  const res = await post('lua_menu_save', {
    name: 'Bad Product', description: '', accessType: 'premium', productId: 'nonexistent'
  });
  assert.equal(res.status, 400);
});

test('save rejects invalid accessType', async () => {
  const { post } = integrationFixture();
  const res = await post('lua_menu_save', {
    name: 'Bad Type', description: '', accessType: 'vip'
  });
  assert.equal(res.status, 400);
});

test('save rejects missing name', async () => {
  const { post } = integrationFixture();
  const res = await post('lua_menu_save', {
    name: '', description: '', accessType: 'free'
  });
  assert.equal(res.status, 400);
});

test('luaMenus appear in sync/me response', async () => {
  const { post } = integrationFixture();
  await post('lua_menu_save', {
    name: 'Sync Visible', description: '', accessType: 'free'
  });

  const res = await (await post('sync')).json();
  assert.ok(Array.isArray(res.luaMenus));
  assert.ok(typeof res.luaMenuRevision === 'number');
});
