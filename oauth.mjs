import { randomBytes, randomUUID, createHash } from 'node:crypto';
const sha = value => createHash('sha256').update(value).digest('hex');
const normName = value => String(value || '').trim().toLowerCase();
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const providers = {
  google: { prefix: 'GOOGLE', authorize: 'https://accounts.google.com/o/oauth2/v2/auth', token: 'https://oauth2.googleapis.com/token', user: 'https://openidconnect.googleapis.com/v1/userinfo', scope: 'openid email profile', pkce: true },
  discord: { prefix: 'DISCORD', authorize: 'https://discord.com/oauth2/authorize', token: 'https://discord.com/api/oauth2/token', user: 'https://discord.com/api/users/@me', scope: 'identify', pkce: false },
};
const cookieValue = req => (req.headers.get('cookie') || '').split(';').map(s => s.trim()).find(s => s.startsWith('smoke_oauth='))?.slice('smoke_oauth='.length);
const output = body => new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
export function oauthOptions(env) { return Object.fromEntries(Object.entries(providers).map(([name,p]) => [name, !!(env[`${p.prefix}_CLIENT_ID`] && env[`${p.prefix}_CLIENT_SECRET`] && env.PUBLIC_SITE_URL)])); }
export function createOAuth({ read, mutate, auth, env, now, rate, audit, publicUser, hashPassword, checkTotp, accountAllowed, fetchRemote = fetch }) {
  function origin(request) { let url; try { url = new URL(env.PUBLIC_SITE_URL); } catch { fail(503, 'Configure PUBLIC_SITE_URL para o login social.'); } if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))) fail(503, 'Configure uma URL HTTPS válida.'); if (new URL(request.url).origin !== url.origin) fail(403, 'Use o endereço oficial da plataforma para entrar.'); return url.origin; }
  const cookie = (value, request, clear = false) => `smoke_oauth=${value}; HttpOnly; SameSite=Lax; Path=/api/auth; Max-Age=${clear ? 0 : 600}${new URL(request.url).protocol === 'https:' ? '; Secure' : ''}`;
  const redirect = (url, request, binding = null, clear = false) => new Response(null, { status: 303, headers: { Location: url, 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', ...(binding !== null ? { 'Set-Cookie': cookie(binding,request,clear) } : {}) } });
  async function start(request, provider, linkingUser = null, linkingSession = null, purpose = 'login', scope = null, qrPairId = null) {
    const p = providers[provider]; if (!p || !oauthOptions(env)[provider]) fail(503, 'Este login social ainda não foi configurado.');
    if (qrPairId && !/^[a-f0-9]{32}$/i.test(qrPairId)) fail(400, 'Esta tentativa de login com QR é inválida.');
    const root = origin(request), state = randomBytes(32).toString('base64url'), binding = randomBytes(32).toString('base64url'), verifier = randomBytes(48).toString('base64url');
    const callback = `${root}/api/auth?oauth=${provider}&stage=callback`;
    const qrHash = qrPairId ? sha(qrPairId) : null;
    await mutate(s => { rate(s, request.headers.get('x-nf-client-connection-ip') || 'local', 'oauth_start', now(), 30); if(qrHash){const pair=s.qrLogins?.find(item=>item.hash===qrHash&&item.status==='pending'&&item.until>now());if(!pair)fail(400,'Este QR expirou. Gere outro no computador.');if(pair.provider&&pair.provider!==provider)fail(400,'Este login foi iniciado com outro provedor. Gere uma nova solicitação.');} s.oauthFlows ||= []; s.oauthFlows = s.oauthFlows.filter(f => f.until > now()); s.oauthFlows.push({ hash: sha(state), bindingHash: sha(binding), provider, verifier, callback, purpose: qrHash ? 'qr_login' : purpose, qrHash, userId: linkingUser?.id || null, sessionId: linkingSession?.id || null, version: linkingUser?.sessionVersion || 0, until: now() + 600000 }); });
    const url = new URL(p.authorize); for (const [key,value] of Object.entries({ client_id: env[`${p.prefix}_CLIENT_ID`], redirect_uri: callback, response_type: 'code', scope: scope || p.scope, state })) url.searchParams.set(key,value);
    if (p.pkce) { url.searchParams.set('code_challenge',createHash('sha256').update(verifier).digest('base64url')); url.searchParams.set('code_challenge_method','S256'); }
    if (linkingUser) return output({ success: true, url: url.href, provider, linking: true, binding }).clone();
    return redirect(url.href,request,binding);
  }
  async function startLink(request, input) {
    const { state } = await read(), { user, session } = auth(state,request,now());
    if (user.totpSecret && !checkTotp(user.totpSecret,input.code,now())) fail(400,'Informe seu código de dois fatores para vincular.');
    // start() returns a binding internally; strip it from JSON and send only an HttpOnly cookie.
    const started = await start(request,input.provider,user,session), body = await started.json(), binding = body.binding; delete body.binding;
    return new Response(JSON.stringify(body), { headers: { 'Content-Type':'application/json', 'Cache-Control':'no-store', 'Set-Cookie':cookie(binding,request) } });
  }
  async function startGuildRejoin(request) {
    if (!env.DISCORD_BOT_TOKEN || !/^\d{17,20}$/.test(String(env.DISCORD_GUILD_ID || ''))) fail(503,'A reconexão ao Discord ainda não foi configurada pelo proprietário.');
    const { state } = await read(), { user, session } = auth(state,request,now());
    if (!(user.identities || []).some(i => i.provider === 'discord')) fail(409,'Vincule sua conta Discord primeiro em Perfil e segurança.');
    const started = await start(request,'discord',user,session,'guild_rejoin','identify guilds.join'), body = await started.json(), binding = body.binding; delete body.binding;
    return new Response(JSON.stringify(body), { headers: { 'Content-Type':'application/json', 'Cache-Control':'no-store', 'Set-Cookie':cookie(binding,request) } });
  }
  async function callback(request, provider) {
    const root = origin(request), url = new URL(request.url), p = providers[provider]; if (!p || !oauthOptions(env)[provider]) fail(503,'Login social indisponível.');
    const binding = cookieValue(request), state = url.searchParams.get('state'), code = url.searchParams.get('code');
    if (!binding || !state) fail(400,'A tentativa de login expirou. Comece novamente.');
    const flow = await mutate(s => { const f = (s.oauthFlows || []).find(f => f.hash === sha(state) && f.bindingHash === sha(binding) && f.provider === provider && f.until > now()); if (!f) fail(400,'Tentativa de login inválida ou já utilizada.'); s.oauthFlows = s.oauthFlows.filter(x => x !== f); return f; });
    if (url.searchParams.has('error') || !code) return redirect(`${root}/login.html?${flow.purpose==='qr_login'?'qr=1&':''}oauthError=${encodeURIComponent('A autorização foi cancelada.')}`,request,'',true);
    const params = new URLSearchParams({ grant_type:'authorization_code', code, redirect_uri:flow.callback, client_id:env[`${p.prefix}_CLIENT_ID`], client_secret:env[`${p.prefix}_CLIENT_SECRET`] }); if(p.pkce)params.set('code_verifier',flow.verifier);
    const response = await fetchRemote(p.token,{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:params.toString(),signal:AbortSignal.timeout(12000)});
    if(!response.ok){let providerCode='unknown';try{providerCode=String((await response.clone().json()).error||'unknown').slice(0,64);}catch{}console.warn(`[smoke-oauth] ${provider} token exchange rejected: ${providerCode}`);fail(401,'O provedor recusou esta tentativa. Entre novamente.');} const tokens=await response.json(); if(!tokens.access_token)fail(401,'O provedor não retornou uma autorização válida.');
    const profileResponse = await fetchRemote(p.user,{headers:{Authorization:`Bearer ${tokens.access_token}`},signal:AbortSignal.timeout(12000)});if(!profileResponse.ok)fail(401,'Não foi possível confirmar sua identidade.');const profile=await profileResponse.json();
    const subject=String(provider==='google'?profile.sub||'':profile.id||''),email=String(profile.email||'').trim().toLowerCase(),verified=provider==='google'?profile.email_verified===true:profile.verified===true;
    if(!subject||subject.length>200||(provider==='google'&&(!verified||!/^\S+@\S+\.\S+$/.test(email)||email.length>254)))fail(403,'Não foi possível confirmar sua identidade.');
    if (flow.purpose === 'guild_rejoin') {
      if (provider !== 'discord' || !flow.userId || !tokens.access_token || !String(tokens.scope || '').split(/\s+/).includes('guilds.join')) fail(403,'A autorização para reconectar ao servidor não foi concedida.');
      const { state } = await read(), user = state.users.find(u => u.id === flow.userId), session = state.sessions.find(x => x.id === flow.sessionId && x.expiresAt > now());
      if (!user || !session || session.version !== flow.version || (user.sessionVersion || 0) !== flow.version || !accountAllowed(user,now())) fail(401,'Sua sessão expirou. Entre novamente.');
      const identity = (user.identities || []).find(i => i.provider === 'discord');
      if (!identity || identity.subject !== subject) fail(403,'Entre com a mesma conta Discord vinculada ao Smoke.');
      const joined = await fetchRemote(`https://discord.com/api/v10/guilds/${encodeURIComponent(env.DISCORD_GUILD_ID)}/members/${encodeURIComponent(subject)}`,{method:'PUT',headers:{Authorization:`Bot ${env.DISCORD_BOT_TOKEN}`,'Content-Type':'application/json'},body:JSON.stringify({access_token:tokens.access_token}),signal:AbortSignal.timeout(12000)});
      if (!joined.ok) fail(joined.status === 403 ? 503 : 502,joined.status === 403 ? 'O bot Smoke não tem acesso suficiente ao servidor. Contate o proprietário.' : 'O Discord não conseguiu adicionar você. Tente novamente.');
      await mutate(s=>{const current=s.users.find(u=>u.id===flow.userId), live=s.sessions.find(x=>x.id===flow.sessionId&&x.expiresAt>now());if(!current||!live||live.version!==flow.version||(current.sessionVersion||0)!==flow.version)fail(401,'Sua sessão expirou. Entre novamente.');current.discordGuildJoinedAt=now();audit(s,current,'discord_guild_rejoin',`${identity.discordName||'Discord'} (${subject})`,now());});
      return redirect(`${root}/dashboard.html?discordRejoin=success#profile`,request,'',true);
    }
    const discordName=provider==='discord'?String(profile.global_name||profile.username||'').trim().slice(0,100):null,suggestedName=provider==='discord'?String(profile.username||'').trim().slice(0,32):'',exchange=randomBytes(32).toString('base64url');
    await mutate(s=>{
      let user=s.users.find(u=>(u.identities||[]).some(i=>i.provider===provider&&i.subject===subject));
      if(flow.userId){const linking=s.users.find(u=>u.id===flow.userId),session=s.sessions.find(x=>x.id===flow.sessionId&&x.expiresAt>now());if(!linking||!session||session.version!==flow.version||(linking.sessionVersion||0)!==flow.version||!accountAllowed(linking,now()))fail(401,'Sua sessão de vinculação expirou.');if(user&&user.id!==linking.id)fail(409,'Esta identidade já está vinculada a outra conta.');user=linking;user.identities||=[];const identity=user.identities.find(i=>i.provider===provider&&i.subject===subject);if(identity){if(provider==='discord')identity.discordName=discordName;}else user.identities.push({provider,subject,...(provider==='discord'?{discordName}:{}),linkedAt:now()});audit(s,user,'oauth_link',provider==='discord'?`Discord ${discordName} (${subject})`:provider,now());return;}
      if(user&&provider==='discord'){const identity=user.identities.find(i=>i.provider===provider&&i.subject===subject);identity.discordName=discordName;}
      if(!user){if(provider==='google'&&(email===String(env.OWNER_EMAIL||'').trim().toLowerCase()||s.users.some(u=>u.email===email)))fail(409,'Este e-mail já possui conta ou está reservado. Entre pela senha e vincule o provedor em Perfil e segurança.');s.oauthExchanges||=[];s.oauthExchanges=s.oauthExchanges.filter(x=>x.until>now());s.oauthExchanges.push({hash:sha(exchange),bindingHash:sha(binding),provider,subject,email:provider==='google'?email:null,discordName,suggestedName,userId:null,version:0,qrHash:flow.qrHash||null,until:now()+120000});return;}
      if(!accountAllowed(user,now()))fail(403,'Conta bloqueada ou suspensa.');
      if((user.username.startsWith('google_')||user.username.startsWith('discord_'))&&!user.displayNameSet){s.oauthExchanges||=[];s.oauthExchanges=s.oauthExchanges.filter(x=>x.until>now());s.oauthExchanges.push({hash:sha(exchange),bindingHash:sha(binding),provider,subject,email:provider==='google'?email:null,discordName,suggestedName,userId:user.id,version:user.sessionVersion||0,needsUsername:true,qrHash:flow.qrHash||null,until:now()+120000});return;}
      s.oauthExchanges||=[];s.oauthExchanges=s.oauthExchanges.filter(x=>x.until>now());s.oauthExchanges.push({hash:sha(exchange),bindingHash:sha(binding),userId:user.id,version:user.sessionVersion||0,qrHash:flow.qrHash||null,until:now()+120000});
    });
    if(flow.userId)return redirect(`${root}/dashboard.html#profile`,request,'',true);
    return redirect(`${root}/login.html${flow.purpose==='qr_login'?'?qr=1':''}#oauth_code=${exchange}`,request);
  }
  async function complete(request,input){
    const binding=cookieValue(request);if(!binding)fail(401,'Sua tentativa de login expirou.');
    await mutate(s=>rate(s,request.headers.get('x-nf-client-connection-ip')||'local','oauth_complete',now(),20));
    const token=randomBytes(32).toString('base64url');
    const result=await mutate(s=>{
      const e=(s.oauthExchanges||[]).find(e=>e.hash===sha(String(input.exchangeCode))&&e.bindingHash===sha(binding)&&e.until>now());if(!e)fail(401,'Tentativa expirada ou inválida.');
      let u=s.users.find(u=>u.id===e.userId);if(u&&((u.sessionVersion||0)!==e.version||!accountAllowed(u,now())))fail(401,'Tentativa expirada ou acesso removido.');
      if(u?.totpSecret&&!checkTotp(u.totpSecret,input.code,now())){if(!input.code)return{success:true,requiresTotp:true};fail(401,'Código de dois fatores inválido.');}
      if(e.userId===null||e.needsUsername){
        const username=String(input.username||'').trim();
        if(!/^[A-Za-z0-9_.-]{4,32}$/.test(username))return{success:true,requiresUsername:true,suggestedName:/^[A-Za-z0-9_.-]{4,32}$/.test(e.suggestedName||'')?e.suggestedName:''};
        if(normName(username)===String(env.OWNER_USERNAME||'').trim().toLowerCase()||s.users.some(x=>x.id!==u?.id&&x.username.toLowerCase()===username.toLowerCase()))fail(409,'Este nome já está em uso. Escolha outro.');
        if(e.userId===null){u={id:randomUUID(),username,email:e.email,emailVerified:!!e.email,role:'client',createdAt:now(),sessionVersion:0,displayNameSet:true,identities:[{provider:e.provider,subject:e.subject,...(e.provider==='discord'?{discordName:e.discordName}:{})}]};s.users.push(u);audit(s,u,'oauth_register',e.provider==='discord'?`Discord ${e.discordName} (${e.subject})`:e.provider,now());}
        else {u.username=username;u.displayNameSet=true;const identity=u.identities?.find(i=>i.provider===e.provider&&i.subject===e.subject);if(identity&&e.provider==='discord')identity.discordName=e.discordName;}
        e.userId=u.id;e.version=u.sessionVersion||0;delete e.needsUsername;delete e.provider;delete e.subject;delete e.email;delete e.discordName;delete e.suggestedName;
      }
      s.oauthExchanges=s.oauthExchanges.filter(x=>x!==e);
      if(e.qrHash){
        const pair=(s.qrLogins||[]).find(item=>item.hash===e.qrHash&&item.status==='pending'&&item.until>now());
        if(!pair)fail(401,'O QR expirou antes de concluir a autorização. Gere outro no computador.');
        pair.status='approved';pair.userId=u.id;pair.version=u.sessionVersion||0;
        audit(s,u,'oauth_qr_approved',u.id,now());
        return{success:true,qrApproved:true};
      }
      s.sessions=s.sessions.filter(x=>x.expiresAt>now());s.sessions.push({id:randomUUID(),hash:sha(token),userId:u.id,version:u.sessionVersion||0,createdAt:now(),expiresAt:now()+7*86400000,device:'Navegador · login social'});
      const discord=(u.identities||[]).find(i=>i.provider==='discord');audit(s,u,'oauth_login',discord?`Discord ${discord.discordName||''} (${discord.subject})`:u.id,now());return{success:true,token,user:publicUser(u)};
    });
    const response=output(result);if(result.token||result.qrApproved)response.headers.set('Set-Cookie',cookie('',request,true));return response;
  }
  async function get(request){const url=new URL(request.url),provider=url.searchParams.get('oauth');if(request.method!=='GET'||!provider)return null;try{if(url.searchParams.get('stage')==='callback')return await callback(request,provider);if(url.searchParams.get('stage')==='qr_start')return await start(request,provider,null,null,'qr_login',null,url.searchParams.get('pair'));return await start(request,provider);}catch(error){console.error('[smoke-oauth] request failed',error?.name||'unknown',Number(error?.status)||0);const root=new URL(request.url).origin,qr=url.searchParams.get('stage')==='qr_start'?'qr=1&':'';return redirect(`${root}/login.html?${qr}oauthError=${encodeURIComponent(error.status?error.message:'Não foi possível concluir o login social.')}`,request,'',true);}}
  return { get, complete, startLink, startGuildRejoin };
}
