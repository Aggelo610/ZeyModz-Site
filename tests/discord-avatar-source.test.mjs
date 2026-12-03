import test from 'node:test';import assert from 'node:assert/strict';import {linkedDiscordAvatar} from '../server/discord-avatar-source.mjs';
const id='12345678901234567',other='12345678901234568',avatar=hash=>'https://cdn.discordapp.com/avatars/'+id+'/'+hash+'.png';
const user={id:'smoke',identities:[{provider:'discord',subject:id,avatarUrl:avatar('old'),avatarUpdatedAt:1}]};
test('avatar source uses current linked Discord ID',()=>assert.equal(linkedDiscordAvatar({},user),avatar('old')));
test('newer verified record replaces stale linked image',()=>assert.equal(linkedDiscordAvatar({discordAuthorizations:[{discordUserId:id,smokeUserId:'smoke',avatarUrl:avatar('new'),lastSyncedAt:2}]},user),avatar('new')));
test('record bound to another Smoke account is ignored',()=>assert.equal(linkedDiscordAvatar({discordAuthorizations:[{discordUserId:id,smokeUserId:'other',avatarUrl:avatar('new'),lastSyncedAt:2}]},user),avatar('old')));
test('avatar URL from another Discord ID is rejected',()=>assert.equal(linkedDiscordAvatar({},{...user,identities:[{provider:'discord',subject:id,avatarUrl:'https://cdn.discordapp.com/avatars/'+other+'/wrong.png'}]}),null));
test('no linked Discord returns fallback',()=>assert.equal(linkedDiscordAvatar({},{id:'smoke',identities:[]}),null));
test('external URL cannot be accepted as a Discord avatar',()=>assert.equal(linkedDiscordAvatar({},{...user,identities:[{provider:'discord',subject:id,avatarUrl:'https://example.com/picture.png'}]}),null));
