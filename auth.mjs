import { randomBytes, randomUUID, createHash, createHmac, scrypt as scryptCallback, timingSafeEqual, sign } from 'node:crypto';
import { promisify } from 'node:util';
import { initializeCatalog } from './catalog.mjs';
import { createOAuth, oauthOptions } from './oauth.mjs';
import { createChat } from './chat.mjs';
const scrypt = promisify(scryptCallback), DAY = 86400000;
const blank = () => ({ schema: 1, revision: 0, users: [], sessions: [], products: [], licenses: [], posts: [], releases: [], tickets: [], audit: [], rates: {}, mailTokens: [] });
const defaultDownloadGuide = () => ({
  title: 'Instale e aproveite a Smoke.',
  intro: 'Siga este guia para baixar o aplicativo com segurança, preparar o Windows e acessar seus produtos.',
  steps: [
    { title: 'Baixe seu aplicativo', body: 'Na aba Arquivos, abra o produto Smoke e baixe o pacote mais recente disponibilizado pela equipe.' },
    { title: 'Extraia o pacote', body: 'Clique com o botão direito no ZIP, escolha “Extrair tudo” e mantenha os arquivos juntos na mesma pasta. Não execute o programa de dentro do ZIP.' },
    { title: 'Abra e entre', body: 'Execute Smoke.exe (ou Smoke-Sincronizado.exe, se esse for o nome no seu pacote). Entre com sua conta Smoke e escolha um produto liberado para sua licença.' },
    { title: 'Mantenha seus arquivos', body: 'Não mova apenas o executável para outra pasta. Mantenha a pasta assets ao lado dele e baixe atualizações somente pela sua biblioteca Smoke.' }
  ],
  resources: [
    { name: 'Visual C++ Redistributable x64', description: 'Download oficial da Microsoft. O aplicativo atual não depende deste runtime para abrir; instale-o apenas se uma mensagem indicar VCRUNTIME ou MSVCP ausente.', url: 'https://aka.ms/vc14/vc_redist.x64.exe', badge: 'Opcional · Windows x64' },
    { name: 'DirectX End-User Runtime', description: 'Componente legado da Microsoft para aplicativos que pedem arquivos D3DX9 ou XAudio antigos. A interface atual da Smoke não usa DirectX; o pacote não atualiza nem substitui o DirectX do Windows.', url: 'https://www.microsoft.com/en-us/download/details.aspx?id=35', badge: 'Opcional · só se solicitado' }
  ]
});
function parseDownloadGuide(input) {
  const text = (value, max) => { const result = String(value ?? '').trim(); if (!result || result.length > max) fail(400, `Preencha os campos do tutorial (limite de ${max} caracteres).`); return result; };
  const steps = Array.isArray(input.steps) ? input.steps : [], resources = Array.isArray(input.resources) ? input.resources : [];
  if (steps.length < 1 || steps.length > 12 || resources.length > 12) fail(400, 'O tutorial aceita de 1 a 12 etapas e até 12 links.');
  return {
    title: text(input.title, 120), intro: text(input.intro, 500),
    steps: steps.map(item => ({ title: text(item.title, 120), body: text(item.body, 1600) })),
    resources: resources.map(item => {
      const url = text(item.url, 500); let parsed;
      try { parsed = new URL(url); } catch { fail(400, 'Um dos links do tutorial é inválido.'); }
      if (parsed.protocol !== 'https:') fail(400, 'Os links do tutorial precisam usar HTTPS.');
      return { name: text(item.name, 120), description: text(item.description, 600), url: parsed.href, badge: text(item.badge || 'Link oficial', 80) };
    })
  };
}
const norm = v => String(v || '').trim().toLowerCase();
const clean = (v, n = 200) => String(v ?? '').trim().slice(0, n);
const sha = v => createHash('sha256').update(v).digest('hex');
const equal = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && timingSafeEqual(x, y); };
const fail = (status, message) => { throw Object.assign(new Error(message), { status }); };
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Permitted-Cross-Domain-Policies': 'none' } });
function sanitizeInput(obj) {
  if (obj === null || typeof obj !== 'object') return obj;
  const dangerous = ['__proto__', 'constructor', 'prototype'];
  if (Array.isArray(obj)) return obj.map(sanitizeInput);
  const clean = {};
  for (const [k, v] of Object.entries(obj)) {
    if (dangerous.includes(k)) continue;
    clean[k] = sanitizeInput(v);
  }
  return clean;
}
export async function hashPassword(password, salt = randomBytes(16).toString('hex')) { return { salt, passwordHash: (await scrypt(password, salt, 64)).toString('hex') }; }
const publicUser = u => ({ id: u.id, username: u.username, email: u.email, emailVerified: !!u.emailVerified, role: u.role, createdAt: u.createdAt, suspendedUntil: u.suspendedUntil, blacklisted: !!u.blacklisted, twoFactor: !!u.totpSecret });
const manager = u => ['owner', 'admin'].includes(u.role);
const keyHash = (key, secret) => createHmac('sha256', secret).update(String(key).trim().toUpperCase()).digest('hex');
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32(bytes) { let bits = 0, value = 0, out = ''; for (const byte of bytes) { value = (value << 8) | byte; bits += 8; while (bits >= 5) { out += alphabet[(value >>> (bits - 5)) & 31]; bits -= 5; } } if (bits) out += alphabet[(value << (5 - bits)) & 31]; return out; }
function decode32(s) { let bits = 0, value = 0, bytes = []; for (const c of s) { value = (value << 5) | alphabet.indexOf(c); bits += 5; if (bits >= 8) { bytes.push((value >>> (bits - 8)) & 255); bits -= 8; } } return Buffer.from(bytes); }
export function totp(secret, time) { const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000))); const h = createHmac('sha1', decode32(secret)).update(counter).digest(); return String((h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1000000).padStart(6, '0'); }
const checkTotp = (secret, code, time) => /^\d{6}$/.test(String(code)) && [-1, 0, 1].some(n => equal(totp(secret, time + n * 30000), code));
const accountAllowed = (u, time) => !u.blacklisted && !(u.suspendedUntil > time);
function expiry(l, time) { return l.expiresAt ? l.expiresAt + (l.pause && l.suspendedFrom ? Math.max(0, Math.min(time, l.suspendedUntil) - l.suspendedFrom) : 0) : null; }
const validLicense = (l, time) => l.status === 'active' && !(l.suspendedUntil > time) && (!expiry(l, time) || expiry(l, time) > time);
function access(s, u, id, time) { return accountAllowed(u, time) && s.products.some(p => p.id === id && !p.archived && p.published && p.status === 'active') && s.licenses.some(l => l.userId === u.id && l.productIds.includes(id) && validLicense(l, time)); }
function audit(s, u, action, target, time, result = 'success') { s.audit.push({ id: randomUUID(), at: time, actor: u?.username || 'anonymous', action, target: clean(target, 200), result }); s.audit = s.audit.filter(a => a.at > time - DAY * 90).slice(-10000); }
function rate(s, ip, action, time, limit = 20, window = 900000) { for (const [k, v] of Object.entries(s.rates)) if (v.until < time) delete s.rates[k]; const key = sha(ip + ':' + action), r = s.rates[key]; if (r && r.until > time && r.count >= limit) fail(429, 'Muitas tentativas. Aguarde antes de tentar novamente.'); s.rates[key] = { count: r?.until > time ? r.count + 1 : 1, until: r?.until > time ? r.until : time + window }; }

export function createAuthHandler({ getStore, env = process.env, now = () => Date.now(), sendMail, fetchRemote, publishEvent, createTokenRequest }) {
  const secret = () => { if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32) fail(503, 'Configure AUTH_SECRET no servidor.'); return env.AUTH_SECRET; };
  const db = () => getStore({ name: env.AURORA_STORE || 'aurora-platform-v1', consistency: 'strong' });
  async function read() { const r = await db().getWithMetadata('state/v1', { type: 'json' }); if (r?.data && !r.etag) fail(503, 'Armazenamento sem ETag: escrita segura indisponível.'); return { state: r?.data || blank(), etag: r?.etag }; }
  // One authoritative object: a conditional write commits all related records atomically.
  // Suitable for a small installation. Migrate to a transactional DB before high write volume.
  async function publishAudit(rows) {
    const configured = env.DISCORD_LOG_WEBHOOK_URL;
    if (!rows.length) return { ok:true };
    if (!configured) { console.warn(`Discord audit webhook is not configured; skipped ${rows.length} audit event(s).`); return { ok:false, reason:'missing' }; }
    let endpoint;
    try {
      endpoint = new URL(configured);
      if (endpoint.protocol !== 'https:' || endpoint.hostname !== 'discord.com' || endpoint.search || endpoint.hash || !/^\/api\/webhooks\/\d+\/[A-Za-z0-9_.-]+$/.test(endpoint.pathname)) throw new Error('invalid webhook URL');
    } catch { console.error('Discord audit webhook is configured with an invalid URL.'); return { ok:false, reason:'invalid' }; }
    // Send only the existing audit fields; never include request bodies, credentials, or session data.
    const embeds = rows.slice(0, 10).map(row => ({
      title: row.result === 'failure' ? 'Evento Smoke · falha' : 'Evento Smoke',
      color: row.result === 'failure' ? 0xED4245 : 0x5865F2,
      fields: [
        { name: 'Ação', value: String(row.action || 'evento').slice(0, 200), inline: true },
        { name: 'Resultado', value: String(row.result || 'success').slice(0, 80), inline: true },
        { name: 'Usuário', value: String(row.actor || 'anonymous').replace(/@/g, '@\u200b').slice(0, 200), inline: true },
        { name: 'Alvo', value: String(row.target || '—').replace(/@/g, '@\u200b').slice(0, 500), inline: false }
      ],
      timestamp: new Date(row.at).toISOString(),
      footer: { text: 'Smoke · registro de auditoria' }
    }));
    try {
      const response = await fetch(configured, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Smoke Logs', embeds, allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(4000)
      });
      if (!response.ok) { console.error(`Discord audit webhook returned HTTP ${response.status}.`); return { ok:false, reason:`http_${response.status}` }; }
      return { ok:true };
    } catch (error) {
      console.error('Discord audit webhook delivery failed:', error?.name || 'network error');
      return { ok:false, reason:'network' };
    }
  }
  async function mutate(fn) { for (let i = 0; i < 8; i++) { const { state, etag } = await read(), priorAuditIds = new Set((state.audit || []).map(row => row.id)); const result = await fn(state); const newAudit = (state.audit || []).filter(row => !priorAuditIds.has(row.id)); state.revision++; const written = await db().setJSON('state/v1', state, etag ? { onlyIfMatch: etag } : { onlyIfNew: true }); if (written.modified) { await publishAudit(newAudit); return result; } } fail(409, 'Alteração simultânea. Tente novamente.'); }
  function auth(s, request, time) { const token = request.headers.get('authorization')?.replace(/^Bearer /, '') || '', session = s.sessions.find(x => x.hash === sha(token) && x.expiresAt > time), user = s.users.find(u => u.id === session?.userId); if (!user || session.version !== (user.sessionVersion || 0)) fail(401, 'Sessão expirada. Entre novamente.'); if (!accountAllowed(user, time)) fail(403, user.blacklisted ? 'Conta bloqueada. Contate o suporte.' : `Conta suspensa até ${new Date(user.suspendedUntil).toISOString()}.`); return { user, session }; }
  async function mail(to, subject, html) { if (sendMail) return sendMail({ to, subject, html }); if (!env.RESEND_API_KEY || !env.MAIL_FROM) fail(503, 'Configure o envio de e-mail.'); const res = await fetch('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ from: env.MAIL_FROM, to, subject, html }) }); if (!res.ok) fail(503, 'Não foi possível enviar o e-mail.'); }
  const oauth = createOAuth({ read, mutate, auth, env, now, rate, audit, publicUser, hashPassword, checkTotp, accountAllowed, fetchRemote });
  const chat = createChat({ read, mutate, auth, env, now, rate, audit, accountAllowed, publishEvent, createTokenRequest, canAccessProduct:(s,u,id)=>access(s,u,id,now()) });
  return async request => {
    try {
      // Public endpoints (provider discovery, registration, and login) do not
      // use AUTH_SECRET. Validate it only in the signed-download and license
      // operations below, so public sign-in remains available while those
      // protected operations still enforce the key requirement.
      const time = now(), url = new URL(request.url);
      if (request.headers.get('origin') && request.headers.get('origin') !== url.origin) fail(403, 'Origem não autorizada.');
      const social = await oauth.get(request); if (social) return social;
      if (request.method === 'GET' && url.searchParams.has('download')) {
        const { state: s } = await read(), [payload, mac] = url.searchParams.get('download').split('.');
        if (!payload || !mac || !equal(createHmac('sha256', secret()).update(payload).digest('hex'), mac)) fail(403, 'Link inválido.');
        let t; try { t = JSON.parse(Buffer.from(payload, 'base64url')); } catch { fail(403, 'Link inválido.'); }
        const u = s.users.find(u => u.id === t.userId), session = s.sessions.find(x => x.id === t.sessionId && x.expiresAt > time);
        if (!u || !session || session.version !== (u.sessionVersion || 0) || t.until < time || !accountAllowed(u, time)) fail(403, 'Link expirado ou acesso removido.');
        const p = s.products.find(p => p.id === t.productId), f = p?.files.find(f => f.id === t.fileId);
        if (!f || (!manager(u) && !access(s, u, p.id, time))) fail(403, 'Download não autorizado.');
        const data = await db().get(`file/${f.id}`, { type: 'arrayBuffer' }); if (!data) fail(404, 'Arquivo não encontrado.');
        return new Response(data, { headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="download"; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox" } });
      }
      if (request.method === 'GET' && url.searchParams.has('showcase')) {
        const { state } = await read(), images = state.showcaseImages || {};
        return json({ success:true, images:Object.fromEntries(['library','updates','support'].map(slot=>[slot,images[slot]?`/api/auth?showcase_image=${slot}&v=${encodeURIComponent(images[slot].id)}`:null])) });
      }
      if (request.method === 'GET' && url.searchParams.has('showcase_image')) {
        const slot=String(url.searchParams.get('showcase_image')||''), { state }=await read(), image=state.showcaseImages?.[slot];
        if(!['library','updates','support'].includes(slot)||!image)fail(404,'Imagem não encontrada.');
        const data=await db().get(`file/${image.id}`,{type:'arrayBuffer'});if(!data)fail(404,'Imagem não encontrada.');
        return new Response(data,{headers:{'Content-Type':image.type,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}});
      }
      if (request.method !== 'POST') fail(405, 'Método não permitido.');
      if (!request.headers.get('content-type')?.includes('application/json')) fail(415, 'Envie JSON.');
      if (Number(request.headers.get('content-length')) > 4500000) fail(413, 'Limite de 3 MB por arquivo.');
      const reader = request.body?.getReader(); let bytes = 0, chunks = [];
      if (reader) while (true) { const { value, done } = await reader.read(); if (done) break; bytes += value.length; if (bytes > 4500000) { await reader.cancel(); fail(413, 'Limite de 3 MB por arquivo.'); } chunks.push(Buffer.from(value)); }
      let input; try { input = sanitizeInput(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { fail(400, 'JSON inválido.'); }
      const action = clean(input?.action, 40), ip = request.headers.get('x-nf-client-connection-ip') || 'local';
      if (action === 'auth_options') return json({ success:true, providers:oauthOptions(env), chatTransport:env.ABLY_API_KEY ? 'ably' : 'polling' });
      if (action === 'qr_login_start') {
        const provider = input.provider === 'discord' ? 'discord' : 'google';
        if (!oauthOptions(env)[provider]) fail(503, `O login com ${provider === 'google' ? 'Google' : 'Discord'} ainda não está configurado.`);
        const pairId = randomBytes(16).toString('hex'), pollSecret = randomBytes(32).toString('base64url'), until = time + 180000;
        await mutate(s => { rate(s, ip, action, time, 6, 60000); s.qrLogins ||= []; s.qrLogins = s.qrLogins.filter(pair => pair.until > time); s.qrLogins.push({ hash: sha(pairId), pollHash: sha(pollSecret), provider, status: 'pending', until }); audit(s, null, action, provider, time); });
        return json({ success:true, pairId, pollSecret, qrUrl:`${new URL(env.PUBLIC_SITE_URL).origin}/login.html?qr=${pairId}&provider=${provider}`, expiresAt:until });
      }
      if (action === 'qr_login_poll') {
        if (!/^[a-f0-9]{32}$/i.test(String(input.pairId || '')) || !/^[A-Za-z0-9_-]{40,50}$/.test(String(input.pollSecret || ''))) fail(400, 'Solicitação de QR inválida.');
        const token = randomBytes(32).toString('base64url');
        const result = await mutate(s => {
          rate(s, ip, action, time, 45, 60000);
          const pair = (s.qrLogins || []).find(item => item.hash === sha(input.pairId));
          if (!pair) return { status:'expired' };
          if (pair.until <= time) { s.qrLogins = s.qrLogins.filter(item => item !== pair); return { status:'expired' }; }
          if (!equal(pair.pollHash, sha(input.pollSecret))) fail(403, 'Esta sessão de QR não pertence a este navegador.');
          if (pair.status !== 'approved') return { status:'pending' };
          const user = s.users.find(item => item.id === pair.userId);
          if (!user || (user.sessionVersion || 0) !== pair.version || !accountAllowed(user, time)) { s.qrLogins = s.qrLogins.filter(item => item !== pair); return { status:'expired' }; }
          s.sessions = s.sessions.filter(item => item.expiresAt > time);
          s.sessions.push({ id:randomUUID(), hash:sha(token), userId:user.id, version:user.sessionVersion || 0, createdAt:time, expiresAt:time + DAY * 7, device:'Navegador · login com QR' });
          s.qrLogins = s.qrLogins.filter(item => item !== pair);
          audit(s, user, 'qr_login', user.id, time);
          return { status:'approved', token, user:publicUser(user), expiresAt:time + DAY * 7 };
        });
        return json({ success:true, ...result });
      }
      if (action === 'qr_login_cancel') {
        if (!/^[a-f0-9]{32}$/i.test(String(input.pairId || '')) || !/^[A-Za-z0-9_-]{40,50}$/.test(String(input.pollSecret || ''))) fail(400, 'Solicitação de QR inválida.');
        await mutate(s => { const pair=(s.qrLogins||[]).find(item=>item.hash===sha(input.pairId)); if(pair&&equal(pair.pollHash,sha(input.pollSecret))){s.qrLogins=s.qrLogins.filter(item=>item!==pair);audit(s,null,action,'google',time);} });
        return json({ success:true });
      }
      if (action === 'oauth_complete') return await oauth.complete(request,input);
      if (action === 'oauth_link_start') return await oauth.startLink(request,input);
      if (action === 'discord_rejoin_start') return await oauth.startGuildRejoin(request);
      if (action.startsWith('chat_')) return await chat(request,input);
      if (action === 'discord_logs_test') { const { state: s } = await read(), { user } = auth(s,request,time); if(user.role!=='owner')fail(403,'Somente o proprietário pode testar a webhook.'); const delivery=await publishAudit([{at:time,actor:user.username,action:'discord_webhook_test',target:'Teste de conexão',result:'success'}]); if(!delivery?.ok)return json({success:false,message:webhookFailure(delivery)},503); return json({success:true,message:'Webhook conectada. O teste chegou ao Discord.'}); }
      if (action === 'discord_logs_replay') {
        const { state: s } = await read(), { user } = auth(s,request,time);
        if (user.role !== 'owner') fail(403, 'Somente o proprietário pode reenviar logs.');
        const rows = (s.audit || []).filter(row => row.at > time - DAY * 90), offset = Math.max(0, Math.floor(Number(input.offset) || 0));
        if (!rows.length) return json({ success:true, total:0, sent:0, nextOffset:0 });
        if (offset >= rows.length) return json({ success:true, total:rows.length, sent:0, nextOffset:rows.length });
        const batch = rows.slice(offset, offset + 10), delivery = await publishAudit(batch);
        if (!delivery?.ok) return json({ success:false, message:webhookFailure(delivery), total:rows.length, nextOffset:offset }, 503);
        return json({ success:true, total:rows.length, sent:batch.length, nextOffset:offset + batch.length });
      }
      if (['register','login','recover','reset_password'].includes(action)) await mutate(s => rate(s, ip, action, time, action === 'register' ? 8 : 20));
       if (action === 'register') {
        const username = String(input.username || '').trim(), email = norm(input.email), password = String(input.password || '');
        if (!/^[A-Za-z0-9_.-]{4,32}$/.test(username) || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254 || password.length < 8 || password.length > 128) fail(400, 'Use usuário de 4 a 32 caracteres, e-mail válido e senha de 8 a 128 caracteres.');
        const credentials = await hashPassword(password);
         await mutate(s => { if (norm(username) === norm(env.OWNER_USERNAME) || email === norm(env.OWNER_EMAIL) || s.users.some(u => norm(u.username) === norm(username) || u.email === email)) fail(409, 'Usuário ou e-mail já utilizado.'); s.users.push({ id: randomUUID(), username, displayNameSet: true, email, ...credentials, role: 'client', createdAt: time, sessionVersion: 0 }); audit(s, { username }, action, username, time); });
        return json({ success: true, message: 'Conta criada. Entre para continuar.' }, 201);
      }
      if (action === 'login') {
        let user = (await read()).state.users.find(u => norm(u.username) === norm(input.username));
        if (!user && norm(input.username) === norm(env.OWNER_USERNAME) && env.OWNER_PASSWORD?.length >= 16 && equal(input.password, env.OWNER_PASSWORD)) {
          const credentials = await hashPassword(input.password);
          await mutate(s => { if (!s.users.some(u => u.role === 'owner')) s.users.push({ id: randomUUID(), username: env.OWNER_USERNAME, email: norm(env.OWNER_EMAIL), role: 'owner', createdAt: time, ...credentials, sessionVersion: 0 }); });
          user = (await read()).state.users.find(u => norm(u.username) === norm(input.username));
        }
        const supplied = await hashPassword(String(input.password || '').slice(0, 129), user?.salt || 'invalid-account');
        if (!user || !equal(supplied.passwordHash, user.passwordHash) || (user.totpSecret && !checkTotp(user.totpSecret, input.code, time))) { await mutate(s => audit(s, null, 'login', 'credentials', time, 'failure')); fail(401, 'Credenciais ou código de autenticação inválidos.'); }
        const token = randomBytes(32).toString('base64url');
        await mutate(s => { const u = s.users.find(u => u.id === user.id); if (!accountAllowed(u, time) || u.passwordHash !== user.passwordHash) fail(403, 'Conta bloqueada ou suspensa.'); s.sessions = s.sessions.filter(x => x.expiresAt > time); s.sessions.push({ id: randomUUID(), hash: sha(token), userId: u.id, version: u.sessionVersion || 0, createdAt: time, expiresAt: time + DAY * 7, device: clean(input.device || 'Navegador', 80) }); audit(s, u, action, u.id, time); });
        return json({ success: true, token, user: publicUser(user), expiresAt: time + DAY * 7 });
      }
      if (action === 'recover') {
        if ((!env.RESEND_API_KEY || !env.MAIL_FROM) && !sendMail) fail(503, 'Configure o serviço de e-mail para recuperação.');
        const user = (await read()).state.users.find(u => u.email === norm(input.email));
        if (user) { const token = randomBytes(32).toString('base64url'); await mutate(s => { s.mailTokens = s.mailTokens.filter(t => t.until > time && !(t.userId === user.id && t.kind === 'reset')); s.mailTokens.push({ hash: sha(token), userId: user.id, kind: 'reset', until: time + 1800000 }); }); await mail(user.email, 'Redefinir senha — Smoke', `<a href="${env.PUBLIC_SITE_URL || url.origin}/login.html?reset=${token}">Redefinir senha (30 minutos)</a>`); }
        return json({ success: true, message: 'Se o e-mail estiver cadastrado, enviaremos as instruções.' });
      }
      if (action === 'reset_password') {
        if (String(input.password || '').length < 8 || input.password.length > 128) fail(400, 'Use senha de 8 a 128 caracteres.'); const credentials = await hashPassword(input.password);
        await mutate(s => { const t = s.mailTokens.find(t => t.hash === sha(String(input.resetToken)) && t.kind === 'reset' && t.until > time); if (!t) fail(400, 'Link inválido ou expirado.'); const u = s.users.find(u => u.id === t.userId); if (u.totpSecret && !checkTotp(u.totpSecret, input.code, time)) fail(401, 'Informe o código de dois fatores.'); Object.assign(u, credentials); u.sessionVersion = (u.sessionVersion || 0) + 1; s.mailTokens = s.mailTokens.filter(x => x !== t); audit(s, u, action, u.id, time); }); return json({ success: true, message: 'Senha redefinida. Entre novamente.' });
      }
      if (action === 'activation_token_validate') {
        await mutate(state => rate(state, ip, action, time, 30));
        const tok = clean(input.token, 200), hwid = clean(input.hwid, 128);
        if (!tok || !hwid) fail(400, 'Token e dispositivo são obrigatórios.');
        const result = await mutate(s => {
          s.activationTokens = (s.activationTokens || []).filter(t => t.expiresAt > time);
          const entry = s.activationTokens.find(t => t.token === tok);
          if (!entry) fail(403, 'Token inválido ou expirado. Gere um novo token no painel.');
          if (entry.hwid !== sha(hwid)) fail(403, 'Este token foi gerado para outro dispositivo.');
          const tokenUser = s.users.find(x => x.id === entry.userId);
          if (!tokenUser || !accountAllowed(tokenUser, time)) fail(403, 'Conta associada ao token está bloqueada ou suspensa.');
          if (!access(s, tokenUser, entry.productId, time) && !manager(tokenUser)) fail(403, 'A licença associada a este token expirou.');
          audit(s, tokenUser, action, entry.id, time);
          return { success: true, valid: true, expiresAt: entry.expiresAt, username: tokenUser.username, message: 'Token válido.' };
        });
        return json(result);
      }
      const { state: s } = await read(), { user: u, session } = auth(s, request, time);
      if (['license_redeem','download_ticket','file_upload','showcase_image_save','device_check','activation_token_create'].includes(action)) await mutate(state => rate(state, ip, action, time, action === 'file_upload' || action === 'showcase_image_save' ? 60 : 120));
      if (action === 'me' || action === 'sync') {
        const products = s.products.filter(p => manager(u) || access(s, u, p.id, time));
        const licenses = s.licenses.filter(l => manager(u) || l.userId === u.id).map(({ hash, devices, ...l }) => ({ ...l, deviceCount: devices.length, expiresAt: expiry(l, time), valid: validLicense(l, time) }));
        const posts = s.posts.filter(p => manager(u) || (p.published && (!p.publishAt || p.publishAt <= time) && (!p.productId || access(s, u, p.productId, time))));
        return json({ success: true, user: { ...publicUser(u), providers:(u.identities||[]).map(i=>i.provider) }, products, licenses, posts, downloadGuide:s.downloadGuide||defaultDownloadGuide(), showcaseImages:manager(u)?s.showcaseImages||{}:undefined, catalogInitialized:s.smokeCatalogVersion===1, revision: s.revision, serverTime: time, policy: { pollSeconds: 30, offlineAccessSeconds: 0 }, metrics: manager(u) ? { users: s.users.length, products: s.products.filter(p => !p.archived).length, activeLicenses: s.licenses.filter(l => l.userId && validLicense(l, time)).length, files: s.products.reduce((n, p) => n + p.files.length, 0) } : undefined });
      }
      if (action === 'status') return json({ success: true, services: s.products.filter(p => p.published && !p.archived && (manager(u) || s.licenses.some(l => l.userId === u.id && l.productIds.includes(p.id) && validLicense(l, time)))).map(p => ({ id: p.id, name: p.name, status: p.status })), checkedAt: time });
      if (action === 'download_ticket') { const p = s.products.find(p => p.id === input.productId), f = p?.files.find(f => f.id === input.fileId); if (!f || (!manager(u) && !access(s, u, p.id, time))) fail(403, 'Você não tem acesso a este arquivo.'); const isDll = /\.dll$/i.test(f.name || ''), pName = norm(p.name || ''), pId = norm(p.id || ''), isMenuProduct = pName.includes('menu') || pName.includes('inscri') || pId.includes('menu') || pId.includes('inscri'); if (isDll && isMenuProduct && input.mode !== 'inject' && !manager(u)) fail(403, 'Este arquivo está protegido e disponível apenas via injeção no aplicativo.'); const payload = Buffer.from(JSON.stringify({ userId: u.id, sessionId: session.id, productId: p.id, fileId: f.id, until: time + 60000 })).toString('base64url'); return json({ success: true, url: `/api/auth?download=${payload}.${createHmac('sha256', secret()).update(payload).digest('hex')}`, sha256: f.sha256, size: f.size, name: f.name }); }
      if (action === 'sessions') return json({ success: true, sessions: s.sessions.filter(x => x.userId === u.id && x.expiresAt > time).map(({ hash, ...x }) => ({ ...x, current: x.id === session.id })) });
      if (action === 'discord_reconnect_status') return json({ success:true, configured:!!(oauthOptions(env).discord&&env.DISCORD_BOT_TOKEN&&/^\d{17,20}$/.test(String(env.DISCORD_GUILD_ID||''))), linked:(u.identities||[]).some(i=>i.provider==='discord'), discordName:(u.identities||[]).find(i=>i.provider==='discord')?.discordName||null, lastJoinedAt:u.discordGuildJoinedAt||null });
      if (action === 'admin_users') { if (!manager(u) && u.role !== 'support') fail(403, 'Acesso restrito.'); return json({ success: true, users: s.users.filter(x => !input.search || norm(x.username + ' ' + x.email + ' ' + (x.identities||[]).filter(i=>i.provider==='discord').map(i=>i.discordName+' '+i.subject).join(' ')).includes(norm(input.search))).map(x => ({ ...publicUser(x), discordName:(x.identities||[]).find(i=>i.provider==='discord')?.discordName||null, discordId:(x.identities||[]).find(i=>i.provider==='discord')?.subject||null, discordGuildJoinedAt:x.discordGuildJoinedAt||null })) }); }
      if (action === 'discord_reconnect_users') { if(u.role!=='owner')fail(403,'Somente o proprietário pode ver o relatório de reconexões.'); return json({success:true,configured:!!(oauthOptions(env).discord&&env.DISCORD_BOT_TOKEN&&/^\d{17,20}$/.test(String(env.DISCORD_GUILD_ID||''))),users:s.users.filter(x=>(x.identities||[]).some(i=>i.provider==='discord')).map(x=>({username:x.username,discordName:(x.identities||[]).find(i=>i.provider==='discord')?.discordName||'',discordId:(x.identities||[]).find(i=>i.provider==='discord')?.subject||'',lastJoinedAt:x.discordGuildJoinedAt||null}))}); }
      if (action === 'audit') { if (!manager(u)) fail(403, 'Acesso restrito.'); const rows = s.audit.filter(a => a.at > time - DAY * 90 && (!input.search || norm(a.action + ' ' + a.actor + ' ' + a.target).includes(norm(input.search)))).reverse(), page = Math.max(1, Math.min(1000, Math.floor(Number(input.page)) || 1)); return json({ success: true, total: rows.length, page, logs: rows.slice((page - 1) * 30, page * 30) }); }
      if (action === 'tickets') return json({ success: true, tickets: s.tickets.filter(t => manager(u) || u.role === 'support' || t.userId === u.id) });
      if (action === 'releases') return json({ success: true, releases: s.releases.filter(r => manager(u) || (r.published && access(s, u, r.manifest.productId, time))), verificationKey: env.UPDATE_PUBLIC_KEY || null });
      let stagedFile;
      if (action === 'file_upload') {
        if (!manager(u)) fail(403, 'Acesso restrito.'); const name = clean(input.name, 120);
        if (!/^[\p{L}\p{N}_. ()-]+\.(zip|png|jpe?g|webp|pdf|txt|csv)$/iu.test(name)) fail(400, 'Tipos aceitos: ZIP, PNG, JPG, WEBP, PDF, TXT e CSV.');
        const encoded = String(input.contentBase64 || ''); if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) fail(400, 'Arquivo inválido.'); const data = Buffer.from(encoded, 'base64'); if (!data.length || data.length > 3 * 1024 * 1024) fail(413, 'Envie um arquivo de até 3 MB.');
        if (!s.products.some(p => p.id === input.productId)) fail(404, 'Produto não encontrado.'); stagedFile = { id: randomUUID(), name, size: data.length, sha256: sha(data), createdAt: time }; await db().set(`file/${stagedFile.id}`, data);
      }
      if (action === 'showcase_image_save') {
        const { state }=await read(), { user }=auth(state,request,time);if(!manager(user))fail(403,'Acesso administrativo necessário.');
        const slot=String(input.slot||''),name=clean(input.name,120),ext=name.toLowerCase().split('.').pop(),types={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'},type=types[ext],encoded=String(input.contentBase64||'');
        if(!['library','updates','support'].includes(slot))fail(400,'Prévia inválida.');if(!type||input.type!==type)fail(400,'Use PNG, JPG ou WEBP.');
        if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))fail(400,'Imagem inválida.');const data=Buffer.from(encoded,'base64');if(!data.length||data.length>3*1024*1024)fail(413,'Envie uma imagem de até 3 MB.');
        const valid=type==='image/png'?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):type==='image/jpeg'?data[0]===255&&data[1]===216&&data.at(-2)===255&&data.at(-1)===217:data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';if(!valid)fail(400,'O conteúdo não corresponde ao formato da imagem.');
        stagedFile={id:randomUUID(),name,size:data.length,sha256:sha(data),type,createdAt:time};await db().set(`file/${stagedFile.id}`,data);
      }
      const result = await mutate(state => execute(state, request, input, action, time, ip, stagedFile));
      if (result.mail) { const { to, token } = result.mail; delete result.mail; await mail(to, 'Verifique seu e-mail — Smoke', `<a href="${env.PUBLIC_SITE_URL || url.origin}/dashboard.html?verify=${token}">Verificar e-mail</a>`); }
      return json(result);
    } catch (error) {
      return json({ success: false, message: error.status ? error.message : 'Serviço indisponível. Tente novamente.' }, error.status || 503);
    }
  };

  function webhookFailure(delivery) {
    const reason = delivery?.reason || '';
    if (reason === 'missing') return 'DISCORD_LOG_WEBHOOK_URL não está configurada nas variáveis privadas da aplicação Discloud. Salve a variável como segredo e publique novamente.';
    if (reason === 'invalid') return 'A variável DISCORD_LOG_WEBHOOK_URL está inválida. Gere uma nova webhook no Discord e atualize o segredo na Discloud.';
    if (reason === 'http_401' || reason === 'http_403' || reason === 'http_404') return 'O Discord recusou a webhook (HTTP ' + reason.slice(5) + '). Confira se ela ainda existe e atualize a variável privada na Discloud.';
    if (reason === 'http_429') return 'O Discord limitou temporariamente os envios. Aguarde alguns minutos e tente reenviar novamente.';
    if (reason.startsWith('http_')) return 'O Discord recusou o envio (' + reason.replace('_', ' ').toUpperCase() + '). Confira a configuração da webhook.';
    return 'Não foi possível conectar ao Discord. Confira a configuração e os logs da aplicação Discloud.';
  }

  function execute(s, request, input, action, time, ip, stagedFile) {
    const { user: u, session } = auth(s, request, time);
    const admin = () => { if (!manager(u)) fail(403, 'Acesso administrativo necessário.'); };
    const owner = () => { if (u.role !== 'owner') fail(403, 'Somente o proprietário.'); };
    const product = () => { const p = s.products.find(p => p.id === input.productId); if (!p) fail(404, 'Produto não encontrado.'); return p; };
    let out = { success: true, message: 'Alteração salva.' }, target = input.productId || input.id || u.id;
    switch (action) {
      case 'catalog_bootstrap': { admin(); out.created=initializeCatalog(s,time); audit(s,u,'catalog_initialized','smoke',time); break; }
      case 'logout': s.sessions = s.sessions.filter(x => x.id !== session.id); break;
      case 'session_revoke': s.sessions = s.sessions.filter(x => !(x.userId === u.id && (input.all || x.id === input.id))); break;
      case 'product_save': { admin(); const old = input.productId ? product() : null, p = { ...old, id: old?.id || randomUUID(), name: clean(input.name, 100), description: clean(input.description, 5000), category: clean(input.category, 80), version: clean(input.version, 40), requirements: clean(input.requirements, 2000), documentation: clean(input.documentation, 10000), changelog: clean(input.changelog, 5000), status: input.status || 'active', published: input.published === true, archived: old?.archived || false, files: old?.files || [], updatedAt: time }; if(input.bannerFileId!==undefined){const banner=p.files.find(f=>f.id===input.bannerFileId);if(input.bannerFileId&&(!banner||! /\.(png|jpe?g)$/i.test(banner.name)))fail(400,'Selecione uma imagem PNG ou JPG deste produto para o banner.');p.bannerFileId=input.bannerFileId||null;} if (!p.name || !['active','maintenance','unavailable','discontinued'].includes(p.status)) fail(400, 'Nome ou status inválido.'); if (old) Object.assign(old, p); else s.products.push(p); target = p.id; out.productId = p.id; break; }
      case 'product_archive': admin(); product().archived = true; break;
      case 'file_upload': admin(); product().files.push(stagedFile); out.fileId = stagedFile.id; break;
      case 'showcase_image_save': { admin();const slot=String(input.slot||'');if(!['library','updates','support'].includes(slot)||!stagedFile?.type)fail(400,'Imagem de prévia inválida.');s.showcaseImages||={};s.showcaseImages[slot]={id:stagedFile.id,name:stagedFile.name,type:stagedFile.type,size:stagedFile.size,updatedAt:time};target=`landing_${slot}`;out.imageUrl=`/api/auth?showcase_image=${slot}&v=${stagedFile.id}`;break; }
      case 'showcase_image_remove': { admin();const slot=String(input.slot||'');if(!['library','updates','support'].includes(slot))fail(400,'Prévia inválida.');if(s.showcaseImages)delete s.showcaseImages[slot];target=`landing_${slot}`;break; }
      case 'download_guide_save': { admin(); s.downloadGuide=parseDownloadGuide(input.guide||{}); target='download_guide'; out.message='Tutorial e links de dependências atualizados.'; break; }
      case 'file_remove': { admin(); const p = product(); p.files = p.files.filter(f => f.id !== input.id); if(p.bannerFileId===input.id)p.bannerFileId=null; break; }
      case 'license_create': { admin(); const ids = Array.isArray(input.productIds) ? [...new Set(input.productIds)] : [input.productId]; if (!ids.length || ids.some(id => !s.products.some(p => p.id === id && !p.archived))) fail(400, 'Selecione produtos válidos.'); const count = Number(input.count ?? 1), days = Number(input.days || 0), devices = Number(input.deviceLimit ?? 3); if (!Number.isInteger(count) || count < 1 || count > 100 || ![0,1,3,7,30,90].includes(days) || !Number.isInteger(devices) || devices < 1 || devices > 100) fail(400, 'Quantidade, validade ou dispositivos inválidos.'); const fixed = input.expiresAt ? Date.parse(input.expiresAt) : null;  if (fixed !== null && (!Number.isFinite(fixed) || fixed <= time)) fail(400, 'Vencimento inválido.'); const productName = ids.map(id => s.products.find(p => p.id === id)?.name || '').filter(Boolean).join('-'); const prefix = productName.normalize('NFKD').replace(/\p{Diacritic}/gu, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'Smoke'; out.keys = []; const existingHashes = new Set(s.licenses.map(license => license.hash)); for (let i = 0; i < count; i++) { let key, hash; for (let attempt = 0; attempt < 10; attempt++) { const digits = [...randomBytes(24)].map(value => String(value % 10)).join('').slice(0, 17); key = `${prefix}-${digits.slice(0,5)}-${digits.slice(5,14)}-${digits.slice(14)}`; hash = keyHash(key, secret()); if (!existingHashes.has(hash)) break; key = null; } if (!key) fail(503, 'Não foi possível gerar uma key única. Tente novamente.'); existingHashes.add(hash); s.licenses.push({ id: randomUUID(), hash, productIds: ids, days, startOnRedeem: input.startOnRedeem !== false, expiresAt: fixed || (input.startOnRedeem === false && days ? time + days * DAY : null), fixedExpiry: !!fixed, deviceLimit: devices, devices: [], status: 'active', createdAt: time, userId: null, createdBy: u.id }); out.keys.push(key); } target = `${count} licenses`; break; }
      case 'license_bulk': { admin(); const ids = [...new Set(Array.isArray(input.ids) ? input.ids.filter(id => typeof id === 'string') : [])]; if (!ids.length || ids.length > 5000) fail(400, 'Selecione de 1 a 5.000 licenças.'); const rows = ids.map(id => s.licenses.find(license => license.id === id)); if (rows.some(license => !license)) fail(404, 'Uma ou mais licenças não foram encontradas. Atualize a lista e tente novamente.'); const operation = input.operation; if (operation === 'delete') { const selected = new Set(ids); s.licenses = s.licenses.filter(license => !selected.has(license.id)); out.message = `${rows.length} key(s) apagada(s) permanentemente.`; } else if (operation === 'revoke') rows.forEach(license => { license.status = 'revoked'; }); else if (operation === 'restore') rows.forEach(license => { if (license.pause && license.suspendedFrom) license.expiresAt = expiry(license, time); license.pause = false; license.suspendedFrom = null; license.suspendedUntil = null; license.status = 'active'; }); else if (operation === 'suspend') { const days = Number(input.days), reason = clean(input.reason, 500); if (!Number.isInteger(days) || days < 1 || days > 3650 || !reason) fail(400, 'Informe um motivo e uma duração entre 1 e 3.650 dias.'); rows.forEach(license => { if (license.pause && license.suspendedFrom) license.expiresAt = expiry(license, time); license.suspendedFrom = time; license.suspendedUntil = time + days * DAY; license.pause = input.pause === true; license.reason = reason; }); } else fail(400, 'Operação em lote inválida.'); if (operation !== 'delete') out.message = `${rows.length} licença(s) ${operation === 'revoke' ? 'revogada(s)' : operation === 'restore' ? 'restaurada(s)' : 'suspensa(s)'}.`; target = `${rows.length} licenses`; break; }      case 'license_redeem': { rate(s, ip, action, time, 30); const l = s.licenses.find(l => l.hash === keyHash(input.licenseKey, secret())); if (!l || l.status !== 'active' || (expiry(l, time) && expiry(l, time) <= time) || l.suspendedUntil > time) fail(400, 'Chave inválida, expirada ou suspensa.'); if (l.userId && l.userId !== u.id) fail(409, 'Chave já resgatada por outra conta.'); if (!l.userId) { l.userId = u.id; l.redeemedAt = time; if (!l.fixedExpiry && l.startOnRedeem && l.days) l.expiresAt = time + l.days * DAY; } const device = clean(input.deviceId, 128); if (device && !l.devices.includes(sha(device))) { if (l.devices.length >= l.deviceLimit) fail(403, 'Limite de dispositivos atingido.'); l.devices.push(sha(device)); } target = l.id; out.availableProductIds = l.productIds.filter(id => access(s, u, id, time)); out.pendingProductCount = l.productIds.length - out.availableProductIds.length; out.message = out.pendingProductCount ? 'Licença resgatada. Há produtos aguardando publicação ou indisponíveis no momento. Eles aparecerão quando forem liberados pelo administrador.' : 'Licença resgatada. Seu produto já está disponível no catálogo.'; break; }
      case 'device_check': { const device = clean(input.deviceId, 128); if (manager(u)) { product(); break; } if (!device || !access(s, u, input.productId, time)) fail(403, 'Produto indisponível ou licença inválida.'); const l = s.licenses.find(l => l.userId === u.id && l.productIds.includes(input.productId) && validLicense(l, time)); if (!l.devices.includes(sha(device))) { if (l.devices.length >= l.deviceLimit) fail(403, 'Limite de dispositivos atingido.'); l.devices.push(sha(device)); } break; }
      case 'license_update': { admin(); const l = s.licenses.find(l => l.id === input.id); if (!l) fail(404, 'Licença não encontrada.'); if (input.operation === 'revoke') l.status = 'revoked'; else if (input.operation === 'restore') { if (l.pause && l.suspendedFrom) l.expiresAt = expiry(l, time); l.pause = false; l.suspendedFrom = null; l.suspendedUntil = null; l.status = 'active'; } else if (input.operation === 'extend') { const days = Number(input.days); if (!Number.isInteger(days) || days < 1 || days > 36500) fail(400, 'Dias inválidos.'); l.expiresAt = Math.max(time, expiry(l, time) || time) + days * DAY; l.pause = false; } else if (input.operation === 'suspend') { const days = Number(input.days); if (!Number.isInteger(days) || days < 1 || days > 3650 || !clean(input.reason)) fail(400, 'Informe dias e motivo.'); if (l.pause && l.suspendedFrom) l.expiresAt = expiry(l, time); l.suspendedFrom = time; l.suspendedUntil = time + days * DAY; l.pause = input.pause === true; l.reason = clean(input.reason, 500); } else fail(400, 'Operação inválida.'); break; }
      case 'user_update': { admin(); const other = s.users.find(x => x.id === input.id); if (!other) fail(404, 'Usuário não encontrado.'); if (other.role === 'owner' || other.id === u.id || (other.role === 'admin' && u.role !== 'owner')) fail(403, 'Não é possível alterar esta conta.'); if (input.role) { owner(); if (!['client','admin','support'].includes(input.role)) fail(400, 'Cargo inválido.'); other.role = input.role; } if (input.operation === 'blacklist') { if (!clean(input.reason)) fail(400, 'Informe o motivo.'); other.blacklisted = true; } if (input.operation === 'restore') { other.blacklisted = false; other.suspendedUntil = null; } if (input.operation === 'suspend') { const days = Number(input.days); if (!Number.isInteger(days) || days < 1 || days > 3650 || !clean(input.reason)) fail(400, 'Informe dias e motivo.'); other.suspendedUntil = time + days * DAY; } other.reason = clean(input.reason, 500); other.changedBy = u.id; other.changedAt = time; other.sessionVersion = (other.sessionVersion || 0) + 1; break; }
      case 'post_save': { admin(); const old = input.id && s.posts.find(p => p.id === input.id); if (input.productId) product(); const publishAt = input.publishAt ? Date.parse(input.publishAt) : null; if (publishAt !== null && !Number.isFinite(publishAt)) fail(400, 'Agendamento inválido.'); const p = { id: old?.id || randomUUID(), title: clean(input.title, 150), body: clean(input.body, 10000), productId: input.productId || null, published: input.published === true, pinned: input.pinned === true, publishAt, updatedAt: time }; if (!p.title || !p.body) fail(400, 'Informe título e conteúdo.'); if (old) Object.assign(old, p); else s.posts.push(p); break; }
      case 'ticket_create': { rate(s, ip, action, time, 10, DAY); const subject = clean(input.subject, 150), body = clean(input.body, 5000); if (!subject || !body) fail(400, 'Informe assunto e mensagem.'); s.tickets.push({ id: randomUUID(), userId: u.id, username: u.username, subject, body, createdAt: time, status: 'open' }); break; }
      case 'ticket_reply': { if (!manager(u) && u.role !== 'support') fail(403, 'Acesso restrito.'); const t = s.tickets.find(t => t.id === input.id); if (!t) fail(404, 'Chamado não encontrado.'); t.reply = clean(input.reply, 5000); t.status = 'answered'; t.answeredAt = time; break; }
      case 'totp_setup': { if (u.totpSecret) fail(409, 'Desative o segundo fator atual antes de configurar outro.'); const seed = base32(randomBytes(20)); u.pendingTotp = seed; out.secret = seed; out.uri = `otpauth://totp/Smoke:${encodeURIComponent(u.username)}?secret=${seed}&issuer=Smoke`; break; }
      case 'totp_enable': if (!u.pendingTotp || !checkTotp(u.pendingTotp, input.code, time)) fail(400, 'Código inválido.'); u.totpSecret = u.pendingTotp; delete u.pendingTotp; break;
      case 'totp_disable': if (!u.totpSecret || !checkTotp(u.totpSecret, input.code, time)) fail(400, 'Código inválido.'); delete u.totpSecret; break;
      case 'verify_email_send': { if ((!env.RESEND_API_KEY || !env.MAIL_FROM) && !sendMail) fail(503, 'Configure o envio de e-mail.'); if (!u.email) fail(400, 'Configure OWNER_EMAIL.'); rate(s, ip, action, time, 5, DAY); const token = randomBytes(32).toString('base64url'); s.mailTokens = s.mailTokens.filter(t => t.until > time && !(t.userId === u.id && t.kind === 'verify')); s.mailTokens.push({ hash: sha(token), kind: 'verify', userId: u.id, until: time + DAY }); out.mail = { to: u.email, token }; break; }
      case 'verify_email': { const t = s.mailTokens.find(t => t.hash === sha(String(input.token)) && t.userId === u.id && t.kind === 'verify' && t.until > time); if (!t) fail(400, 'Link inválido.'); u.emailVerified = true; s.mailTokens = s.mailTokens.filter(x => x !== t); break; }
      case 'release_save': { admin(); if (!env.UPDATE_PRIVATE_KEY || !env.UPDATE_PUBLIC_KEY) fail(503, 'Configure as chaves de assinatura Ed25519.'); const p = product(), f = p.files.find(f => f.id === input.fileId); if (!f || !f.name.endsWith('.zip')) fail(400, 'Selecione um pacote ZIP já enviado.'); if (!/^\d+\.\d+\.\d+$/.test(input.version || '') || !/^\d+\.\d+\.\d+$/.test(input.minimumVersion || '0.0.0') || !['stable','beta'].includes(input.channel || 'stable')) fail(400, 'Versão ou canal inválido.'); const manifest = { version: input.version, minimumVersion: input.minimumVersion || '0.0.0', channel: input.channel || 'stable', productId: p.id, fileId: f.id, sha256: f.sha256, size: f.size, publishedAt: time }, payload = JSON.stringify(manifest), signature = sign(null, Buffer.from(payload), env.UPDATE_PRIVATE_KEY.replaceAll('\\n', '\n')).toString('base64'); s.releases.push({ id: randomUUID(), manifest, payload, signature, published: input.published === true }); break; }
      case 'activation_token_create': {
        const pid = input.productId, hwid = clean(input.hwid, 128);
        if (!pid || !hwid) fail(400, 'Informe o produto e o identificador do dispositivo.');
        if (!access(s, u, pid, time) && !manager(u)) fail(403, 'Você não tem acesso a este produto.');
        s.activationTokens = (s.activationTokens || []).filter(t => t.expiresAt > time);
        const existing = s.activationTokens.find(t => t.userId === u.id && t.productId === pid);
        if (existing) { existing.expiresAt = time + DAY * 7; existing.hwid = sha(hwid); existing.refreshedAt = time; target = existing.id; out.token = existing.token; out.expiresAt = existing.expiresAt; out.message = 'Token de ativação renovado por mais 7 dias.'; break; }
        const activationToken = `SMKACT-${randomBytes(20).toString('hex').toUpperCase()}`;
        const entry = { id: randomUUID(), token: activationToken, userId: u.id, productId: pid, hwid: sha(hwid), createdAt: time, expiresAt: time + DAY * 7, refreshedAt: time };
        s.activationTokens.push(entry);
        target = entry.id; out.token = activationToken; out.expiresAt = entry.expiresAt; out.message = 'Token de ativação criado. Válido por 7 dias.';
        break;
      }
      case 'activation_tokens': {
        s.activationTokens = (s.activationTokens || []).filter(t => t.expiresAt > time);
        const tokens = s.activationTokens.filter(t => t.userId === u.id).map(t => ({ id: t.id, productId: t.productId, expiresAt: t.expiresAt, createdAt: t.createdAt, refreshedAt: t.refreshedAt }));
        out.tokens = tokens; break;
      }
      case 'activation_token_revoke': {
        const tokenId = input.id;
        if (!tokenId) fail(400, 'Informe o token.');
        s.activationTokens = (s.activationTokens || []).filter(t => t.expiresAt > time);
        const idx = s.activationTokens.findIndex(t => t.id === tokenId && (t.userId === u.id || manager(u)));
        if (idx < 0) fail(404, 'Token não encontrado.');
        s.activationTokens.splice(idx, 1);
        target = tokenId; out.message = 'Token revogado.'; break;
      }
      default: fail(400, 'Ação desconhecida.');
    }
    audit(s, u, action, target, time); return out;
  }
}



