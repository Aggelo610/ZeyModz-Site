import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createAuthHandler } from '../server/auth.mjs';

const secret='stream-test-auth-secret-that-is-longer-than-32';
function fixture({ably=true,turn=false}={}){
 const now=1_800_000_000_000,owner={id:'owner-id',username:'Smoke',role:'owner',sessionVersion:0},viewer={id:'viewer-id',username:'Viewer',role:'client',sessionVersion:0},third={id:'third-id',username:'Third',role:'client',sessionVersion:0},admin={id:'admin-id',username:'Admin',role:'admin',sessionVersion:0},ownerToken='owner-session-token',viewerToken='viewer-session-token',thirdToken='third-session-token',adminToken='admin-session-token';
 let state={schema:1,revision:0,users:[owner,viewer,third,admin],sessions:[{id:'owner-session',hash:createHash('sha256').update(ownerToken).digest('hex'),userId:owner.id,version:0,expiresAt:now+86400000},{id:'viewer-session',hash:createHash('sha256').update(viewerToken).digest('hex'),userId:viewer.id,version:0,expiresAt:now+86400000},{id:'third-session',hash:createHash('sha256').update(thirdToken).digest('hex'),userId:third.id,version:0,expiresAt:now+86400000},{id:'admin-session',hash:createHash('sha256').update(adminToken).digest('hex'),userId:admin.id,version:0,expiresAt:now+86400000}],products:[],licenses:[],posts:[],releases:[],tickets:[],audit:[],rates:{},mailTokens:[]},etag=0;
 const store={async getWithMetadata(){return{data:structuredClone(state),etag:String(etag)};},async setJSON(_key,value,condition){if(condition.onlyIfMatch!==undefined&&String(condition.onlyIfMatch)!==String(etag))return{modified:false};state=structuredClone(value);etag++;return{modified:true,etag:String(etag)};},snapshot:()=>structuredClone(state),updateForTest(fn){state=fn(structuredClone(state));etag++;}};
 const handler=createAuthHandler({getStore:()=>store,now:()=>now,env:{AUTH_SECRET:secret,...(ably?{ABLY_API_KEY:'ably-test-key'}:{}),...(turn?{TURN_URLS:'turn:relay.test:3478,turns:relay.test:5349',TURN_SHARED_SECRET:'test-turn-shared-secret'}:{}),PUBLIC_SITE_URL:'https://smoke.test',REQUIRE_DISCORD_AUTH:'false'},createTokenRequest:async params=>({clientId:params.clientId,ttl:params.ttl,capability:JSON.parse(params.capability)}),publishStreamMessage:async()=>true});
 const call=(action,body={},token=ownerToken)=>handler(new Request('https://smoke.test/api/auth',{method:'POST',headers:{'content-type':'application/json',authorization:`Bearer ${token}`},body:JSON.stringify({action,...body})}));
 return{call,store,ownerToken,viewerToken,thirdToken,adminToken};
}

test('creates share rooms with random invite, authenticated signaling and owner-only room controls',async()=>{
 const {call,store,viewerToken}=fixture(),created=await call('stream_create',{title:'Sala Smoke',visibility:'link'}),body=await created.json();assert.equal(created.status,201);assert.match(body.room.id,/^[A-Za-z0-9_-]{20,40}$/);assert.match(body.link,/dashboard#chat\/stream\//);assert.equal(body.room.status,'waiting');
 const join=await call('stream_join',{roomId:body.room.id},viewerToken),joined=await join.json();assert.equal(joined.room.ownerId,'owner-id');assert.ok(joined.iceServers.some(server=>server.urls.startsWith('stun:')));
 const auth=await call('stream_token',{roomId:body.room.id},viewerToken),grant=await auth.json();assert.equal(auth.status,200);assert.equal(grant.clientId,'viewer-id');assert.deepEqual(grant.tokenRequest.capability[`smoke:stream:${body.room.id}`],['subscribe','presence']);assert.deepEqual(grant.tokenRequest.capability[`smoke:stream:${body.room.id}:user:viewer-id`],['subscribe']);
 const denied=await call('stream_end',{roomId:body.room.id},viewerToken);assert.equal(denied.status,403);assert.equal(store.snapshot().streamRooms.length,1);
});

test('allows two simultaneous presenters and rejects a third presenter',async()=>{
 const {call,viewerToken,thirdToken,store}=fixture(),created=await call('stream_create',{title:'Sala da comunidade',visibility:'link'}),room=(await created.json()).room;
 const joined=await call('stream_join',{roomId:room.id},viewerToken);assert.equal(joined.status,200);
 const thirdJoin=await call('stream_join',{roomId:room.id},thirdToken);assert.equal(thirdJoin.status,200);
 await call('stream_join',{roomId:room.id});
 const viewerRoom=await call('stream_heartbeat',{roomId:room.id,live:true,viewerCount:0},viewerToken),first=(await viewerRoom.json()).room;
 assert.equal(viewerRoom.status,200);assert.equal(first.status,'live');assert.equal(first.activeStreams.length,1);assert.equal(first.activeStreams[0].userId,'viewer-id');
 const ownerTakeover=await call('stream_heartbeat',{roomId:room.id,live:true,viewerCount:0});assert.equal(ownerTakeover.status,200);assert.equal((await ownerTakeover.json()).room.activeStreams.length,2);
 const thirdTakeover=await call('stream_heartbeat',{roomId:room.id,live:true,viewerCount:0},thirdToken);assert.equal(thirdTakeover.status,409);
 const people=await call('stream_presence',{roomId:room.id},viewerToken);assert.equal((await people.json()).participants.length,3);
 const broadcastStop=await call('stream_signal_send',{roomId:room.id,signal:{type:'stopped',to:'*'}},viewerToken);assert.equal(broadcastStop.status,200);
 const stopped=await call('stream_heartbeat',{roomId:room.id,live:false,viewerCount:0},viewerToken);assert.equal((await stopped.json()).room.activeStreams.length,1);assert.equal(store.snapshot().streamRooms[0].status,'live');
 await call('stream_heartbeat',{roomId:room.id,live:false,viewerCount:0});assert.equal(store.snapshot().streamRooms[0].status,'waiting');
 const left=await call('stream_leave',{roomId:room.id},viewerToken);assert.equal((await left.json()).left,true);assert.ok(store.snapshot().audit.some(event=>event.action==='stream_leave'&&event.userId==='viewer-id'));
 const viewerRoomCreated=await call('stream_create',{title:'Minha própria sala',visibility:'link'},viewerToken);assert.equal(viewerRoomCreated.status,201);assert.equal((await viewerRoomCreated.json()).room.ownerId,'viewer-id');const duplicate=await call('stream_create',{title:'Sala duplicada'},viewerToken);assert.equal(duplicate.status,409);assert.match((await duplicate.json()).message,/uma sala ativa/i);
});

test('active publisher keeps signaling authorized during a short presence-lease gap',async()=>{
 const {call,store,viewerToken}=fixture(),created=await call('stream_create',{title:'Sala com reconexão',visibility:'link'}),room=(await created.json()).room;
 await call('stream_join',{roomId:room.id});await call('stream_join',{roomId:room.id},viewerToken);
 assert.equal((await call('stream_heartbeat',{roomId:room.id,live:true,viewerCount:0},viewerToken)).status,200);
 store.updateForTest(state=>({...state,streamMembers:state.streamMembers.filter(member=>member.userId!=='viewer-id')}));
 const offer=await call('stream_signal_send',{roomId:room.id,signal:{type:'offer',to:'viewer-id',sdp:{type:'offer',sdp:'v=0'}}});assert.equal(offer.status,200);
 const received=await call('stream_signal_poll',{roomId:room.id,after:0},viewerToken);assert.equal(received.status,200);assert.equal((await received.json()).messages[0].data.type,'offer');
 const candidate=await call('stream_signal_send',{roomId:room.id,signal:{type:'ice',to:'owner-id',candidate:{candidate:'candidate:1'}}},viewerToken);assert.equal(candidate.status,200);
});

test('password rooms reject access until the correct password is supplied',async()=>{
 const {call,viewerToken}=fixture(),created=await call('stream_create',{title:'Privada',visibility:'password',password:'senha-forte'}),body=await created.json();
 const rejected=await call('stream_join',{roomId:body.room.id},viewerToken);assert.equal(rejected.status,403);assert.match((await rejected.json()).message,/senha/i);
 const admitted=await call('stream_join',{roomId:body.room.id,password:'senha-forte'},viewerToken);assert.equal(admitted.status,200);
 const reconnect=await call('stream_join',{roomId:body.room.id},viewerToken);assert.equal(reconnect.status,200);
});

test('one active room per account is enforced atomically, while admin exception is configurable',async()=>{
 const {call,viewerToken,adminToken}=fixture();
 const attempts=await Promise.all([call('stream_create',{title:'Sala A'},viewerToken),call('stream_create',{title:'Sala B'},viewerToken)]);
 assert.deepEqual(attempts.map(response=>response.status).sort(),[201,409]);
 const blocked=await call('stream_admin_list',{},viewerToken);assert.equal(blocked.status,403);
 const saved=await call('stream_admin_settings',{maxParticipants:6,maxPublishers:3,adminMultiRoom:true},adminToken);assert.equal(saved.status,200);
 const first=await call('stream_create',{title:'Admin A'},adminToken),second=await call('stream_create',{title:'Admin B'},adminToken);assert.equal(first.status,201);assert.equal(second.status,201);
 const settings=await call('stream_admin_list',{},adminToken),body=await settings.json();assert.equal(body.settings.maxParticipants,6);assert.equal(body.settings.maxPublishers,3);assert.equal(body.rooms.length,3);
});

test('room invite visibility, participant capacity, owner delete and access control',async()=>{
 const {call,viewerToken,thirdToken,store}=fixture(),created=await call('stream_create',{title:'Por convite',visibility:'link',maxParticipants:2}),room=(await created.json()).room;
 const list=await call('stream_rooms',{},viewerToken);assert.equal((await list.json()).rooms.length,0);
 assert.equal((await call('stream_join',{roomId:room.id},viewerToken)).status,200);
 const full=await call('stream_join',{roomId:room.id},thirdToken);assert.equal(full.status,409);
 const denied=await call('stream_delete',{roomId:room.id,confirm:true},viewerToken);assert.equal(denied.status,403);
 const needConfirm=await call('stream_delete',{roomId:room.id});assert.equal(needConfirm.status,400);
 const deleted=await call('stream_delete',{roomId:room.id,confirm:true});assert.equal(deleted.status,200);assert.equal(store.snapshot().streamRooms.length,0);assert.equal(store.snapshot().streamMembers.length,0);
 const gone=await call('stream_join',{roomId:room.id},viewerToken);assert.equal(gone.status,404);
});

test('public rooms are discoverable, active presence expires, and admin settings are validated',async()=>{
 const {call,viewerToken,adminToken}=fixture(),created=await call('stream_create',{title:'Pública',visibility:'public'}),room=(await created.json()).room;
 const list=await call('stream_rooms',{},viewerToken);assert.equal((await list.json()).rooms[0].id,room.id);
 await call('stream_join',{roomId:room.id},viewerToken);const people=await call('stream_presence',{roomId:room.id},viewerToken);assert.equal((await people.json()).participants.length,1);
 const invalid=await call('stream_admin_settings',{maxParticipants:5,maxPublishers:6},adminToken);assert.equal(invalid.status,400);
});

test('room transmission and microphone permissions are enforced by the server for every participant',async()=>{
 const {call,viewerToken,store}=fixture(),created=await call('stream_create',{title:'Permissões da sala',visibility:'public'}),room=(await created.json()).room;
 assert.equal((await call('stream_join',{roomId:room.id},viewerToken)).status,200);
 store.updateForTest(state=>({...state,streamRooms:state.streamRooms.map(item=>item.id===room.id?{...item,allowTransmit:false,allowMicrophone:false}:item)}));
 const transmit=await call('stream_heartbeat',{roomId:room.id,live:true,viewerCount:0},viewerToken);assert.equal(transmit.status,403);assert.match((await transmit.json()).message,/desativou o compartilhamento/i);
 const mic=await call('stream_presence',{roomId:room.id,micEnabled:true},viewerToken);assert.equal(mic.status,403);assert.match((await mic.json()).message,/desativou os microfones/i);
 const listen=await call('stream_presence',{roomId:room.id,micEnabled:false},viewerToken);assert.equal(listen.status,200);const presence=await listen.json();assert.equal(presence.allowTransmit,false);assert.equal(presence.allowMicrophone,false);
});

test('TURN credentials are short-lived and issued by the server when a relay is configured',async()=>{
 const {call,viewerToken}=fixture({turn:true}),created=await call('stream_create',{title:'Sala com relay',visibility:'public'}),room=(await created.json()).room;
 await call('stream_join',{roomId:room.id},viewerToken);const response=await call('stream_join',{roomId:room.id},viewerToken),body=await response.json();
 assert.equal(response.status,200);const relay=body.iceServers.find(server=>Array.isArray(server.urls));assert.deepEqual(relay.urls,['turn:relay.test:3478','turns:relay.test:5349']);assert.match(relay.username,/^\d+:viewer-id$/);assert.ok(relay.credential);assert.equal(JSON.stringify(body).includes('test-turn-shared-secret'),false);
});

test('owner can remove or block participants; removed sessions receive a terminal signal and cannot rejoin',async()=>{
 const {call,viewerToken,thirdToken}=fixture(),created=await call('stream_create',{title:'Sala moderada',visibility:'public'}),room=(await created.json()).room;
 await call('stream_join',{roomId:room.id},viewerToken);await call('stream_join',{roomId:room.id});
 const denied=await call('stream_member_action',{roomId:room.id,userId:'viewer-id',operation:'block'},viewerToken);assert.equal(denied.status,403);
 const blocked=await call('stream_member_action',{roomId:room.id,userId:'viewer-id',operation:'block'});assert.equal(blocked.status,200);
 const signal=await call('stream_signal_poll',{roomId:room.id,after:0},viewerToken),signalBody=await signal.json();assert.equal(signal.status,200);assert.ok(signalBody.messages.some(message=>message.data.type==='removed'));
 const rejected=await call('stream_join',{roomId:room.id},viewerToken);assert.equal(rejected.status,403);
 await call('stream_member_action',{roomId:room.id,userId:'viewer-id',operation:'unblock'});assert.equal((await call('stream_join',{roomId:room.id},viewerToken)).status,200);
 await call('stream_join',{roomId:room.id},thirdToken);const remove=await call('stream_member_action',{roomId:room.id,userId:'third-id',operation:'remove'});assert.equal(remove.status,200);
});

test('rooms and authenticated WebRTC signaling work through PostgreSQL polling without Ably',async()=>{
 const {call,viewerToken}=fixture({ably:false}),created=await call('stream_create',{title:'Sala sem Ably',visibility:'link'}),room=(await created.json()).room;
 assert.equal(created.status,201);
 const rooms=await call('stream_rooms');assert.equal(rooms.status,200);assert.equal((await rooms.json()).rooms[0].id,room.id);
 const joined=await call('stream_join',{roomId:room.id},viewerToken);assert.equal(joined.status,200);
 await call('stream_join',{roomId:room.id});
 const transport=await call('stream_token',{roomId:room.id},viewerToken);assert.equal((await transport.json()).transport,'polling');
 const joinSignal=await call('stream_signal_send',{roomId:room.id,signal:{type:'join',to:'owner-id'}},viewerToken);assert.equal(joinSignal.status,200);
 const ownerPoll=await call('stream_signal_poll',{roomId:room.id,after:0});const received=await ownerPoll.json();assert.equal(ownerPoll.status,200);assert.equal(received.messages[0].clientId,'viewer-id');assert.equal(received.messages[0].data.type,'join');
 const viewerPoll=await call('stream_signal_poll',{roomId:room.id,after:0},viewerToken);assert.equal((await viewerPoll.json()).messages.length,0);
 const answer=await call('stream_signal_send',{roomId:room.id,signal:{type:'offer',to:'viewer-id',sdp:{type:'offer',sdp:'v=0'}}});assert.equal(answer.status,200);
 const viewerOffer=await call('stream_signal_poll',{roomId:room.id,after:0},viewerToken);assert.equal((await viewerOffer.json()).messages[0].data.sdp.type,'offer');
 const denied=await call('stream_signal_send',{roomId:room.id,signal:{type:'offer',to:'stranger-id',sdp:{type:'offer',sdp:'v=0'}}});assert.equal(denied.status,403);
});
