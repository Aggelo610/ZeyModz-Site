import { linkedDiscordAvatar } from './discord-avatar-source.mjs';
import { randomBytes, randomUUID, createHash, createHmac, createCipheriv, createDecipheriv, scrypt as scryptCallback, timingSafeEqual, sign } from 'node:crypto';
import { promisify } from 'node:util';
import { initializeCatalog } from './catalog.mjs';
import { calculateStoreCoupon, couponConfiguration } from './store-core.mjs';
import { publicExeConfig, validateExeConfig } from './exe-config.mjs';
import { normalizeAvatar, presetImage, avatarPresets, withAvatarFrame, nativeImage, inspectLibraryImage } from './avatar-media.mjs';
import { createOAuth, oauthOptions } from './oauth.mjs';
import { createChat } from './chat.mjs';
import { createStreams } from './streams.mjs';
import { applyLicenseAction, LICENSE_ACTIONS } from './licenses.mjs';
const scrypt = promisify(scryptCallback), DAY = 86400000, ACCESS_TTL = 900000, REFRESH_TTL = 7 * DAY;
const blank = () => ({ schema: 1, revision: 0, users: [], discordAuthorizations: [], sessions: [], products: [], games: [], hostedFiles: [], licenses: [], storeOrders: [], storeEvents: [], storeCoupons: [], posts: [], releases: [], tickets: [], streamRooms: [], streamMembers: [], streamSettings:{maxParticipants:8,maxPublishers:2,adminMultiRoom:false}, notifications: [], favorites: [], audit: [], discordAuditQueue: [], discordAuditDelivered:0, discordAuditFailures:0, rates: {}, mailTokens: [], consumedTickets: [], luaMenus: [], luaMenuKeys: [], luaMenuEntitlements: [], luaMenuRevision: 0 });
const defaultDesignerConfig = () => ({
  brandName: 'SMOKE.',
  homeKicker: 'SMOKE / DIGITAL WORKSPACE',
  homeHeadline: 'Sua experiência, do seu jeito.',
  homeDescription: 'Produtos, arquivos e comunidade em um só lugar.',
  dashboardOwnerTitle: '',
  dashboardOwnerDescription: 'Organize seus produtos, acompanhe acessos e mantenha seus clientes sempre por perto.',
  dashboardOwnerCta: 'Gerenciar produtos',
  dashboardOwnerTarget: 'products',
  dashboardClientTitle: 'SMOKE DIGITAL',
  dashboardClientDescription: 'Acesse seus produtos, acompanhe suas keys e encontre seus downloads em um só lugar.',
  dashboardClientCta: 'Ver novidades',
  dashboardClientTarget: 'news',
  mediaHint: 'Use imagens horizontais em 1200 × 800 px para vitrines e 1600 × 900 px para banners de produto.',
  editorNotes: 'Edite textos curtos no painel; mantenha contraste, alt text e proporções recomendadas.',
  accentColor: '#70ff35', pageColor: '#0b0d10', surfaceColor: '#15181d', fontFamily: 'Inter', cornerRadius: '16', density: 'comfortable',
  logoFileId: null,
  homeHeroVisible: true, homeShowcaseVisible: true, homePlatformVisible: true, homeCommunityVisible: true, homeCtaVisible: true
});
const defaultDownloadGuide = () => ({
  title: 'Instale e aproveite a Smoke.',
  intro: 'Siga este guia para baixar o aplicativo com segurança, preparar o Windows e acessar seus produtos.',
  steps: [
    { title: 'Baixe o aplicativo', body: 'Use o botão Baixar Smoke para Windows nesta página. O ZIP contém o multiloader e o logo necessários para abrir o aplicativo.' },
    { title: 'Extraia o pacote', body: 'Clique com o botão direito no ZIP, escolha “Extrair tudo” e mantenha os arquivos juntos na mesma pasta. Não execute o programa de dentro do ZIP.' },
    { title: 'Abra e entre', body: 'Execute SmokeLibrary.exe. A tela de login aparece primeiro; entre com sua conta Smoke ou crie uma conta.' },
    { title: 'Mantenha seus arquivos', body: 'Não mova apenas o executável para outra pasta. Mantenha a pasta resources ao lado dele e baixe atualizações somente pela sua biblioteca Smoke.' }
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
function hostedFileReferences(state, fileId) {
  const references = [];
  for (const product of state.products || []) {
    if ((product.files || []).some(file => file.id === fileId) || product.bannerFileId === fileId) references.push(`produto: ${product.name || product.id}`);
  }
  for (const [slot, image] of Object.entries(state.showcaseImages || {})) if (image?.id === fileId) references.push(`vitrine: ${slot}`);
  for (const [slot,path] of Object.entries(state.exeConfig?.media || {})) if(path===`/api/auth?hosted_file=${fileId}`) references.push(`EXE: ${slot}`);
  if(state.designerConfig?.logoFileId===fileId||state.designerDraftConfig?.logoFileId===fileId)references.push('logo do site');
  for (const [slot,path] of Object.entries(state.exeDraft?.media || {})) if(path===`/api/auth?hosted_file=${fileId}`) references.push(`rascunho EXE: ${slot}`);
  for (const snapshot of state.exeHistory||[]) if(Object.values(snapshot.config?.media||{}).includes(`/api/auth?hosted_file=${fileId}`)) references.push('histórico EXE');
  return references;
}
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
const publicUser = u => {
  const discordIdentity = (u.identities || []).find(identity => identity.provider === 'discord');
  const avatar = discordIdentity ? (discordIdentity.avatarUrl ? { kind:'discord', updatedAt:discordIdentity.avatarUpdatedAt || discordIdentity.linkedAt || null } : null) : (u.avatar || null);
  return { id: u.id, username: u.username, discordUserId:discordIdentity?.subject||null, displayName:u.displayName||discordIdentity?.discordName||u.username, discordName:discordIdentity?.discordName||null, email: u.email, emailVerified: !!u.emailVerified, role: u.role, createdAt: u.createdAt, suspendedUntil: u.suspendedUntil, blacklisted: !!u.blacklisted, twoFactor: !!u.totpSecret, avatar,
    avatarId: avatar?.kind === 'upload' ? avatar.fileId : avatar?.kind === 'preset' ? `preset:${avatar.preset}` : null,
    avatarUrl: avatar?.kind === 'upload' || avatar?.kind === 'discord' ? '/api/auth?avatar_image=1' : null,
    avatarUpdatedAt: avatar?.updatedAt || u.avatarUpdatedAt || null, avatarType: avatar?.type || (avatar?.kind === 'preset' ? 'preset' : null) };
};
const manager = u => ['owner', 'admin'].includes(u.role);
const canManageLuaMenu = (u, menuId, menus = []) => manager(u) || (u.role === 'reseller' && (u.luaMenuIds || []).includes(menuId) && menus.some(menu => menu.id === menuId));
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
const auditMeta = action => {
  const value = String(action || 'event').toLowerCase();
  const category = value.includes('login') || value.includes('auth') || value.includes('oauth') ? 'authentication' : value.includes('license') || value.includes('key') ? 'licenses' : value.includes('payment') || value.includes('refund') || value.includes('store_order') ? 'payments' : value.includes('delivery') || value.includes('email') ? 'delivery' : value.includes('product') || value.includes('catalog') ? 'catalog' : value.includes('discord') ? 'integration' : value.includes('file') || value.includes('download') ? 'files' : value.includes('admin') || value.includes('user_') ? 'administration' : 'platform';
  const severity = value.includes('fail') || value.includes('error') || value.includes('invalid') ? 'error' : value.includes('delete') || value.includes('blacklist') ? 'warning' : 'info';
  return { category, severity };
}
function audit(s, u, action, target, time, result = 'success', extra = {}) {
  const meta = auditMeta(action);
  const identity = u ? { emailMasked: u.email ? `${String(u.email).slice(0, 2)}***@${String(u.email).split('@').at(-1)}` : 'Não disponível', role: u.role || 'client', discordId: (u.identities || []).find(i => i.provider === 'discord')?.subject || null, discordName: (u.identities || []).find(i => i.provider === 'discord')?.discordName || null } : {};
  const eventId = randomUUID(), ip = String(extra.ip || '').split(',')[0].trim();
  const ipMasked = /^\d{1,3}(?:\.\d{1,3}){3}$/.test(ip) ? `${ip.split('.').slice(0,3).join('.')}.xxx` : ip.includes(':') ? `${ip.split(':').slice(0,3).join(':')}::…` : null;
  s.audit.push({
    id:eventId,eventId,correlationId:extra.correlationId||randomUUID(),at:time,
    occurredAtUtc:new Date(time).toISOString(),weekdayUtc:new Date(time).toLocaleDateString('en-US',{weekday:'long',timeZone:'UTC'}),timeZone:'UTC',
    userId:u?.id||null,actor:u?.username||'anonymous',action:clean(action,80),target:clean(target,200),result,
    category:meta.category,severity:result==='failure'?'error':meta.severity,origin:extra.origin||'site',
    sessionId:extra.sessionId||null,ipMasked,
    deviceId:extra.deviceId?`DEV-${createHmac('sha256',String(extra.deviceKey||'smoke-device-pseudonym-v1')).update(String(extra.deviceId)).digest('hex').slice(0,8).toUpperCase()}`:null,
    licenseId:extra.licenseId||null,productId:extra.productId||null,...identity,details:extra.details?clean(extra.details,500):undefined
  });
  s.audit = s.audit.filter(a => a.at > time - DAY * 90).slice(-10000);
}
function addNotification(s, userId, category, title, message, target, sourceId, time) {
  if (!userId || !sourceId) return false;
  s.notifications ||= [];
  if (s.notifications.some(item => item.userId === userId && item.sourceId === sourceId)) return false;
  s.notifications.push({ id:randomUUID(), userId, category, title:clean(title,120), message:clean(message,280), target, sourceId, createdAt:time, readAt:null });
  s.notifications = s.notifications.filter(item => item.createdAt > time - DAY * 90).slice(-20000);
  return true;
}
function queueLicenseNotifications(s, user, time) {
  let added = 0;
  for (const license of s.licenses || []) {
    if (license.userId !== user.id || license.status !== 'active') continue;
    const until = expiry(license, time);
    if (!until || license.suspendedUntil > time) continue;
    if (until <= time) {
      if (addNotification(s,user.id,'license','Licença expirada','Uma licença vinculada à sua conta expirou. Consulte sua biblioteca.', 'licenses',`license:${license.id}:expired`,time)) added++;
    } else if (until <= time + 7 * DAY) {
      if (addNotification(s,user.id,'license','Licença perto do vencimento','Uma licença vence nos próximos 7 dias. Consulte a data de validade.', 'licenses',`license:${license.id}:expiring`,time)) added++;
    }
  }
  return added;
}
function rate(s, ip, action, time, limit = 20, window = 900000) { for (const [k, v] of Object.entries(s.rates)) if (v.until < time) delete s.rates[k]; const key = sha(ip + ':' + action), r = s.rates[key]; if (r && r.until > time && r.count >= limit) fail(429, 'Muitas tentativas. Aguarde antes de tentar novamente.'); s.rates[key] = { count: r?.until > time ? r.count + 1 : 1, until: r?.until > time ? r.until : time + window }; }

export function createAuthHandler({ getStore, env = process.env, now = () => Date.now(), sendMail, fetchRemote, publishEvent, createTokenRequest, publishStreamMessage }) {
  let efiToken=null;
  async function efiRequest(path,{method='GET',body,token=true}={}){
    const clientId=env.EFI_CLIENT_ID,clientSecret=env.EFI_CLIENT_SECRET,cert=env.EFI_CERT_P12_BASE64;
    if(!clientId||!clientSecret||!cert)fail(503,'Configure EFI_CLIENT_ID, EFI_CLIENT_SECRET e EFI_CERT_P12_BASE64 como variáveis privadas no servidor.');
    const host=env.EFI_ENV==='production'?'https://pix.api.efipay.com.br':'https://pix-h.api.efipay.com.br';
    const https=(await import('node:https')).default;
    const httpsAgent=new https.Agent({pfx:Buffer.from(cert,'base64'),passphrase:env.EFI_CERT_PASSPHRASE||''});
    const request=(url,options)=>new Promise((resolve,reject)=>{
      const req=https.request(url,{method:options.method||'GET',headers:options.headers,agent:httpsAgent,timeout:15000},response=>{
        const chunks=[];response.on('data',chunk=>chunks.push(chunk));response.on('end',()=>{
          let data={};try{data=JSON.parse(Buffer.concat(chunks).toString('utf8')||'{}');}catch{}
          if(response.statusCode<200||response.statusCode>=300){const message=data.mensagem||data.message||`Efí respondeu HTTP ${response.statusCode}.`;reject(Object.assign(new Error(message),{status:502}));return;}
          resolve(data);
        });
      });
      req.on('timeout',()=>req.destroy(new Error('Tempo limite ao conectar à Efí.')));
      req.on('error',error=>reject(Object.assign(new Error(error.message||'Falha ao conectar à Efí.'),{status:502})));
      if(options.body)req.write(JSON.stringify(options.body));
      req.end();
    });
    if(token&&(!efiToken||efiToken.expiresAt<now()+60000)){const result=await request(`${host}/oauth/token`,{method:'POST',headers:{Authorization:`Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`,'Content-Type':'application/json'},body:{grant_type:'client_credentials'}});efiToken={accessToken:result.access_token,expiresAt:now()+Number(result.expires_in||3600)*1000};}
    return request(`${host}${path}`,{method,headers:{...(token?{Authorization:`Bearer ${efiToken.accessToken}`}:{Authorization:`Basic ${Buffer.from(`${clientId}:${clientSecret}`).toString('base64')}`}),'Content-Type':'application/json'},body});
  }
  async function confirmStoreOrder(orderId,{e2eId=null}={}){
    const order=(await read()).state.storeOrders?.find(item=>item.id===orderId);
    if(!order||['paid','delivered','refunded'].includes(order.status)||!order.txid)return;
    const charge=await efiRequest(`/v2/cob/${order.txid}`);
    if(charge.status!=='CONCLUIDA'||charge.txid!==order.txid)return;
    let receivedPix=null;const confirmedE2e=e2eId||charge.pix?.find(item=>item.txid===order.txid)?.endToEndId||null;
    if(confirmedE2e){if(!/^E[A-Za-z0-9]{25,36}$/.test(confirmedE2e))return;receivedPix=await efiRequest(`/v2/pix/${encodeURIComponent(confirmedE2e)}`);if(receivedPix.endToEndId!==confirmedE2e||receivedPix.txid!==order.txid||Math.round(Number(receivedPix.valor)*100)!==order.amountCents)return;}
    await mutate(state=>{
      const current=(state.storeOrders||[]).find(item=>item.id===orderId);
      if(!current||['paid','delivered','refunded'].includes(current.status))return;
      const value=Number(charge.valor?.original);
      if(!Number.isFinite(value)||Math.round(value*100)!==current.amountCents||charge.chave&&charge.chave!==env.EFI_PIX_KEY)return;
      const product=state.products.find(item=>item.id===current.productId);
      if(!product)return;
      state.licenses||=[];state.storeEvents||=[];
      let license=state.licenses.find(item=>item.sourceOrderId===current.id);
      if(!license){
        const key=`SMK-${randomBytes(24).toString('hex').toUpperCase()}`;
        license={id:randomUUID(),hash:keyHash(key,env.AUTH_SECRET),keyPrefix:`SMK-${key.slice(-4)}`,userId:current.userId,productIds:[product.id],status:'active',createdAt:now(),redeemedAt:now(),days:0,startOnRedeem:false,fixedExpiry:false,expiresAt:null,deviceLimit:3,devices:[],sourceOrderId:current.id};
        state.licenses.push(license);
        current.keySuffix=key.slice(-4);
        const keyNonce=randomBytes(12),enc=createCipheriv('aes-256-gcm',createHash('sha256').update(`smoke-store-delivery:${secret()}`).digest(),keyNonce);
        current.encryptedKey=Buffer.concat([enc.update(key,'utf8'),enc.final()]).toString('base64url');current.keyNonce=keyNonce.toString('base64url');current.keyTag=enc.getAuthTag().toString('base64url');
      } else if(!current.encryptedKey) {
        const legacyKey=`SMK-${current.id}`;
        if(license.hash===keyHash(legacyKey,env.AUTH_SECRET)){
          const keyNonce=randomBytes(12),enc=createCipheriv('aes-256-gcm',createHash('sha256').update(`smoke-store-delivery:${secret()}`).digest(),keyNonce);
          current.encryptedKey=Buffer.concat([enc.update(legacyKey,'utf8'),enc.final()]).toString('base64url');current.keyNonce=keyNonce.toString('base64url');current.keyTag=enc.getAuthTag().toString('base64url');current.keySuffix=legacyKey.slice(-4);
        }
      }
      current.licenseId=license.id;current.licenseCreated=true;current.status='paid';current.paidAt=now();current.deliveryStatus=current.emailSentAt?'sent':'pending';current.deliveryNextAttemptAt=now();
      if(confirmedE2e)current.e2eId=confirmedE2e;
      if(current.couponId&&!current.couponCommittedAt){const coupon=(state.storeCoupons||[]).find(item=>item.id===current.couponId);if(coupon){coupon.reservedCount=Math.max(0,(coupon.reservedCount||0)-1);coupon.usedCount=(coupon.usedCount||0)+1;current.couponCommittedAt=now();}}
      state.storeEvents.push({id:randomUUID(),orderId:current.id,type:'payment_confirmed',at:now(),source:'efi',details:{amountCents:current.amountCents,licenseId:license.id}});
      audit(state,null,'store_payment_confirmed',current.id,now(),'success',{productId:product.id,licenseId:license.id,details:`amount_cents=${current.amountCents}`});
    });
    await deliverStoreOrder(orderId);
  }
  async function resumeStoreCharge(order) {
    const body={calendario:{expiracao:3600},valor:{original:(order.amountCents/100).toFixed(2)},chave:env.EFI_PIX_KEY,solicitacaoPagador:`Smoke · ${order.productName}`};
    let charge;try{charge=await efiRequest(`/v2/cob/${order.txid}`,{method:'PUT',body});}catch{charge=await efiRequest(`/v2/cob/${order.txid}`);}
    if(charge.txid!==order.txid||!charge.loc?.id)return;
    const qr=await efiRequest(`/v2/loc/${charge.loc.id}/qrcode`);
    await mutate(state=>{const current=state.storeOrders?.find(item=>item.id===order.id);if(!current||current.copyPaste)return;current.status='pending';current.efiLocationId=charge.loc.id;current.copyPaste=charge.pixCopiaECola||qr.qrcode;current.qrCodeImage=qr.imagemQrcode||'';current.expiresAt=now()+3600000;state.storeEvents||=[];state.storeEvents.push({id:randomUUID(),orderId:current.id,type:'charge_recovered',at:now(),source:'reconciliation',details:{txid:current.txid}});});
  }
  async function expireStoreOrder(order) {
    if(!order?.expiresAt||order.expiresAt>now())return;
    let charge=await efiRequest(`/v2/cob/${order.txid}`);
    if(charge.status==='CONCLUIDA'){await confirmStoreOrder(order.id);return;}
    if(charge.status==='ATIVA'){
      try{await efiRequest(`/v2/cob/${order.txid}`,{method:'DELETE'});}catch{}
      charge=await efiRequest(`/v2/cob/${order.txid}`);
      if(charge.status==='CONCLUIDA'){await confirmStoreOrder(order.id);return;}
    }
    if(!['REMOVIDA_PELO_USUARIO_RECEBEDOR','REMOVIDA_PELO_PSP'].includes(charge.status))return;
    await mutate(state=>{const current=state.storeOrders?.find(item=>item.id===order.id);if(!current||current.status!=='pending')return;current.status='expired';current.expiredAt=now();if(current.couponId&&!current.couponReleasedAt){const coupon=state.storeCoupons?.find(item=>item.id===current.couponId);if(coupon)coupon.reservedCount=Math.max(0,(coupon.reservedCount||0)-1);current.couponReleasedAt=now();}state.storeEvents||=[];state.storeEvents.push({id:randomUUID(),orderId:current.id,type:'charge_expired',at:now(),source:'efi',details:{txid:current.txid}});audit(state,null,'store_order_expired',current.id,now(),'success',{productId:current.productId,details:'provider_charge_removed'});});
  }
  async function updateStoreRefund(order) {
    if(!order?.refundId||!order.e2eId)return;
    const refund=await efiRequest(`/v2/pix/${encodeURIComponent(order.e2eId)}/devolucao/${encodeURIComponent(order.refundId)}`);
    await mutate(state=>{const current=state.storeOrders?.find(item=>item.id===order.id);if(!current)return;current.refundStatus=refund.status||'unknown';current.refundProviderId=refund.rtrId||null;current.refundUpdatedAt=now();state.storeEvents||=[];if(!state.storeEvents.some(item=>item.orderId===current.id&&item.type===`refund_${refund.status}`))state.storeEvents.push({id:randomUUID(),orderId:current.id,type:`refund_${clean(refund.status,40)}`,at:now(),source:'efi',details:{refundId:current.refundId,amountCents:current.amountCents}});if(refund.status==='DEVOLVIDO'){current.status='refunded';const license=state.licenses?.find(item=>item.id===current.licenseId);if(license)license.status='revoked';audit(state,null,'store_refund_confirmed',current.id,now(),'success',{productId:current.productId,licenseId:current.licenseId,details:`amount_cents=${current.amountCents}`});}else if(refund.status==='NAO_REALIZADO'){current.status='paid';audit(state,null,'store_refund_failed',current.id,now(),'failure',{productId:current.productId,licenseId:current.licenseId,details:'provider_rejected_refund'});}});
  }
  async function requestStoreRefund(orderId, reason, actor) {
    let order=(await read()).state.storeOrders?.find(item=>item.id===orderId);if(!order||!['paid','delivered','delivery_failed','refund_pending'].includes(order.status)||!order.e2eId)fail(409,'O pedido não possui confirmação PIX conciliada para reembolso.');
    if(!order.refundId||order.refundStatus==='NAO_REALIZADO'){await mutate(state=>{const current=state.storeOrders.find(item=>item.id===orderId);if(!current||current.status==='refund_pending')return;current.refundId=randomBytes(16).toString('hex');current.refundStatus='requested';current.refundReason=clean(reason,200);current.refundRequestedBy=actor?.id||null;current.refundRequestedAt=now();current.status='refund_pending';state.storeEvents||=[];state.storeEvents.push({id:randomUUID(),orderId,type:'refund_requested',at:now(),source:'admin',details:{refundId:current.refundId,reason:clean(reason,200),amountCents:current.amountCents,actorId:actor?.id||null}});audit(state,actor,'store_refund_requested',current.id,now(),'success',{productId:current.productId,licenseId:current.licenseId,details:`amount_cents=${current.amountCents}`});});order=(await read()).state.storeOrders.find(item=>item.id===orderId);}
    try{await efiRequest(`/v2/pix/${encodeURIComponent(order.e2eId)}/devolucao/${encodeURIComponent(order.refundId)}`,{method:'PUT',body:{valor:(order.amountCents/100).toFixed(2)}});}catch(error){try{await updateStoreRefund(order);}catch{throw error;}}
    await updateStoreRefund(order);return {status:(await read()).state.storeOrders.find(item=>item.id===orderId)?.refundStatus||'requested'};
  }
  const secret = () => { if (!env.AUTH_SECRET || env.AUTH_SECRET.length < 32) fail(503, 'Configure AUTH_SECRET no servidor.'); return env.AUTH_SECRET; };
  const menuKeyHash = value => createHmac('sha256', secret()).update(String(value)).digest('hex');
  const validMenuEntitlement = (s, userId, menuId, time, deviceId) => {
    const fingerprint=deviceId?sha(clean(deviceId,128)):'';
    return (s.luaMenuEntitlements || []).find(item => item.userId === userId && item.menuId === menuId && item.status === 'active' && (!item.expiresAt || item.expiresAt > time) && (item.deviceFingerprint ? !!fingerprint && item.deviceFingerprint===fingerprint : true));
  };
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
      title: `SMOKE | ${String(row.action||'evento').replaceAll('_',' ').slice(0,180)}`,
      color: row.severity==='critical'?0x8B0000:row.severity==='error'||row.result==='failure'?0xED4245:row.severity==='warning'?0xF0B232:row.result==='success'?0x39C96E:0x5865F2,
      fields: [
        { name:'Categoria', value:String(row.category||'platform').slice(0,80), inline:true },
        { name: 'Ação', value: String(row.action || 'evento').slice(0, 200), inline: true },
        { name: 'Resultado', value: String(row.result || 'success').slice(0, 80), inline: true },
        { name:'Origem', value:String(row.origin||'site').slice(0,40), inline:true },
        { name: 'Usuário', value: String(row.actor || 'anonymous').replace(/@/g, '@\u200b').slice(0, 200), inline: true },
        { name: 'Alvo', value: String(row.target || '—').replace(/@/g, '@\u200b').slice(0, 500), inline: false },
        { name:'Evento ID',value:String(row.eventId||row.id||'indisponível').slice(0,80),inline:false }
      ],
      timestamp: new Date(row.at).toISOString(),
      footer: { text: 'Smoke · registro de auditoria' }
    }));
    try {
      const response = await (fetchRemote || fetch)(configured, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: 'Smoke Logs', embeds, allowed_mentions: { parse: [] } }),
        signal: AbortSignal.timeout(4000)
      });
      if (!response.ok) { let retryAfter=0; if(response.status===429){try{const body=await response.json();retryAfter=Math.min(900000,Math.max(1000,Number(body.retry_after||response.headers.get('retry-after')||0)*1000));}catch{retryAfter=Number(response.headers.get('retry-after')||0)*1000;}} console.error(`Discord audit webhook returned HTTP ${response.status}.`); return { ok:false, reason:`http_${response.status}`, retryAfter }; }
      return { ok:true };
    } catch (error) {
      console.error('Discord audit webhook delivery failed:', error?.name || 'network error');
      return { ok:false, reason:'network' };
    }
  }
  const NO_UPDATE=Symbol('no-update');
  async function updateState(fn) { for(let i=0;i<8;i++){const {state,etag}=await read(),result=await fn(state);if(result===NO_UPDATE)return null;state.revision++;const written=await db().setJSON('state/v1',state,etag?{onlyIfMatch:etag}:{onlyIfNew:true});if(written.modified)return result;}fail(409,'Alteração simultânea. Tente novamente.'); }
  let auditFlushRunning=false;
  async function flushAuditQueue(){
    if(auditFlushRunning||!env.DISCORD_LOG_WEBHOOK_URL)return {sent:0};auditFlushRunning=true;let sent=0;
    try{for(let batchIndex=0;batchIndex<20;batchIndex++){
      const currentTime=now(),batch=await updateState(state=>{state.discordAuditQueue||=[];const priorLength=state.discordAuditQueue.length,retained=state.discordAuditQueue.filter(item=>item.event?.at>currentTime-DAY*90);const ready=retained.filter(item=>(item.nextAttemptAt||0)<=currentTime&&(item.leaseUntil||0)<=currentTime).slice(0,10);state.discordAuditQueue=retained;if(!ready.length)return retained.length!==priorLength?true:NO_UPDATE;for(const item of ready)item.leaseUntil=currentTime+30000;return ready.map(item=>({id:item.id,event:item.event}));});
      if(!batch?.length)break;const delivery=await publishAudit(batch.map(item=>item.event));
      await updateState(state=>{state.discordAuditQueue||=[];for(const entry of batch){const item=state.discordAuditQueue.find(row=>row.id===entry.id);if(!item)continue;if(delivery.ok){state.discordAuditQueue=state.discordAuditQueue.filter(row=>row.id!==entry.id);state.discordAuditDelivered=(state.discordAuditDelivered||0)+1;sent++;}else{item.attempts=(item.attempts||0)+1;state.discordAuditFailures=(state.discordAuditFailures||0)+1;item.leaseUntil=0;item.lastError=delivery.reason||'network';item.nextAttemptAt=now()+(delivery.retryAfter||Math.min(1800000,5000*2**Math.min(item.attempts,8)));}}return true;});
      if(!delivery.ok)break;
    }}finally{auditFlushRunning=false;}return {sent};
  }
  async function mutate(fn){const committed=await updateState(async state=>{const priorAuditIds=new Set((state.audit||[]).map(row=>row.id)),result=await fn(state),newAudit=(state.audit||[]).filter(row=>!priorAuditIds.has(row.id));if(env.DISCORD_LOG_WEBHOOK_URL&&newAudit.length){state.discordAuditQueue||=[];const known=new Set(state.discordAuditQueue.map(item=>item.id));for(const event of newAudit)if(!known.has(event.id))state.discordAuditQueue.push({id:event.id,event,attempts:0,nextAttemptAt:now(),leaseUntil:0,lastError:null});}return {result,newAudit};});if(committed.newAudit.length&&env.DISCORD_LOG_WEBHOOK_URL)queueMicrotask(()=>flushAuditQueue().catch(error=>console.error('Discord audit delivery queue failed:',error?.name||'unknown')));return committed.result;}
  function auth(s, request, time) { const token = request.headers.get('authorization')?.replace(/^Bearer /, '') || '', session = s.sessions.find(x => x.hash === sha(token) && x.expiresAt > time), user = s.users.find(u => u.id === session?.userId); if (!user || session.version !== (user.sessionVersion || 0)) fail(401, 'Sessão expirada. Entre novamente.'); if (!accountAllowed(user, time)) fail(403, user.blacklisted ? 'Conta bloqueada. Contate o suporte.' : `Conta suspensa até ${new Date(user.suspendedUntil).toISOString()}.`); return { user, session }; }
  async function mail(to, subject, html, idempotencyKey) { if (sendMail) return sendMail({ to, subject, html, idempotencyKey }); if (!env.RESEND_API_KEY || !env.MAIL_FROM) fail(503, 'Configure o envio de e-mail.'); const res = await (fetchRemote||fetch)('https://api.resend.com/emails', { method: 'POST', headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json', ...(idempotencyKey?{'Idempotency-Key':idempotencyKey}:{}) }, body: JSON.stringify({ from: env.MAIL_FROM, to, subject, html }) }); let result={};try{result=await res.json();}catch{}if (!res.ok) fail(503, 'Não foi possível enviar o e-mail.');return {id:result.id||null,accepted:true}; }
  async function deliverStoreOrder(orderId, { actorId=null, reason='automatic' }={}) {
    const snapshot=(await read()).state,order=(snapshot.storeOrders||[]).find(item=>item.id===orderId);
    if(!order||!['paid','delivery_failed','delivered'].includes(order.status)||!order.licenseId||!order.encryptedKey)return;
    if(order.deliveryRetryable===false&&!actorId)return;
    if(order.deliveryNextAttemptAt>now()&&!actorId)return;
    const user=snapshot.users.find(item=>item.id===order.userId),recipient=order.email||user?.email;
    if(!recipient)return;
    const keyBytes=createDecipheriv('aes-256-gcm',createHash('sha256').update(`smoke-store-delivery:${secret()}`).digest(),Buffer.from(order.keyNonce,'base64url'));
    keyBytes.setAuthTag(Buffer.from(order.keyTag,'base64url'));
    const licenseKey=Buffer.concat([keyBytes.update(Buffer.from(order.encryptedKey,'base64url')),keyBytes.final()]).toString('utf8');
    const productName=order.productName;
    const attempt=(order.deliveryAttempts||0)+1;
    try {
      const result=await mail(recipient,'Compra confirmada — Seu produto Smoke está disponível!',`<div style="font-family:Arial,sans-serif;background:#0b0d10;color:#f5f7f5;padding:28px"><h1 style="color:#70ff35">Smoke Store</h1><p>Pagamento confirmado para o pedido <strong>#${order.id.slice(0,8)}</strong>.</p><p>Produto: <strong>${String(productName).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]))}</strong></p><p>Sua licença:</p><p style="font-family:monospace;font-size:18px;color:#70ff35;letter-spacing:1px">${licenseKey}</p><p>Entre na sua conta Smoke para acessar o produto. Se precisar de ajuda, responda este e-mail.</p></div>`,`store-delivery-${order.id}-attempt-${attempt}`);
      await mutate(state=>{const current=state.storeOrders?.find(item=>item.id===orderId);if(!current)return;current.email=recipient;current.deliveryAttempts=attempt;current.deliveryStatus='accepted';current.deliveryRetryable=false;current.emailSentAt=now();current.deliveryMessageId=result?.id||null;current.deliveryNextAttemptAt=null;current.status='paid';state.storeEvents||=[];state.storeEvents.push({id:randomUUID(),orderId,type:actorId?'delivery_resent':'delivery_accepted',at:now(),source:actorId?'admin':'resend',details:{attempt,providerMessageId:result?.id||null,licenseId:current.licenseId,actorId,reason:clean(reason,200)}});audit(state,actorId?state.users.find(item=>item.id===actorId):null,actorId?'store_delivery_resent':'store_delivery_accepted',current.id,now(),'success',{productId:current.productId,licenseId:current.licenseId,details:`attempt=${attempt}`});});
    } catch(error) {
      await mutate(state=>{const current=state.storeOrders?.find(item=>item.id===orderId);if(!current)return;current.deliveryAttempts=attempt;current.deliveryStatus='failed';current.deliveryRetryable=true;current.deliveryLastError=clean(error?.status||error?.message||'temporary_failure',120);current.deliveryNextAttemptAt=now()+Math.min(86400000,30000*2**Math.min(attempt-1,11));current.status='delivery_failed';state.storeEvents||=[];state.storeEvents.push({id:randomUUID(),orderId,type:'delivery_failed',at:now(),source:'resend',details:{attempt,nextAttemptAt:current.deliveryNextAttemptAt,licenseId:current.licenseId}});audit(state,null,'store_delivery_failed',current.id,now(),'failure',{productId:current.productId,licenseId:current.licenseId,details:`attempt=${attempt}`});});
    }
  }
  async function reconcileStore() {
    const state=(await read()).state,orders=(state.storeOrders||[]).filter(order=>['pending','creating','paid','delivery_failed','refund_pending'].includes(order.status));
    for(const order of orders.slice(0,10)){try{if(order.status==='creating'){await resumeStoreCharge(order);await confirmStoreOrder(order.id);}else if(order.status==='pending'){if(order.expiresAt<=now())await expireStoreOrder(order);else await confirmStoreOrder(order.id);}else if(order.status==='refund_pending'){try{await updateStoreRefund(order);}catch{await requestStoreRefund(order.id,order.refundReason,null);}}else if(order.deliveryStatus!=='accepted'&&order.deliveryStatus!=='delivered'&&order.deliveryRetryable!==false&&order.deliveryNextAttemptAt<=now())await deliverStoreOrder(order.id);}catch(error){console.error('[smoke-store] reconciliation failed',error?.name||'unknown',order.id);}}
    return {processed:orders.length};
  }
  const oauth = createOAuth({ read, mutate, auth, env, now, rate, audit, publicUser, hashPassword, checkTotp, accountAllowed, fetchRemote });
  const discordAvatarResponse = async avatarUrl => {
    let remote;try{remote=new URL(String(avatarUrl||''));}catch{fail(404,'Avatar do Discord não encontrado.');}
    const validHost=remote.protocol==='https:'&&remote.hostname==='cdn.discordapp.com';
    const validPath=/^\/avatars\/\d{17,20}\/[A-Za-z0-9_]+\.(?:png|jpe?g|webp|gif)$/i.test(remote.pathname)||/^\/embed\/avatars\/[0-5]\.png$/i.test(remote.pathname);
    if(!validHost||!validPath)fail(404,'Avatar do Discord não encontrado.');
    const response=await (fetchRemote||fetch)(remote,{headers:{Accept:'image/webp,image/png,image/jpeg,image/gif'},redirect:'error',signal:AbortSignal.timeout(8000)});
    if(!response.ok)fail(502,'O Discord não respondeu com o avatar.');
    const type=String(response.headers.get('content-type')||'').split(';')[0].toLowerCase();if(!['image/png','image/jpeg','image/webp','image/gif'].includes(type))fail(502,'O Discord retornou um avatar inválido.');
    const bytes=Buffer.from(await response.arrayBuffer());if(!bytes.length||bytes.length>2*1024*1024)fail(502,'O avatar do Discord excede o limite permitido.');
    const output=type==='image/webp'?await nativeImage(bytes):bytes;
    return new Response(output,{headers:{'Content-Type':type==='image/webp'?'image/png':type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}});
  };
  const chat = createChat({ read, mutate, auth, env, now, rate, audit, accountAllowed, publishEvent, createTokenRequest, canAccessProduct:(s,u,id)=>access(s,u,id,now()) });
  const streams = createStreams({ read, mutate, auth, env, now, rate, audit, createTokenRequest, publishStreamMessage, getAvatar:async(user,avatarState)=>{if(user.avatar?.kind==='preset'){let bytes=await presetImage(user.avatar.preset);if(bytes)bytes=await withAvatarFrame(bytes,user.avatar.frame);return bytes?{bytes,type:'image/png'}:null;}if(user.avatar?.fileId){let bytes=await db().get(`file/${user.avatar.fileId}`,{type:'arrayBuffer'});if(bytes&&user.avatar.type==='image/webp')bytes=await normalizeAvatar(Buffer.from(bytes));if(bytes)bytes=await withAvatarFrame(Buffer.from(bytes),user.avatar.frame);return bytes?{bytes,type:user.avatar.type==='image/webp'?'image/png':user.avatar.type}:null;}const discordUrl=avatarState&&linkedDiscordAvatar(avatarState,user);if(!discordUrl)return null;const response=await discordAvatarResponse(discordUrl);return{bytes:Buffer.from(await response.arrayBuffer()),type:response.headers.get('content-type')||'image/png'};} });
  async function verifyTurnstile(token, request, action) {
    if (!env.TURNSTILE_SECRET_KEY && !env.TURNSTILE_SITE_KEY) return;
    if (!env.TURNSTILE_SECRET_KEY) return;
    if (!env.TURNSTILE_SITE_KEY) fail(503, 'A configuração Cloudflare está incompleta. Configure também TURNSTILE_SITE_KEY.');
    if (!token || String(token).length > 2048) fail(400, 'Conclua a verificação Cloudflare e tente novamente.');
    let response;
    try { response = await (fetchRemote || fetch)('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({secret:env.TURNSTILE_SECRET_KEY,response:String(token),remoteip:request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || undefined}), signal:AbortSignal.timeout(5000) }); }
    catch { fail(503, 'A verificação Cloudflare está temporariamente indisponível. Tente novamente.'); }
    let result; try { result = await response.json(); } catch { fail(503, 'A verificação Cloudflare está temporariamente indisponível.'); }
    if (!response.ok || !result.success || (result.hostname && env.TURNSTILE_HOSTNAME && result.hostname !== env.TURNSTILE_HOSTNAME) || (result.action && result.action !== 'auth')) fail(403, 'A verificação Cloudflare falhou. Tente novamente.');
  }
  const handler = async request => {
    let action = 'unknown', stagedFile, input = {}, ip = 'local', fileUploadPhase = 'request_parse';
    try {
      // Public endpoints (provider discovery, registration, and login) do not
      // use AUTH_SECRET. Validate it only in the signed-download and license
      // operations below, so public sign-in remains available while those
      // protected operations still enforce the key requirement.
      const time = now(), url = new URL(request.url);
      if (request.headers.get('origin') && request.headers.get('origin') !== url.origin) fail(403, 'Origem não autorizada.');
      const social = await oauth.get(request); if (social) return social;
      if (request.method === 'GET' && url.searchParams.has('exe_config')) return json({success:true,...publicExeConfig((await read()).state)});
      if (request.method === 'GET' && url.searchParams.has('avatar_preset')) {
        const bytes=await presetImage(url.searchParams.get('avatar_preset'));if(!bytes)fail(404,'Avatar indisponível.');
        return new Response(bytes,{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=86400','X-Content-Type-Options':'nosniff'}});
      }
      if (request.method === 'GET' && url.searchParams.has('site_config')) {
        const { state } = await read(), cfg = { ...defaultDesignerConfig(), ...(state.designerConfig || {}) };
        return json({ success:true, config:{...Object.fromEntries(['brandName','homeKicker','homeHeadline','homeDescription','dashboardOwnerTitle','dashboardOwnerDescription','dashboardOwnerCta','dashboardOwnerTarget','dashboardClientTitle','dashboardClientDescription','dashboardClientCta','dashboardClientTarget','accentColor','pageColor','surfaceColor','fontFamily','cornerRadius','density','homeHeroVisible','homeShowcaseVisible','homePlatformVisible','homeCommunityVisible','homeCtaVisible'].map(key=>[key,cfg[key]])),logoUrl:(state.hostedFiles||[]).some(file=>file.id===cfg.logoFileId&&file.visibility==='public'&&file.type?.startsWith('image/'))?`/api/auth?hosted_file=${encodeURIComponent(cfg.logoFileId)}`:null} });
      }
      if (request.method === 'GET' && url.searchParams.has('store')) {
        const { state } = await read();
        return json({ success:true, store:{ title:state.storeConfig?.title||'Loja Smoke', description:state.storeConfig?.description||'Produtos digitais para o seu próximo nível.', banner:state.storeConfig?.banner?.id?`/api/auth?store_banner=1&v=${encodeURIComponent(state.storeConfig.banner.id)}`:null, checkoutReady:!!(env.EFI_CLIENT_ID&&env.EFI_CLIENT_SECRET&&env.EFI_CERT_P12_BASE64&&env.EFI_PIX_KEY), products:(state.products||[]).filter(p=>!p.archived&&p.storePublished&&Number.isInteger(p.priceCents)&&p.priceCents>0).map(p=>({id:p.id,name:p.name,description:p.storeDescription||p.description||'',fullDescription:p.description||p.storeDescription||'',category:p.category||'Digital',priceCents:p.priceCents,cover:p.bannerFileId?`/api/auth?media_image=${encodeURIComponent(p.bannerFileId)}`:null,version:p.version||'',requirements:p.requirements||'',documentation:p.documentation||'',changelog:p.changelog||'',status:p.status||'active',updatedAt:p.updatedAt||null})) } });
      }
      if (request.method === 'GET' && url.searchParams.has('store_banner')) {
        const { state }=await read(), image=state.storeConfig?.banner;if(!image?.id)fail(404,'Banner da loja não encontrado.');const data=await db().get(`file/${image.id}`,{type:'arrayBuffer'});if(!data)fail(404,'Banner da loja não encontrado.');return new Response(data,{headers:{'Content-Type':image.type,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'cross-origin'}});
      }
      if (request.method === 'GET' && url.searchParams.has('download')) {
        const { state: s } = await read(), [payload, mac] = url.searchParams.get('download').split('.');
        if (!payload || !mac || !equal(createHmac('sha256', secret()).update(payload).digest('hex'), mac)) fail(403, 'Link inválido.');
        let t; try { t = JSON.parse(Buffer.from(payload, 'base64url')); } catch { fail(403, 'Link inválido.'); }
        const u = s.users.find(u => u.id === t.userId), session = s.sessions.find(x => x.id === t.sessionId && (x.expiresAt > time || (x.refreshExpiresAt && x.refreshExpiresAt > time)));
        if (!u || !session || session.version !== (u.sessionVersion || 0) || t.until < time || !accountAllowed(u, time)) fail(403, 'Link expirado ou acesso removido.');
        if (t.ticketId) { if ((s.consumedTickets || []).some(c => c.id === t.ticketId)) fail(403, 'Este link de download já foi utilizado.'); await mutate(state => { if (!state.consumedTickets) state.consumedTickets = []; state.consumedTickets = state.consumedTickets.filter(c => c.at > time - 120000); state.consumedTickets.push({ id: t.ticketId, at: time }); }); }
        const p = s.products.find(p => p.id === t.productId), f = p?.files.find(f => f.id === t.fileId);
        if (!f || (!manager(u) && !access(s, u, p.id, time))) fail(403, 'Download não autorizado.');
        const data = await db().get(`file/${f.id}`, { type: 'arrayBuffer' }); if (!data) fail(404, 'Arquivo não encontrado.');
        const contentType = /\.png$/i.test(f.name) ? 'image/png' : /\.webp$/i.test(f.name) ? 'image/webp' : /\.gif$/i.test(f.name) ? 'image/gif' : 'image/jpeg';
        return new Response(data, { headers: { 'Content-Type': contentType, 'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } });
      }
      if (request.method === 'GET' && url.searchParams.has('showcase')) {
        const { state } = await read(), images = state.showcaseImages || {};
        return json({ success:true, images:Object.fromEntries(['library','updates','support'].map(slot=>[slot,images[slot]?`/api/auth?showcase_image=${slot}&v=${encodeURIComponent(images[slot].id)}`:null])) });
      }
      if (request.method === 'GET' && url.searchParams.has('avatar_image')) {
        const { state } = await read(), { user } = auth(state, request, time);
        if (url.searchParams.get('provider')==='discord') return discordAvatarResponse(linkedDiscordAvatar(state,user));
        if (!user.avatar?.fileId) return discordAvatarResponse(linkedDiscordAvatar(state,user));
        const bytes = await db().get(`file/${user.avatar.fileId}`, { type: 'arrayBuffer' });
        if (!bytes) fail(404, 'Imagem de perfil não encontrada.');
        return new Response(bytes, { headers: { 'Content-Type': user.avatar.type, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin' } });
      }
      if (request.method === 'GET' && url.searchParams.has('showcase_image')) {
        const slot=String(url.searchParams.get('showcase_image')||''), { state }=await read(), image=state.showcaseImages?.[slot];
        if(!['library','updates','support'].includes(slot)||!image)fail(404,'Imagem não encontrada.');
        const data=await db().get(`file/${image.id}`,{type:'arrayBuffer'});if(!data)fail(404,'Imagem não encontrada.');
        return new Response(data,{headers:{'Content-Type':image.type,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'}});
      }
      if (request.method === 'GET' && url.searchParams.has('hosted_file')) {
        const id=String(url.searchParams.get('hosted_file')||''),{state}=await read(),file=(state.hostedFiles||[]).find(item=>item.id===id&&item.visibility==='public');
        if(!file)fail(404,'Arquivo público não encontrado.');const bytes=await db().get(`hosted/${file.blobId||file.id}`,{type:'arrayBuffer'});if(!bytes)fail(404,'Arquivo não encontrado.');
        return new Response(url.searchParams.has('native')&&file.type==='image/webp'?await nativeImage(Buffer.from(bytes)):bytes,{headers:{'Content-Type':url.searchParams.has('native')&&file.type==='image/webp'?'image/png':file.type,'Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'cross-origin','Content-Security-Policy':"default-src 'none'; sandbox"}});
      }
      if (request.method === 'GET' && url.searchParams.has('hosted_download')) {
        const [payload,mac]=String(url.searchParams.get('hosted_download')||'').split('.');if(!payload||!mac||!equal(createHmac('sha256',secret()).update(payload).digest('hex'),mac))fail(403,'Link temporário inválido.');let ticket;try{ticket=JSON.parse(Buffer.from(payload,'base64url'));}catch{fail(403,'Link temporário inválido.');}if(!ticket.until||ticket.until<time)fail(403,'Link temporário expirado.');const{state}=await read(),file=(state.hostedFiles||[]).find(item=>item.id===ticket.id);if(!file)fail(404,'Arquivo não encontrado.');const bytes=await db().get(`hosted/${file.blobId||file.id}`,{type:'arrayBuffer'});if(!bytes)fail(404,'Arquivo não encontrado.');return new Response(bytes,{headers:{'Content-Type':file.type,'Content-Disposition':`inline; filename*=UTF-8''${encodeURIComponent(file.name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}});
      }
      if (request.method === 'GET' && url.searchParams.has('media_image')) {
        const id=String(url.searchParams.get('media_image')||''), { state }=await read();
        const file=state.products.flatMap(p=>p.files||[]).find(f=>f.id===id && /\.(png|jpe?g|webp|gif)$/i.test(f.name));
        if(!file)fail(404,'Imagem não encontrada.');
        const bytes=await db().get(`file/${file.id}`,{type:'arrayBuffer'});if(!bytes)fail(404,'Imagem não encontrada.');
        const type=/\.png$/i.test(file.name)?'image/png':/\.webp$/i.test(file.name)?'image/webp':/\.gif$/i.test(file.name)?'image/gif':'image/jpeg';
        return new Response(url.searchParams.has('native')?await nativeImage(Buffer.from(bytes)):bytes,{headers:{'Content-Type':url.searchParams.has('native')?'image/png':type,'Content-Disposition':'inline','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'cross-origin'}});
      }
      if (request.method !== 'POST') fail(405, 'Método não permitido.');
      if (!request.headers.get('content-type')?.includes('application/json')) fail(415, 'Envie JSON.');
      if (Number(request.headers.get('content-length')) > 71000000) fail(413, 'Solicitação muito grande. Limite de 50 MB por arquivo Lua.');
      const reader = request.body?.getReader(); let bytes = 0, chunks = [];
      if (reader) while (true) { const { value, done } = await reader.read(); if (done) break; bytes += value.length; if (bytes > 71000000) { await reader.cancel(); fail(413, 'Solicitação muito grande. Limite de 50 MB por arquivo Lua.'); } chunks.push(Buffer.from(value)); }
      let rawBody='';try { rawBody=Buffer.concat(chunks).toString('utf8');input = sanitizeInput(JSON.parse(rawBody)); } catch { fail(400, 'JSON inválido.'); }
      const suppliedAction = clean(input?.action, 40);
      action = /^[a-z][a-z0-9_]{0,39}$/i.test(suppliedAction) ? suppliedAction : 'invalid-action';
      ip = request.headers.get('x-nf-client-connection-ip') || 'local';
      if(request.method==='POST'&&url.pathname==='/api/efi/webhook'){
        const supplied=url.searchParams.get('hmac')||'',expected=env.EFI_WEBHOOK_HMAC||'';
        if(expected.length<32||!equal(supplied,expected))fail(401,'Webhook Efí não autenticada.');
        const pix=Array.isArray(input.pix)?input.pix:[];
        if(!pix.length)return json({success:true,ignored:true});
        let processed=0;
        for(const event of pix){if(!/^[A-Za-z0-9]{26,35}$/.test(String(event.txid||'')))continue;const order=(await read()).state.storeOrders?.find(item=>item.txid===event.txid);if(!order)continue;await confirmStoreOrder(order.id,{e2eId:event.endToEndId||null});processed++;}
        return json({success:true,processed});
      }
      if(request.method==='POST'&&url.pathname==='/api/resend/webhook'){
        const secretValue=String(env.RESEND_WEBHOOK_SECRET||'');if(!secretValue.startsWith('whsec_'))fail(503,'Configure RESEND_WEBHOOK_SECRET.');
        const id=request.headers.get('svix-id')||'',timestamp=request.headers.get('svix-timestamp')||'',signature=request.headers.get('svix-signature')||'';
        if(!id||!/^\d+$/.test(timestamp)||Math.abs(time-Number(timestamp)*1000)>5*60*1000)fail(401,'Webhook Resend expirada ou inválida.');
        const secretBytes=Buffer.from(secretValue.slice(6),'base64'),signed=`${id}.${timestamp}.${rawBody}`,digest=createHmac('sha256',secretBytes).update(signed).digest('base64');
        if(!signature.split(' ').some(part=>part.startsWith('v1,')&&equal(part.slice(3),digest)))fail(401,'Assinatura Resend inválida.');
        const type=String(input.type||''),messageId=String(input.data?.email_id||'');if(!messageId)return json({success:true,ignored:true});
        await mutate(state=>{state.storeEvents||=[];if(state.storeEvents.some(item=>item.providerEventId===id))return;const order=state.storeOrders?.find(item=>item.deliveryMessageId===messageId);if(!order)return;const delivered=type==='email.delivered',permanent=['email.bounced','email.complained'].includes(type),delayed=type==='email.delivery_delayed';order.deliveryStatus=delivered?'delivered':permanent||delayed?type:'accepted';if(delivered){order.emailDeliveredAt=time;order.deliveryRetryable=false;}if(permanent||delayed){order.status='delivery_failed';order.deliveryRetryable=!permanent;order.deliveryNextAttemptAt=permanent?null:time+300000;}state.storeEvents.push({id:randomUUID(),providerEventId:id,orderId:order.id,type:`resend_${clean(type,60)}`,at:time,source:'resend',details:{messageId}});audit(state,null,delivered?'store_email_delivered':'store_email_status',order.id,time,permanent?'failure':'success',{productId:order.productId,licenseId:order.licenseId,details:`provider_event=${clean(type,60)}`});});
        return json({success:true});
      }
      if(action==='store_refund_request'){
        const {state:current}=await read(),{user}=auth(current,request,time);if(!manager(user))fail(403,'Acesso administrativo necessário.');const reason=clean(input.reason,200);if(!reason)fail(400,'Informe o motivo do reembolso.');const result=await requestStoreRefund(input.id,reason,user);return json({success:true,message:'Solicitação enviada à Efí; o estado será conciliado automaticamente.',status:result.status});
      }
      if(action==='store_efi_webhook_setup'){
        const {state:current}=await read(),{user}=auth(current,request,time);if(!manager(user))fail(403,'Acesso administrativo necessário.');
        const hmac=String(env.EFI_WEBHOOK_HMAC||'');if(hmac.length<32)fail(503,'Configure EFI_WEBHOOK_HMAC com pelo menos 32 caracteres aleatórios.');if(!env.EFI_PIX_KEY)fail(503,'Configure EFI_PIX_KEY antes de registrar o webhook.');
        const base=new URL(env.PUBLIC_SITE_URL||'');if(base.protocol!=='https:')fail(503,'PUBLIC_SITE_URL precisa usar HTTPS.');
        const callback=`${base.origin}/api/efi/webhook?hmac=${encodeURIComponent(hmac)}&ignorar=`;
        await efiRequest(`/v2/webhook/${encodeURIComponent(env.EFI_PIX_KEY||'')}`,{method:'PUT',body:{webhookUrl:callback}});
        await mutate(state=>{state.storeConfig||={};state.storeConfig.efiWebhookRegisteredAt=now();audit(state,user,'store_efi_webhook_registered','efi-pix',now(),'success',{details:'webhook URL configured'});});
        return json({success:true,message:'Webhook PIX registrada na Efí.',registeredAt:now()});
      }
      if (action === 'auth_options') return json({ success:true, providers:oauthOptions(env), discordRequired:env.REQUIRE_DISCORD_AUTH !== 'false', chatTransport:env.ABLY_API_KEY ? 'ably' : 'polling', turnstile:!!(env.TURNSTILE_SITE_KEY && env.TURNSTILE_SECRET_KEY), turnstileSiteKey:env.TURNSTILE_SITE_KEY || null });
      if (action === 'qr_login_start') {
        const provider = input.provider === 'discord' ? 'discord' : 'google';
        if (!oauthOptions(env)[provider]) fail(503, `O login com ${provider === 'google' ? 'Google' : 'Discord'} ainda não está configurado.`);
        const pairId = randomBytes(16).toString('hex'), pollSecret = randomBytes(32).toString('base64url'), until = time + 180000;
        await mutate(s => { rate(s, ip, action, time, 6, 60000); s.qrLogins ||= []; s.qrLogins = s.qrLogins.filter(pair => pair.until > time); s.qrLogins.push({ hash: sha(pairId), pollHash: sha(pollSecret), provider, status: 'pending', until }); audit(s, null, action, provider, time); });
        const root = new URL(env.PUBLIC_SITE_URL).origin;
        return json({ success:true, pairId, pollSecret, qrUrl:`${root}/api/auth?oauth=${provider}&stage=qr_start&pair=${pairId}`, expiresAt:until });
      }
      if (action === 'qr_login_poll') {
        if (!/^[a-f0-9]{32}$/i.test(String(input.pairId || '')) || !/^[A-Za-z0-9_-]{40,50}$/.test(String(input.pollSecret || ''))) fail(400, 'Solicitação de QR inválida.');
        const token = randomBytes(32).toString('base64url'), refreshToken = randomBytes(32).toString('base64url');
        const result = await mutate(s => {
          rate(s, ip, action, time, 45, 60000);
          const pair = (s.qrLogins || []).find(item => item.hash === sha(input.pairId));
          if (!pair) return { status:'expired' };
          if (pair.until <= time) { s.qrLogins = s.qrLogins.filter(item => item !== pair); return { status:'expired' }; }
          if (!equal(pair.pollHash, sha(input.pollSecret))) fail(403, 'Esta sessão de QR não pertence a este navegador.');
          if (pair.status === 'failed') return { status:'failed', message:pair.message || 'A autorização foi cancelada.' };
          if (pair.status !== 'approved') return { status:'pending', stage:pair.stage || 'provider' };
          const user = s.users.find(item => item.id === pair.userId);
          if (!user || (user.sessionVersion || 0) !== pair.version || !accountAllowed(user, time)) { s.qrLogins = s.qrLogins.filter(item => item !== pair); return { status:'expired' }; }
          s.sessions = s.sessions.filter(item => item.expiresAt > time || item.refreshExpiresAt > time);
          s.sessions.push({ id:randomUUID(), hash:sha(token), refreshHash:sha(refreshToken), refreshExpiresAt:time+7*DAY, origin:'exe', deviceFingerprint:input.deviceId?sha(clean(input.deviceId,128)):null, userId:user.id, version:user.sessionVersion || 0, createdAt:time, expiresAt:time + 900000, device:'Smoke Windows · login social' });
          s.qrLogins = s.qrLogins.filter(item => item !== pair);
          audit(s, user, 'qr_login', user.id, time);
          return { status:'approved', token, refreshToken, user:publicUser(user), expiresAt:time + 900000, refreshExpiresAt:time+7*DAY };
        });
        return json({ success:true, ...result });
      }
      if (action === 'qr_login_cancel') {
        if (!/^[a-f0-9]{32}$/i.test(String(input.pairId || '')) || !/^[A-Za-z0-9_-]{40,50}$/.test(String(input.pollSecret || ''))) fail(400, 'Solicitação de QR inválida.');
        await mutate(s => { const pair=(s.qrLogins||[]).find(item=>item.hash===sha(input.pairId)); if(pair&&equal(pair.pollHash,sha(input.pollSecret))){s.qrLogins=s.qrLogins.filter(item=>item!==pair);audit(s,null,action,'google',time);} });
        return json({ success:true });
      }
      if (action === 'oauth_complete') return await oauth.complete(request,input);
      if (action === 'oauth_discord_start') return await oauth.startGoogleDiscord(request,input);
      if (action === 'oauth_link_start') return await oauth.startLink(request,input);
      if (action === 'discord_rejoin_start') return await oauth.startGuildRejoin(request);
      if (action === 'discord_reconnect_users') return await oauth.discordReconnectUsers(request);
      if (action === 'discord_reconnect_bulk') return await oauth.discordReconnectBulk(request);
      if (action === 'discord_reconnect_sync') return await oauth.discordReconnectSync(request);
      if (action === 'discord_bot_status') return await oauth.discordBotStatus(request,input);
      if (action === 'discord_guild_save') return await oauth.discordGuildSave(request,input);
      if (action === 'discord_join_status') return await oauth.discordJobStatus(request);
      if (action === 'discord_join_details') return await oauth.discordJobDetails(request,input);
      if (action === 'discord_join_preview') return await oauth.discordJobPreview(request,input);
      if (action === 'discord_join_start') return await oauth.discordJobStart(request,input);
      if (action === 'discord_join_control') return await oauth.discordJobControl(request,input);
      if (action === 'discord_authorization_revoke') return await oauth.discordAuthorizationRevoke(request,input);
      if (action.startsWith('chat_')) return await chat(request,input);
      if (action.startsWith('stream_')) return await streams(request,input);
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
      if (['register','login','recover','reset_password'].includes(action)) await verifyTurnstile(input.turnstileToken, request, action);
        if (action === 'register') {
         const username = String(input.username || '').trim(), email = norm(input.email), password = String(input.password || '');
         const webAuth = env.REQUIRE_DISCORD_AUTH !== 'false' && input.client === 'web';
         if (!/^[A-Za-z0-9_.-]{4,32}$/.test(username) || password.length < 8 || password.length > 128 || (!webAuth && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254))) fail(400, !webAuth ? 'Use usuário de 4 a 32 caracteres, e-mail válido e senha de 8 a 128 caracteres.' : 'Use usuário de 4 a 32 caracteres e senha de 8 a 128 caracteres.');
         if (norm(username) === norm(env.OWNER_USERNAME)) fail(409, 'Este nome de usuário está reservado.');
         const before = (await read()).state;
         if (before.users.some(u => norm(u.username) === norm(username))) fail(409, 'Este nome de usuário já está em uso.');
         const credentials = await hashPassword(password);
         if (webAuth) return await oauth.startPasswordRegistration(request, { username, ...credentials });
         await mutate(s => { if (email === norm(env.OWNER_EMAIL) || s.users.some(u => u.email === email)) fail(409, 'Este e-mail já está em uso.'); s.users.push({ id: randomUUID(), username, displayNameSet: true, email, emailVerified:false, ...credentials, role: 'client', createdAt: time, sessionVersion: 0 }); audit(s, { username }, action, username, time); });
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
        if (!user || !equal(supplied.passwordHash, user.passwordHash)) { await mutate(s => audit(s, null, 'login', 'credentials', time, 'failure',{origin:input.origin==='exe'?'exe':'site',ip,correlationId:request.headers.get('x-request-id')})); fail(401, 'Credenciais ou código de autenticação inválidos.'); }
        if (user.totpSecret && !input.code) return json({ success: true, requiresTotp: true, message: 'Informe o código do aplicativo autenticador.' });
        if (user.totpSecret && !checkTotp(user.totpSecret, input.code, time)) { await mutate(s => audit(s, user, 'login', 'totp', time, 'failure',{origin:input.origin==='exe'?'exe':'site',ip,correlationId:request.headers.get('x-request-id')})); fail(401, 'Código de autenticação inválido.'); }
         if (env.REQUIRE_DISCORD_AUTH !== 'false' && input.client === 'web') { const discordFlow = await oauth.startPasswordLogin(request, user); if (discordFlow) return discordFlow; }
        const token = randomBytes(32).toString('base64url');
        const refreshToken = randomBytes(32).toString('base64url');
        const isExe = input.origin === 'exe' || input.client === 'exe';
        const accessExpiry = isExe ? time + 900000 : time + DAY;
        await mutate(s => { const u = s.users.find(u => u.id === user.id); if (!accountAllowed(u, time) || u.passwordHash !== user.passwordHash) fail(403, 'Conta bloqueada ou suspensa.'); s.sessions = s.sessions.filter(x => x.expiresAt > time || (x.refreshExpiresAt && x.refreshExpiresAt > time)); const sessionId=randomUUID();const deviceFp=isExe&&input.deviceId?sha(clean(input.deviceId,128)):null;s.sessions.push({ id:sessionId, hash:sha(token), refreshHash:sha(refreshToken), userId:u.id, version:u.sessionVersion||0, createdAt:time, expiresAt:accessExpiry, refreshExpiresAt:time+7*DAY, device:clean(input.device||'Navegador',80), origin:isExe?'exe':'site', deviceFingerprint:deviceFp, lastRefreshAt:time }); audit(s,u,action,u.id,time,'success',{sessionId,origin:isExe?'exe':'site',ip,correlationId:request.headers.get('x-request-id')}); });
        return json({ success: true, token, refreshToken, user: publicUser(user), expiresAt: accessExpiry, refreshExpiresAt: time + 7 * DAY });
      }
      if (action === 'recover') {
        if ((!env.RESEND_API_KEY || !env.MAIL_FROM) && !sendMail) fail(503, 'Configure o serviço de e-mail para recuperação.');
        const user = (await read()).state.users.find(u => u.email === norm(input.email));
        if (user) { const token = randomBytes(32).toString('base64url'); await mutate(s => { s.mailTokens = s.mailTokens.filter(t => t.until > time && !(t.userId === user.id && t.kind === 'reset')); s.mailTokens.push({ hash: sha(token), userId: user.id, kind: 'reset', until: time + 1800000 }); }); await mail(user.email, 'Redefinir senha — Smoke', `<a href="${env.PUBLIC_SITE_URL || url.origin}/login?reset=${token}">Redefinir senha (30 minutos)</a>`); }
        return json({ success: true, message: 'Se o e-mail estiver cadastrado, enviaremos as instruções.' });
      }
      if (action === 'reset_password') {
        if (String(input.password || '').length < 8 || input.password.length > 128) fail(400, 'Use senha de 8 a 128 caracteres.'); const credentials = await hashPassword(input.password);
        await mutate(s => { const t = s.mailTokens.find(t => t.hash === sha(String(input.resetToken)) && t.kind === 'reset' && t.until > time); if (!t) fail(400, 'Link inválido ou expirado.'); const u = s.users.find(u => u.id === t.userId); if (u.totpSecret && !checkTotp(u.totpSecret, input.code, time)) fail(401, 'Informe o código de dois fatores.'); Object.assign(u, credentials); u.sessionVersion = (u.sessionVersion || 0) + 1; s.mailTokens = s.mailTokens.filter(x => x !== t); audit(s, u, action, u.id, time); }); return json({ success: true, message: 'Senha redefinida. Entre novamente.' });
      }
      if (action === 'token_refresh') {
        const supplied = String(input.refreshToken || '');
        if (!supplied) fail(400, 'Token de atualização necessário.');
        await mutate(state => rate(state, ip, action, time, 30, 60000));
        const newToken = randomBytes(32).toString('base64url');
        const newRefresh = randomBytes(32).toString('base64url');
        const result = await mutate(state => {
          const sess = state.sessions.find(x => x.refreshHash === sha(supplied) && x.refreshExpiresAt > time);
          if (!sess) fail(401, 'Sessão expirada. Entre novamente.');
          const user = state.users.find(u => u.id === sess.userId);
          if (!user || sess.version !== (user.sessionVersion || 0) || !accountAllowed(user, time)) fail(401, 'Sessão inválida.');
          if (input.deviceId && sess.deviceFingerprint && sess.deviceFingerprint !== sha(clean(input.deviceId, 128))) {
            audit(state, user, 'token_refresh_device_mismatch', user.id, time, 'failure', { origin: 'exe', ip, details: 'device fingerprint changed' });
            fail(403, 'Dispositivo não reconhecido. Entre novamente.');
          }
          const isExe = sess.origin === 'exe';
          sess.hash = sha(newToken);
          sess.refreshHash = sha(newRefresh);
          sess.expiresAt = isExe ? time + 900000 : time + DAY;
          sess.refreshExpiresAt = time + 7 * DAY;
          sess.lastRefreshAt = time;
          audit(state, user, 'token_refresh', user.id, time, 'success', { sessionId: sess.id, origin: sess.origin, ip });
          return { token: newToken, refreshToken: newRefresh, expiresAt: sess.expiresAt, refreshExpiresAt: sess.refreshExpiresAt, user: publicUser(user) };
        });
        return json({ success: true, ...result });
      }
      if (action === 'security_center') {
        const { state: sc } = await read(), { user: su } = auth(sc, request, time);
        if (!manager(su)) fail(403, 'Acesso administrativo necessário.');
        const sessions = sc.sessions.filter(x => x.expiresAt > time || (x.refreshExpiresAt && x.refreshExpiresAt > time));
        const recentAudit = (sc.audit || []).filter(a => a.at > time - DAY * 7);
        const failedLogins = recentAudit.filter(a => a.action.includes('login') && a.result === 'failure');
        const suspiciousEvents = recentAudit.filter(a => a.severity === 'error' || a.severity === 'critical' || a.action.includes('blacklist') || a.action.includes('device_mismatch'));
        const exeSessions = sessions.filter(s => s.origin === 'exe');
        const webSessions = sessions.filter(s => s.origin !== 'exe');
        const blacklisted = sc.users.filter(u => u.blacklisted);
        const suspended = sc.users.filter(u => u.suspendedUntil > time);
        return json({ success: true, security: {
          activeSessions: { total: sessions.length, exe: exeSessions.length, web: webSessions.length },
          last7d: { totalEvents: recentAudit.length, failedLogins: failedLogins.length, suspiciousEvents: suspiciousEvents.length, uniqueIPs: new Set(recentAudit.map(a => a.ipMasked).filter(Boolean)).size },
          accounts: { total: sc.users.length, blacklisted: blacklisted.length, suspended: suspended.length, with2FA: sc.users.filter(u => u.totpSecret).length },
          recentThreats: suspiciousEvents.slice(-20).reverse().map(({ id, action, actor, at, severity, result, ipMasked, details }) => ({ id, action, actor, at, severity, result, ipMasked, details })),
          failedLoginAttempts: failedLogins.slice(-20).reverse().map(({ id, at, ipMasked, origin, details }) => ({ id, at, ipMasked, origin, details })),
          discordWebhook: { configured: !!env.DISCORD_LOG_WEBHOOK_URL, pending: (sc.discordAuditQueue || []).length, delivered: sc.discordAuditDelivered || 0, failures: sc.discordAuditFailures || 0 },
          serverTime: time
        }});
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
      let s = (await read()).state;
      const authenticated=auth(s, request, time), u=authenticated.user;
      let session=authenticated.session;
      const menuCatalogRead = action === 'lua_menu_sync' || action === 'lua_menu_rewards';
      if(input.origin==='exe'&&input.deviceId){
        const boundFingerprint=sha(clean(input.deviceId,128));
        if(session.deviceFingerprint&&session.deviceFingerprint!==boundFingerprint&&session.origin==='exe'){
          const activeGrants=(s.luaMenuEntitlements||[]).filter(item=>item.userId===u.id&&item.status==='active');
          if(activeGrants.length&&!menuCatalogRead)fail(403,'Este executor está vinculado a outro dispositivo.');
        }
        const preserveBoundSession = menuCatalogRead && session.origin==='exe' && !!session.deviceFingerprint && session.deviceFingerprint!==boundFingerprint;
        if(input.origin==='exe'&&!preserveBoundSession&&(session.origin!=='exe'||session.deviceFingerprint!==boundFingerprint)){
          await mutate(state=>{const current=(state.sessions||[]).find(item=>item.id===session.id);if(current){current.origin='exe';current.deviceFingerprint=boundFingerprint;current.device='Executor';}});
          s=(await read()).state;
          session=(s.sessions||[]).find(item=>item.id===session.id)||session;
        }
      }
      if(action==='lua_menu_sync'&&input.origin==='exe'&&input.deviceId){const bound=sha(clean(input.deviceId,128));const activeGrants=(s.luaMenuEntitlements||[]).filter(item=>item.userId===u.id&&item.status==='active');if(activeGrants.some(item=>!item.deviceFingerprint)){await mutate(state=>{for(const item of state.luaMenuEntitlements||[])if(item.userId===u.id&&item.status==='active'&&!item.deviceFingerprint)item.deviceFingerprint=bound;state.luaMenuRevision=(state.luaMenuRevision||0)+1;});s=(await read()).state;}}
      const exeDeviceId=input.origin==='exe'&&input.deviceId?clean(input.deviceId,128):'';
      const exeDeviceFingerprint=exeDeviceId?sha(exeDeviceId):'';
      if(input.origin==='exe'&&session.origin==='exe'&&session.deviceFingerprint&&session.deviceFingerprint!==exeDeviceFingerprint&&!menuCatalogRead)fail(403,'Este executor está vinculado a outro dispositivo.');
      if(input.origin==='exe'&&exeDeviceId&&(!session.deviceFingerprint||(s.luaMenuEntitlements||[]).some(item=>item.userId===u.id&&item.status==='active'&&!item.deviceFingerprint))){
        await mutate(state=>{
          const currentSession=(state.sessions||[]).find(item=>item.id===session.id);
          if(currentSession&&!currentSession.deviceFingerprint)currentSession.deviceFingerprint=exeDeviceFingerprint;
          let changed=false;
          for(const grant of (state.luaMenuEntitlements||[]))if(grant.userId===u.id&&grant.status==='active'&&!grant.deviceFingerprint){grant.deviceFingerprint=exeDeviceFingerprint;changed=true;}
          if(changed)state.luaMenuRevision=(state.luaMenuRevision||0)+1;
        });
        s=(await read()).state;
        session=(s.sessions||[]).find(item=>item.id===session.id)||session;
      }
      // Validate request nonce for EXE clients to prevent replay attacks
      const exeNonce = request.headers.get('x-smoke-nonce'), exeTimestamp = Number(request.headers.get('x-smoke-timestamp') || 0);
      if (session.origin === 'exe' && exeNonce) {
        if (Math.abs(time - exeTimestamp) > 60000) fail(403, 'Requisição expirada. Sincronize o relógio do sistema.');
        // The executable has the bearer session token, not AUTH_SECRET. Use
        // that per-session secret for request signing so native API calls can
        // be verified without exposing the server's signing key.
        const sessionToken = request.headers.get('authorization')?.replace(/^Bearer /, '') || '';
        const expectedSig = createHmac('sha256', sessionToken).update(`${exeNonce}:${exeTimestamp}:${action}`).digest('hex');
        const suppliedSig = request.headers.get('x-smoke-signature') || '';
        if (!equal(expectedSig, suppliedSig)) fail(403, 'Assinatura de requisição inválida.');
      }
      if (['license_redeem','lua_menu_key_redeem','download_ticket','file_upload','hosted_file_replace','hosted_file_upload','showcase_image_save','store_banner_save','device_check','avatar_update','activation_token_create','lua_menu_file_upload'].includes(action)) await mutate(state => rate(state, ip, action, time, action === 'lua_menu_key_redeem' ? 10 : action === 'avatar_update' ? 12 : action === 'file_upload' || action === 'hosted_file_replace' || action === 'hosted_file_upload' || action === 'showcase_image_save' || action === 'store_banner_save' || action === 'lua_menu_file_upload' ? 60 : 120));
      if (action === 'notifications') {
        const needsExpiryNotice = (s.licenses || []).some(item => item.userId === u.id && item.status === 'active' && expiry(item,time) && expiry(item,time) <= time + 7 * DAY && !(s.notifications || []).some(note => note.userId === u.id && note.sourceId === `license:${item.id}:${expiry(item,time) <= time ? 'expired' : 'expiring'}`));
        if (needsExpiryNotice) await mutate(state => { const current=state.users.find(item=>item.id===u.id); if(current)queueLicenseNotifications(state,current,time); });
        const latest=(await read()).state;
        const rows=(latest.notifications||[]).filter(item=>item.userId===u.id).sort((a,b)=>b.createdAt-a.createdAt).slice(0,50);
        return json({success:true,notifications:rows,unreadCount:rows.filter(item=>!item.readAt).length,serverTime:time,pollSeconds:20});
      }
      if (action === 'exe_config_admin') { if(!manager(u))fail(403,'Acesso restrito.');return json({success:true,...publicExeConfig(s),draft:s.exeDraft||null,history:s.exeHistory||[],files:(s.hostedFiles||[]).map(f=>({...f,references:hostedFileReferences(s,f.id)}))}); }
      if (action === 'exe_client_config') {const preview=manager(u)&&u.exePreviewUntil>time&&!!s.exeDraft;return json({success:true,...publicExeConfig(preview?{...s,exeConfig:s.exeDraft}:s),preview:!!preview});}
      if (action === 'avatar_catalog') return json({success:true,avatars:avatarPresets.map(p=>({...p,url:`/api/auth?avatar_preset=${p.id}`}))});
      if (action === 'profile_version') return json({success:true,user:publicUser(u)});
      if (action === 'favorites') return json({success:true,productIds:(s.favorites||[]).find(item=>item.userId===u.id)?.productIds||[]});
      if (action === 'activity') return json({success:true,events:(s.audit||[]).filter(item=>item.userId===u.id).sort((a,b)=>b.at-a.at).slice(0,100)});
      if (action === 'dashboard_overview') {
        if (!manager(u)) {
          const accountEvents=(s.audit||[]).filter(event=>event.userId===u.id).sort((a,b)=>b.at-a.at), ownedLicenses=(s.licenses||[]).filter(item=>item.userId===u.id&&validLicense(item,time)), productIds=new Set(ownedLicenses.flatMap(item=>item.productIds));
          return json({success:true,events:accountEvents.slice(0,100).map(({id,action,actor,at,category,result})=>({id,action,actor,at,category,result})),account:{downloads7d:accountEvents.filter(event=>event.at>=time-7*DAY&&String(event.action).includes('download')).length,activeKeys:ownedLicenses.length,products:productIds.size,tickets:(s.tickets||[]).filter(item=>item.userId===u.id).length}});
        }
        const dayFormat = new Intl.DateTimeFormat('sv-SE', { timeZone:'America/Sao_Paulo', year:'numeric', month:'2-digit', day:'2-digit' });
        const dayKey = value => dayFormat.format(new Date(value));
        const today = new Date(time); today.setUTCHours(3, 0, 0, 0);
        const span = Number(input.days) === 30 ? 30 : 7;
        const days = Array.from({length:span}, (_, index) => { const at = today.getTime() - (span-1-index) * DAY; return { date:dayKey(at), count:0 }; });
        const buckets = new Map(days.map(day => [day.date, day]));
        for (const event of s.audit || []) if (event.category === 'authentication' && event.action.includes('login') && event.result === 'success') { const bucket=buckets.get(dayKey(event.at)); if(bucket)bucket.count++; }
        const recent = (s.audit || []).slice(-8).reverse().map(({id,action,actor,at,category,result})=>({id,action,actor,at,category,result}));
        return json({success:true,dailyAccess:days,recent});
      }
      if (action === 'store_admin') { if(!manager(u))fail(403,'Acesso administrativo necessário.');if(!s.products.some(p=>p.name==='Teste'&&!p.archived)){await mutate(state=>{const {user}=auth(state,request,time);if(!manager(user))fail(403,'Acesso administrativo necessário.');if(!state.products.some(p=>p.name==='Teste'&&!p.archived))state.products.push({id:randomUUID(),name:'Teste',description:'Produto de exemplo. Configure a descrição e o valor no painel Gerenciar loja.',category:'Digital',version:'',requirements:'',documentation:'',changelog:'',status:'active',published:false,archived:false,files:[],priceCents:null,storeDescription:'',storePublished:false,updatedAt:time});});s.products=(await read()).state.products;}return json({success:true,config:s.storeConfig||{title:'Loja Smoke',description:'Produtos digitais para o seu próximo nível.'},integrations:{efiPix:!!(env.EFI_CLIENT_ID&&env.EFI_CLIENT_SECRET&&env.EFI_CERT_P12_BASE64&&env.EFI_PIX_KEY),efiWebhook:!!s.storeConfig?.efiWebhookRegisteredAt,efiWebhookSecret:String(env.EFI_WEBHOOK_HMAC||'').length>=32,resend:!!(env.RESEND_API_KEY&&env.MAIL_FROM),resendWebhook:String(env.RESEND_WEBHOOK_SECRET||'').startsWith('whsec_'),discord:!!env.DISCORD_LOG_WEBHOOK_URL},coupons:(s.storeCoupons||[]).map(({id,code,type,value,minimumCents,maxUses,usedCount,reservedCount,startsAt,endsAt,productIds,active})=>({id,code,type,value,minimumCents,maxUses,usedCount,reservedCount,startsAt,endsAt,productIds,active})),products:s.products.filter(p=>!p.archived).map(p=>({id:p.id,name:p.name,description:p.description||'',storeDescription:p.storeDescription||'',priceCents:p.priceCents??null,storePublished:p.storePublished===true})),payments:(s.storeOrders||[]).slice(-100).reverse().map(order=>({id:order.id,productName:order.productName,amountCents:order.amountCents,status:order.status,createdAt:order.createdAt,username:order.username||'Visitante',emailMasked:order.email?`${order.email.slice(0,2)}***@${order.email.split('@').at(-1)}`:'—',licenseId:order.licenseId||null,keySuffix:order.keySuffix||null,deliveryStatus:order.deliveryStatus||'not_started',emailAcceptedAt:order.emailSentAt||null,emailDeliveredAt:order.emailDeliveredAt||null,deliveryAttempts:order.deliveryAttempts||0,refundStatus:order.refundStatus||null,canRefund:!!order.e2eId&&['paid','delivered','delivery_failed'].includes(order.status),events:(s.storeEvents||[]).filter(event=>event.orderId===order.id).slice(-30).reverse()}))}); }
      if(action==='store_my_orders')return json({success:true,orders:(s.storeOrders||[]).filter(order=>order.userId===u.id).slice(-100).reverse().map(order=>({id:order.id,productName:order.productName,amountCents:order.amountCents,status:order.status,deliveryStatus:order.deliveryStatus||'not_started',createdAt:order.createdAt,paidAt:order.paidAt||null,events:(s.storeEvents||[]).filter(event=>event.orderId===order.id).slice(-50).reverse().map(({type,at})=>({type,at}))}))});
      if(action==='store_license_search') {if(!manager(u))fail(403,'Acesso administrativo necessário.');const query=clean(input.query,120);if(!query)fail(400,'Informe o identificador da licença ou pedido.');const license=(s.licenses||[]).find(item=>item.id===query||item.sourceOrderId===query);if(!license)fail(404,'Licença não encontrada.');const order=(s.storeOrders||[]).find(item=>item.id===license.sourceOrderId),product=(s.products||[]).find(item=>license.productIds.includes(item.id));return json({success:true,license:{id:license.id,productId:product?.id||null,productName:product?.name||'Produto removido',orderId:order?.id||null,createdAt:license.createdAt,associatedAt:order?.paidAt||null,status:license.status,keySuffix:order?.keySuffix||null,deliveryStatus:order?.deliveryStatus||'unknown',emailAcceptedAt:order?.emailSentAt||null,emailDeliveredAt:order?.emailDeliveredAt||null,deliveryFailedAt:(s.storeEvents||[]).findLast(event=>event.orderId===order?.id&&event.type==='delivery_failed')?.at||null,adminInterventions:(s.storeEvents||[]).filter(event=>event.orderId===order?.id&&event.source==='admin').map(({type,at,details})=>({type,at,details})),events:(s.storeEvents||[]).filter(event=>event.orderId===order?.id).slice(-50).reverse()}});}
      if (action === 'preferences') return json({success:true,preferences:{notifications:u.preferences?.notifications!==false,reduceMotion:u.preferences?.reduceMotion===true}});
      if (action === 'me' || action === 'sync') {
        const clientRevision=Number(input.revision);
        if(action==='sync'&&Number.isFinite(clientRevision)&&clientRevision===s.revision)return json({success:true,unchanged:true,revision:s.revision,serverTime:time,policy:{pollSeconds:5,offlineAccessSeconds:0},luaMenuRewards:(s.luaMenuEntitlements||[]).filter(item=>item.userId===u.id).map(item=>{const menu=(s.luaMenus||[]).find(row=>row.id===item.menuId);return{id:item.id,menuId:item.menuId,name:menu?.name||'Menu removido',grantedAt:item.grantedAt,expiresAt:item.expiresAt||null,status:item.status==='active'&&item.expiresAt&&item.expiresAt<=time?'expired':item.status};})});
        // O catálogo é público para usuários autenticados; a licença continua
        // sendo exigida no device_check/download_ticket.
        const order=s.exeConfig?.productOrder||[];const products = s.products.filter(p => manager(u) ? !p.archived : !p.archived && p.published).sort((a,b)=>(order.includes(a.id)?order.indexOf(a.id):9999)-(order.includes(b.id)?order.indexOf(b.id):9999));
        const licenses = s.licenses.filter(l => manager(u) || l.userId === u.id || (u.role==='reseller'&&l.createdBy===u.id)).map(({ hash, devices, ...l }) => ({ ...l, deviceCount: devices.length, expiresAt: expiry(l, time), valid: validLicense(l, time) }));
        const luaMenuRewards=(s.luaMenuEntitlements||[]).filter(item=>item.userId===u.id).map(item=>{const menu=(s.luaMenus||[]).find(row=>row.id===item.menuId);return{id:item.id,menuId:item.menuId,name:menu?.name||'Menu removido',grantedAt:item.grantedAt,expiresAt:item.expiresAt||null,status:item.status==='active'&&item.expiresAt&&item.expiresAt<=time?'expired':item.status};});
        const posts = s.posts.filter(p => manager(u) || (p.published && (!p.publishAt || p.publishAt <= time) && (!p.productId || access(s, u, p.productId, time))));
        const publishedDesignerConfig={...defaultDesignerConfig(),...(s.designerConfig||{})};
        const dashboardConfig=Object.fromEntries(['dashboardOwnerTitle','dashboardOwnerDescription','dashboardOwnerCta','dashboardOwnerTarget','dashboardClientTitle','dashboardClientDescription','dashboardClientCta','dashboardClientTarget'].map(key=>[key,publishedDesignerConfig[key]]));
        const preview=manager(u)&&u.exePreviewUntil>time&&!!s.exeDraft;
        const notifications=(s.notifications||[]).filter(item=>item.userId===u.id).sort((a,b)=>b.createdAt-a.createdAt).slice(0,50);
        const activity=(s.audit||[]).filter(item=>item.userId===u.id).sort((a,b)=>b.at-a.at).slice(0,100);
        const releases=(s.releases||[]).filter(r=>manager(u)||(r.published&&access(s,u,r.manifest.productId,time)));
        const discordIdentity=(u.identities||[]).find(identity=>identity.provider==='discord'),discordAvatar=linkedDiscordAvatar(s,u),syncedUser=discordAvatar&&discordIdentity?{...u,identities:(u.identities||[]).map(identity=>identity===discordIdentity?{...identity,avatarUrl:discordAvatar,avatarUpdatedAt:(s.discordAuthorizations||[]).find(item=>item.discordUserId===identity.subject)?.lastSyncedAt||identity.linkedAt||null}:identity)}:u;
        return json({ success: true, syncBundleVersion:1, user: { ...publicUser(syncedUser), providers:(u.identities||[]).map(i=>i.provider), keyProductIds:u.role==='reseller'?(u.keyProductIds||[]):undefined, luaMenuIds:u.role==='reseller'?(u.luaMenuIds||[]):undefined }, products:products.filter(p=>input.client!=='exe'||licenses.some(l=>l.userId===u.id&&l.valid&&l.productIds?.includes(p.id))).map(p=>({...p,categoryId:p.categoryId||('category_'+sha(String(p.category||'Sem categoria')).slice(0,20))})), licenses, luaMenuRewards, posts, favorites:(s.favorites||[]).find(item=>item.userId===u.id)?.productIds||[], preferences:{notifications:u.preferences?.notifications!==false,reduceMotion:u.preferences?.reduceMotion===true}, downloadGuide:s.downloadGuide||defaultDownloadGuide(), showcaseImages:manager(u)?s.showcaseImages||{}:undefined, hostedFiles:manager(u)?(s.hostedFiles||[]):undefined, designerConfig:manager(u)?publishedDesignerConfig:undefined, dashboardConfig, designerDraftConfig:manager(u)?s.designerDraftConfig||null:undefined, designerHistory:manager(u)?(s.designerHistory||[]):undefined, catalogInitialized:s.smokeCatalogVersion===1, revision:s.revision, serverTime:time, policy:{pollSeconds:5,offlineAccessSeconds:0}, metrics:manager(u)?{users:s.users.length,products:s.products.filter(p=>!p.archived).length,activeLicenses:s.licenses.filter(l=>l.userId&&validLicense(l,time)).length,files:s.products.reduce((n,p)=>n+p.files.length,0)+(s.hostedFiles||[]).length}:undefined, exeConfig:{success:true,...publicExeConfig(preview?{...s,exeConfig:s.exeDraft}:s),preview:!!preview}, notifications, activity, releases, luaMenus: manager(u) || u.role === 'reseller' ? (s.luaMenus || []).filter(m => manager(u) || (u.luaMenuIds || []).includes(m.id)).map(({ luaCode, ...m }) => ({ ...m, hasLua: !!m.luaFileId || !!luaCode })) : (s.luaMenus || []).filter(m => m.published && m.status === 'active').map(({ luaCode, ...m }) => ({ ...m, hasLua: !!m.luaFileId || !!luaCode })), luaMenuRevision: s.luaMenuRevision || 0 });
      }
      if (action === 'status') return json({ success: true, services: s.products.filter(p => p.published && !p.archived && (manager(u) || s.licenses.some(l => l.userId === u.id && l.productIds.includes(p.id) && validLicense(l, time)))).map(p => ({ id: p.id, name: p.name, status: p.status })), checkedAt: time });
      if (action === 'games_catalog') return json({ success:true, games:(s.games||[]).filter(game=>manager(u)||game.published===true).map(({id,name,category,url,cover,description,published,updatedAt})=>({id,name,category,url,cover,description,published,updatedAt})) });
      if (action === 'lua_menu_admin') {
        if (!manager(u) && u.role !== 'reseller') fail(403, 'Acesso administrativo necessário.');
        return json({ success: true, menus: (s.luaMenus || []).filter(menu => canManageLuaMenu(u, menu.id, s.luaMenus || [])).map(({ luaCode, ...m }) => ({ ...m, hasLua: !!m.luaFileId || !!luaCode })), revision: s.luaMenuRevision || 0, products: manager(u) ? s.products.filter(p => !p.archived).map(p => ({ id: p.id, name: p.name })) : [] });
      }
      if (action === 'lua_menu_key_list') {
        const menu = (s.luaMenus || []).find(item => item.id === input.menuId);
        if (!menu) fail(404, 'Menu não encontrado.');
        if (!canManageLuaMenu(u, menu.id, s.luaMenus || [])) fail(403, 'Você não tem permissão para gerenciar este menu Lua.');
        const users = new Map((s.users || []).map(item => [item.id, item.username]));
        return json({ success:true, keys:(s.luaMenuKeys || []).filter(item => item.menuId === menu.id).map(item => ({ id:item.id, suffix:item.suffix, status:item.status, createdAt:item.createdAt, createdBy:item.createdBy, durationDays:item.durationDays, redeemByAt:item.redeemByAt || null, redeemedAt:item.redeemedAt || null, redeemedBy:item.redeemedBy ? users.get(item.redeemedBy) || 'Conta removida' : null, expiresAt:item.entitlementId ? (s.luaMenuEntitlements || []).find(grant => grant.id === item.entitlementId)?.expiresAt || null : null })).sort((a,b)=>b.createdAt-a.createdAt) });
      }
      if (action === 'lua_menu_rewards') {
        const rewards = (s.luaMenuEntitlements || []).filter(item => item.userId === u.id && (!(s.luaMenus || []).some(menu=>menu.id===item.menuId) || (s.luaMenus || []).some(menu=>menu.id===item.menuId&&menu.accessType==='premium'))).map(item => { const menu=(s.luaMenus || []).find(row=>row.id===item.menuId); const deviceMatches=!!exeDeviceFingerprint&&item.deviceFingerprint===exeDeviceFingerprint;return { id:item.id, menuId:item.menuId, name:menu?.name || 'Menu removido', version:menu?.version || '', game:menu?.game || 'FiveM', grantedAt:item.grantedAt, expiresAt:item.expiresAt || null, status:item.status === 'active' && item.expiresAt && item.expiresAt <= time ? 'expired' : item.status==='active'&&!deviceMatches?'device_mismatch':item.status, available:!!menu && menu.accessType==='premium' && menu.published === true && menu.status === 'active' && item.status === 'active' && deviceMatches && (!item.expiresAt || item.expiresAt > time) }; }).sort((a,b)=>b.grantedAt-a.grantedAt);
        return json({success:true,rewards,serverTime:time});
      }
      if (action === 'lua_menu_list') {
        const menus = (s.luaMenus || []).filter(m => manager(u) || (m.published && m.status === 'active'));
        return json({ success: true, menus: menus.map(({ luaCode, ...m }) => ({ ...m, hasLua: !!m.luaFileId || !!luaCode })), revision: s.luaMenuRevision || 0 });
      }
      if (action === 'lua_menu_detail') {
        const menu = (s.luaMenus || []).find(m => m.id === input.id);
        if (!menu) fail(404, 'Menu não encontrado.');
        if (!manager(u) && (!menu.published || menu.status !== 'active')) fail(404, 'Menu não encontrado.');
        const { luaCode, ...safe } = menu;
        return json({ success: true, menu: { ...safe, hasLua: !!menu.luaFileId || !!luaCode } });
      }
      if (action === 'lua_menu_sync') {
        const rev = s.luaMenuRevision || 0;
        // The revision is global, but the menu payload is user-specific (licenses,
        // redeemed keys, revocations and device-bound entitlements). A matching
        // global revision therefore cannot prove that this executor has the right
        // access state. Always send the compact menu list so every refresh repairs
        // stale/empty client caches and reflects per-user access changes.
        // Free menus are visible to every signed-in account, including drafts;
        // publication/status still gates execution in lua_menu_download and the DLL.
        // Premium catalog entries stay visible to signed-in users. Access flags
        // decide whether the executor can run each menu after it is selected.
        const menus = (s.luaMenus || []).filter(m => manager(u) || m.accessType === 'free' || (m.published && m.status === 'active'));
        const result = menus.map(m => {
          const isFree = m.accessType === 'free';
          const entitlement = validMenuEntitlement(s,u.id,m.id,time,exeDeviceId);
          const hasAccess = manager(u) || isFree || !!entitlement;
          return { id: m.id, name: m.name, description: m.description, category: m.category, game: m.game, version: m.version, accessType: m.accessType, published: m.published === true, status: m.status || 'active', imageFileId: m.imageFileId, requirements: m.requirements, downloads: m.downloads || 0, updatedAt: m.updatedAt, hasAccess, keyRequired:!isFree&&!manager(u)&&!hasAccess, hasMenuKey:!!entitlement, hasLua: !!m.luaFileId || !!m.luaCode, luaSha256: hasAccess ? (m.luaSha256 || null) : null, luaSize: hasAccess ? (m.luaSize || 0) : 0 };
        });
        const allMenus=s.luaMenus||[];
        const freeStored=allMenus.filter(m=>m.accessType==='free').length;
        const premiumStored=allMenus.filter(m=>m.accessType==='premium').length;
        const premiumReturned=result.filter(m=>m.accessType==='premium').length;
        console.info(`[lua-menu-sync] request=${request.headers.get('x-request-id')||'local'} role=${u.role} namespace=${env.AURORA_STORE||'smoke-discloud-v1'} stored=${allMenus.length} free=${freeStored} freePublishedActive=${allMenus.filter(m=>m.accessType==='free'&&m.published===true&&m.status==='active').length} premium=${premiumStored} premiumReturned=${premiumReturned} returned=${result.length} revision=${rev}`);
        return json({ success: true, menus: result, revision: rev, serverTime: time });
      }
      if (action === 'lua_menu_source_export') {
        if (u.role !== 'owner') fail(403, 'Somente o proprietário pode exportar o arquivo Lua.');
        const menu = (s.luaMenus || []).find(m => m.id === input.id);
        if (!menu) fail(404, 'Menu não encontrado.');
        let bytes;
        if (menu.luaFileId) {
          const stored = await db().get(`file/${menu.luaFileId}`, { type: 'arrayBuffer' });
          if (stored) bytes = Buffer.from(stored);
        } else if (menu.luaCode) bytes = Buffer.from(menu.luaCode, 'utf8');
        if (!bytes?.length) fail(404, 'Código Lua não encontrado para este menu.');
        return json({ success: true, contentBase64: bytes.toString('base64'),
          fileName: `${clean(menu.name, 100) || 'menu'}.lua`, size: bytes.length,
          sha256: sha(bytes) });
      }
      if (action === 'lua_menu_download') {
        const menu = (s.luaMenus || []).find(m => m.id === input.id);
        if (!menu || (!manager(u) && (!menu.published || menu.status !== 'active'))) fail(404, 'Menu não encontrado.');
        const entitlement=validMenuEntitlement(s,u.id,menu.id,time,exeDeviceId);
        if (!manager(u) && menu.accessType !== 'free' && !entitlement) fail(403, 'Você não tem acesso a este menu Premium. Resgate a key deste menu.');
        let code = null;
        if (menu.luaFileId) {
          const bytes = await db().get(`file/${menu.luaFileId}`, { type: 'arrayBuffer' });
          if (bytes) code = Buffer.from(bytes).toString('utf8');
        } else if (menu.luaCode) {
          code = menu.luaCode;
        }
        if (!code) fail(404, 'Código Lua não encontrado para este menu.');
        await mutate(state => { const m = (state.luaMenus || []).find(x => x.id === input.id); if (m) m.downloads = (m.downloads || 0) + 1; });
        return json({ success: true, code, name: menu.name, version: menu.version, sha256: menu.luaSha256 });
      }
      if (action === 'file_image') { const p = s.products.find(p => p.id === input.productId), f = p?.files.find(f => f.id === input.fileId); if (!f || (!manager(u) && !access(s, u, p.id, time))) fail(403, 'Imagem não autorizada.'); const bytes = await db().get(`file/${f.id}`, { type:'arrayBuffer' }); if (!bytes) fail(404, 'Imagem não encontrada.'); const type = /\.png$/i.test(f.name) ? 'image/png' : /\.webp$/i.test(f.name) ? 'image/webp' : /\.gif$/i.test(f.name) ? 'image/gif' : 'image/jpeg'; return json({ success:true, dataUrl:`data:${type};base64,${Buffer.from(bytes).toString('base64')}`, name:f.name, size:f.size }); }
      if (action === 'multiloader_info') { return json({ success: true, multiloader: s.multiloaderMeta || null }); }
      if (action === 'multiloader_upload') {
        if (!manager(u)) fail(403, 'Acesso administrativo necessário.');
        const name = clean(input.name, 120), encoded = String(input.contentBase64 || '');
        if (!/\.zip$/i.test(name)) fail(400, 'Envie um arquivo ZIP.');
        if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) fail(400, 'Arquivo inválido.');
        const data = Buffer.from(encoded, 'base64');
        if (!data.length || data.length > 80 * 1024 * 1024) fail(413, 'Envie um arquivo ZIP de até 80 MB.');
        if (data.toString('ascii', 0, 2) !== 'PK') fail(400, 'O conteúdo não é um ZIP válido.');
        const fileId = randomUUID();
        await db().set(`multiloader/${fileId}`, data);
        const oldId = s.multiloaderMeta?.fileId;
        await mutate(state => {
          state.multiloaderMeta = { fileId, name, size: data.length, sha256: sha(data), uploadedAt: time, uploadedBy: u.id };
          audit(state, u, 'multiloader_upload', fileId, time, 'success', { sessionId: session?.id, origin: 'site', ip, details: `${name} (${(data.length / 1024 / 1024).toFixed(1)} MB)` });
        });
        if (oldId) await db().delete?.(`multiloader/${oldId}`).catch(() => {});
        return json({ success: true, message: 'Multiloader atualizado com sucesso.' });
      }
      if (action === 'download_ticket') { const p = s.products.find(p => p.id === input.productId), f = p?.files.find(f => f.id === input.fileId); if (!f || (!manager(u) && !access(s, u, p.id, time))) fail(403, 'Você não tem acesso a este arquivo.'); const isDll = /\.dll$/i.test(f.name || ''), pName = norm(p.name || ''), pId = norm(p.id || ''), isMenuProduct = pName.includes('menu') || pName.includes('inscri') || pId.includes('menu') || pId.includes('inscri'); if (isDll && isMenuProduct && input.mode !== 'inject' && !manager(u)) fail(403, 'Este arquivo está protegido e disponível apenas via injeção no aplicativo.'); const ticketId = randomUUID(); const payload = Buffer.from(JSON.stringify({ userId: u.id, sessionId: session.id, productId: p.id, fileId: f.id, ticketId, until: time + 60000 })).toString('base64url'); return json({ success: true, url: `/api/auth?download=${payload}.${createHmac('sha256', secret()).update(payload).digest('hex')}`, sha256: f.sha256, size: f.size, name: f.name }); }
      if (action === 'avatar_image') { if(u.avatar?.kind==='preset'){let bytes=await presetImage(u.avatar.preset);if(bytes)bytes=await withAvatarFrame(bytes,u.avatar.frame);if(!bytes)fail(404,'Avatar indisponível.');return new Response(bytes,{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store'}});}if(!u.avatar?.fileId)return discordAvatarResponse(linkedDiscordAvatar(s,u));let bytes=await db().get(`file/${u.avatar.fileId}`,{type:'arrayBuffer'});if(bytes&&u.avatar.type==='image/webp')bytes=await normalizeAvatar(Buffer.from(bytes));if(bytes)bytes=await withAvatarFrame(Buffer.from(bytes),u.avatar.frame);if(!bytes)fail(404,'Imagem de perfil não encontrada.');return new Response(bytes,{headers:{'Content-Type':u.avatar.type==='image/webp'?'image/png':u.avatar.type,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin','Content-Security-Policy':"default-src 'none'; sandbox"}}); }
      if (action === 'sessions') return json({ success: true, sessions: s.sessions.filter(x => x.userId === u.id && x.expiresAt > time).map(({ hash, ...x }) => ({ ...x, current: x.id === session.id })) });
      if (action === 'discord_reconnect_status') { const guildId=String(s.discordAdmin?.guildId||env.DISCORD_GUILD_ID||''); return json({ success:true, configured:!!(oauthOptions(env).discord&&env.DISCORD_BOT_TOKEN&&/^\d{17,20}$/.test(guildId)), linked:(u.identities||[]).some(i=>i.provider==='discord'), discordName:(u.identities||[]).find(i=>i.provider==='discord')?.discordName||null, lastJoinedAt:u.discordGuildJoinedAt||null }); }
      if (action === 'admin_users') { if (!manager(u) && u.role !== 'support') fail(403, 'Acesso restrito.'); return json({ success: true, users: s.users.filter(x => !input.search || norm(x.username + ' ' + x.email + ' ' + (x.identities||[]).filter(i=>i.provider==='discord').map(i=>i.discordName+' '+i.subject).join(' ')).includes(norm(input.search))).map(x => ({ ...publicUser(x), keyProductIds:u.role==='owner'&&x.role==='reseller'?(x.keyProductIds||[]):undefined, luaMenuIds:u.role==='owner'&&x.role==='reseller'?(x.luaMenuIds||[]):undefined, discordName:(x.identities||[]).find(i=>i.provider==='discord')?.discordName||null, discordId:(x.identities||[]).find(i=>i.provider==='discord')?.subject||null, discordGuildJoinedAt:x.discordGuildJoinedAt||null })) }); }
      if (action === 'discord_reconnect_users') { if(u.role!=='owner')fail(403,'Somente o proprietário pode ver o relatório de reconexões.'); return json({success:true,configured:!!(oauthOptions(env).discord&&env.DISCORD_BOT_TOKEN&&/^\d{17,20}$/.test(String(env.DISCORD_GUILD_ID||''))),users:s.users.filter(x=>(x.identities||[]).some(i=>i.provider==='discord')).map(x=>({username:x.username,discordName:(x.identities||[]).find(i=>i.provider==='discord')?.discordName||'',discordId:(x.identities||[]).find(i=>i.provider==='discord')?.subject||'',lastJoinedAt:x.discordGuildJoinedAt||null}))}); }
      if (action === 'exe_telemetry') {
        const { user, session } = auth((await read()).state, request, time);
        const event = clean(input.event, 80);
        if (!/^exe_[a-z0-9_]+$/i.test(event)) fail(400, 'Evento do EXE inválido.');
        await mutate(state => audit(state, user, event, clean(input.target || 'exe', 200), time, input.result === 'failure' ? 'failure' : 'success', { origin:'exe', sessionId:session.id, deviceId:input.deviceId, deviceKey:env.AUTH_SECRET, licenseId:clean(input.licenseId, 100), productId:clean(input.productId,120), ip, correlationId:request.headers.get('x-request-id'), details:clean(input.details, 500) }));
        return json({ success:true });
      }
      if (action === 'audit') {
        if (!manager(u)) fail(403, 'Acesso restrito.');
        const from = Number(input.from) || time - DAY * 90, to = Number(input.to) || time;
        const rows = s.audit.filter(a => a.at >= from && a.at <= to && (!input.search || norm(a.action + ' ' + a.actor + ' ' + a.target + ' ' + a.category + ' ' + a.userId + ' ' + a.discordId + ' ' + a.licenseId + ' ' + a.productId + ' ' + a.deviceId + ' ' + a.correlationId).includes(norm(input.search))) && (!input.userId || a.userId === input.userId) && (!input.discordId || a.discordId === input.discordId) && (!input.licenseId || a.licenseId === input.licenseId) && (!input.productId || a.productId === input.productId) && (!input.deviceId || a.deviceId === input.deviceId) && (!input.category || a.category === input.category) && (!input.severity || a.severity === input.severity) && (!input.origin || a.origin === input.origin) && (!input.status || a.result === input.status)).reverse();
        const page = Math.max(1, Math.min(1000, Math.floor(Number(input.page)) || 1)), pageSize = Math.min(100, Math.max(1, Number(input.pageSize) || 30));
        if (input.format === 'json') return json({ success:true, total:rows.length, logs:rows.slice(0, 10000) });
        if (input.format === 'csv') { const csv = ['id,data,categoria,evento,usuario,origem,gravidade,status,correlationId', ...rows.slice(0,10000).map(a => [a.id,new Date(a.at).toISOString(),a.category,a.action,a.actor,a.origin,a.severity,a.result,a.correlationId].map(v => `"${String(v ?? '').replaceAll('"','""')}"`).join(','))].join('\n'); return new Response(csv, { headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="smoke-auditoria.csv"','Cache-Control':'no-store'} }); }
        const queue=s.discordAuditQueue||[];const metrics = { total:rows.length, last24h:rows.filter(a=>a.at>time-DAY).length, errors:rows.filter(a=>a.severity==='error'||a.result==='failure').length, critical:rows.filter(a=>a.severity==='critical').length,logins24h:rows.filter(a=>a.at>time-DAY&&a.category==='authentication'&&a.action.includes('login')&&a.result==='success').length,licenseKeysGenerated:rows.filter(a=>a.action==='license_create').length,licensesActivated:rows.filter(a=>a.action==='license_redeem').length,exeErrors:rows.filter(a=>a.origin==='exe'&&(a.result==='failure'||a.severity==='error')).length,apiErrors:rows.filter(a=>a.action.includes('error')||a.action.includes('failure')).length,origins:Object.fromEntries(['site','api','exe'].map(k=>[k,rows.filter(a=>a.origin===k).length])),discordPending:queue.length,discordFailed:queue.filter(item=>item.attempts>0).length,discordDeliveredTotal:s.discordAuditDelivered||0,discordFailuresTotal:s.discordAuditFailures||0 };
        return json({ success:true, total:rows.length, page, pageSize, metrics, logs:rows.slice((page-1)*pageSize, page*pageSize) });
      }
      if (action === 'tickets') return json({ success: true, tickets: s.tickets.filter(t => manager(u) || u.role === 'support' || t.userId === u.id) });
      if (action === 'releases') return json({ success: true, releases: s.releases.filter(r => manager(u) || (r.published && access(s, u, r.manifest.productId, time))), verificationKey: env.UPDATE_PUBLIC_KEY || null });
      if (action === 'hosted_file_upload' || action === 'hosted_file_replace') {
        if(!manager(u))fail(403,'Acesso restrito.');const name=clean(input.name,120),ext=name.toLowerCase().split('.').pop(),types={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',mp4:'video/mp4',webm:'video/webm',pdf:'application/pdf',txt:'text/plain; charset=utf-8',csv:'text/csv; charset=utf-8',zip:'application/zip'},type=types[ext],encoded=String(input.contentBase64||'');
        if(!/^[\p{L}\p{N}_. ()-]+\.(png|jpe?g|webp|gif|pdf|txt|csv|zip|mp4|webm)$/iu.test(name)||!type)fail(400,'Tipos aceitos: PNG, JPG, WEBP, GIF, PDF, TXT, CSV e ZIP.');if(!['public','private'].includes(input.visibility||'private'))fail(400,'Visibilidade inválida.');if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))fail(400,'Arquivo inválido.');const data=Buffer.from(encoded,'base64');if(!data.length||data.length>20*1024*1024)fail(413,'Envie um arquivo de até 20 MB.');
        const signatures={png:data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])),jpg:data[0]===255&&data[1]===216&&data.at(-2)===255&&data.at(-1)===217,webp:data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP',gif:data.toString('ascii',0,3)==='GIF',pdf:data.toString('ascii',0,5)==='%PDF-',zip:data.toString('ascii',0,2)==='PK',mp4:data.toString('ascii',4,8)==='ftyp',webm:data.subarray(0,4).equals(Buffer.from([26,69,223,163]))};if(signatures[ext==='jpeg'?'jpg':ext]===false)fail(400,'O conteúdo não corresponde ao formato informado.');if(['txt','csv'].includes(ext)&&data.includes(0))fail(400,'Arquivo de texto inválido.');
        const optimized=type.startsWith('image/')?await inspectLibraryImage(data,type):{bytes:data};if(optimized.bytes.length>12*1024*1024)fail(413,'A mídia otimizada deve ter até 12 MB.');
        stagedFile={id:randomUUID(),name,size:optimized.bytes.length,sha256:sha(optimized.bytes),type,width:optimized.width,height:optimized.height,frames:optimized.frames,visibility:input.visibility||'private',category:clean(input.category,60)||'Geral',createdAt:time};await db().set(`hosted/${stagedFile.id}`,optimized.bytes);
      }
      if (action === 'file_upload') {
        if (!manager(u)) fail(403, 'Acesso restrito.'); const name = clean(input.name, 120);
        if (!/^[\p{L}\p{N}_. ()-]+\.(zip|png|jpe?g|webp|pdf|txt|csv|dll|exe)$/iu.test(name)) fail(400, 'Tipos aceitos: ZIP, PNG, JPG, WEBP, PDF, TXT, CSV, DLL e EXE.');
        const encoded = String(input.contentBase64 || ''); if (encoded.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded) || (encoded.includes('=') && encoded.indexOf('=') < encoded.length - 2)) fail(400, 'Arquivo inválido.'); const data = Buffer.from(encoded, 'base64'); const maxSize = /\.(dll|exe)$/i.test(name) ? 50 * 1024 * 1024 : 20 * 1024 * 1024; if (!data.length || data.length > maxSize) fail(413, `Envie um arquivo de até ${maxSize / 1024 / 1024} MB.`);
        if (!s.products.some(p => p.id === input.productId)) fail(404, 'Produto não encontrado.'); stagedFile = { id: randomUUID(), name, size: data.length, sha256: sha(data), createdAt: time }; fileUploadPhase = 'blob_store'; await db().set(`file/${stagedFile.id}`, data); fileUploadPhase = 'product_metadata';
      }
      if (action === 'showcase_image_save') {
        const { state }=await read(), { user }=auth(state,request,time);if(!manager(user))fail(403,'Acesso administrativo necessário.');
        const slot=String(input.slot||''),name=clean(input.name,120),ext=name.toLowerCase().split('.').pop(),types={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'},type=types[ext],encoded=String(input.contentBase64||'');
        if(!['library','updates','support'].includes(slot))fail(400,'Prévia inválida.');if(!type||input.type!==type)fail(400,'Use PNG, JPG ou WEBP.');
        if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))fail(400,'Imagem inválida.');const data=Buffer.from(encoded,'base64');if(!data.length||data.length>20*1024*1024)fail(413,'Envie uma imagem de até 20 MB.');
        const valid=type==='image/png'?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):type==='image/jpeg'?data[0]===255&&data[1]===216&&data.at(-2)===255&&data.at(-1)===217:data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';if(!valid)fail(400,'O conteúdo não corresponde ao formato da imagem.');
        stagedFile={id:randomUUID(),name,size:data.length,sha256:sha(data),type,createdAt:time};await db().set(`file/${stagedFile.id}`,data);
      }
      if (action === 'store_banner_save') {
        if(!manager(u))fail(403,'Acesso administrativo necessário.');const name=clean(input.name,120),ext=name.toLowerCase().split('.').pop(),types={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'},type=types[ext],encoded=String(input.contentBase64||'');if(!type||input.type!==type)fail(400,'Use PNG, JPG ou WEBP.');if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))fail(400,'Imagem inválida.');const data=Buffer.from(encoded,'base64');if(!data.length||data.length>20*1024*1024)fail(413,'Envie uma imagem de até 20 MB.');const valid=type==='image/png'?data.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):type==='image/jpeg'?data[0]===255&&data[1]===216&&data.at(-2)===255&&data.at(-1)===217:data.toString('ascii',0,4)==='RIFF'&&data.toString('ascii',8,12)==='WEBP';if(!valid)fail(400,'O conteúdo não corresponde ao formato da imagem.');stagedFile={id:randomUUID(),name,size:data.length,sha256:sha(data),type,createdAt:time};await db().set(`file/${stagedFile.id}`,data);
      }
      if (action === 'avatar_update' && input.contentBase64) {
        if(input.preset)fail(400,'Escolha uma imagem ou um avatar da galeria.');
        const name=clean(input.name,120),ext=name.toLowerCase().split('.').pop(),types={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp'},type=types[ext],encoded=String(input.contentBase64||'');
        if(!type||input.type!==type)fail(400,'Use uma imagem PNG, JPG ou WEBP.');
        if(!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded))fail(400,'Imagem inválida.');
        const bytes=Buffer.from(encoded,'base64');if(!bytes.length||bytes.length>512*1024)fail(413,'A imagem do avatar deve ter até 512 KB.');
        const valid=type==='image/png'?bytes.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])):type==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217:bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP';
        if(!valid)fail(400,'O conteúdo não corresponde ao formato da imagem.');
        const optimized=await normalizeAvatar(bytes);stagedFile={id:randomUUID(),name:'avatar.png',size:optimized.length,sha256:sha(optimized),type:'image/png',createdAt:time};await db().set(`file/${stagedFile.id}`,optimized);
      }
      if(action==='store_checkout_create'){
        const current=(await read()).state,{user}=auth(current,request,time);rate(current,ip,action,time,8,3600000);const p=current.products.find(item=>item.id===input.productId&&!item.archived&&item.storePublished&&(item.status||'active')==='active'&&Number.isInteger(item.priceCents)&&item.priceCents>0);if(!p)fail(404,'Produto não encontrado ou indisponível para compra.');if(!env.EFI_PIX_KEY)fail(503,'Configure EFI_PIX_KEY como variável privada no servidor.');const email=norm(input.email||user.email);if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254)fail(400,'Informe um e-mail válido para receber a licença.');const couponCode=clean(input.couponCode,32).toUpperCase(),requestKey=String(input.idempotencyKey||'');if(!/^[a-f0-9-]{36}$/i.test(requestKey))fail(400,'Atualize a página e tente novamente.');let order=(current.storeOrders||[]).find(item=>item.userId===user.id&&item.idempotencyKey===requestKey);const coupon=couponCode?(current.storeCoupons||[]).find(item=>item.code===couponCode):null,pricing=order?{amountCents:order.amountCents,discountCents:order.discountAmountCents||0}:couponCode?calculateStoreCoupon(coupon,p.priceCents,p.id,time):{amountCents:p.priceCents,discountCents:0};if(order&&(order.productId!==p.id||order.email!==email||order.couponCode!==(couponCode||null)))fail(409,'Esta solicitação já foi usada em outro pedido.');if(!order){order={id:randomUUID(),idempotencyKey:requestKey,txid:randomBytes(16).toString('hex'),userId:user.id,username:user.username,email,productId:p.id,productName:p.name,originalAmountCents:p.priceCents,discountAmountCents:pricing.discountCents,couponId:coupon?.id||null,couponCode:coupon?.code||null,amountCents:pricing.amountCents,status:'creating',createdAt:time,deliveryStatus:'not_started',deliveryAttempts:0};await mutate(s=>{s.storeOrders||=[];s.storeEvents||=[];if(!s.storeOrders.some(item=>item.idempotencyKey===requestKey)){if(couponCode){const liveCoupon=(s.storeCoupons||[]).find(item=>item.code===couponCode);calculateStoreCoupon(liveCoupon,p.priceCents,p.id,time);liveCoupon.reservedCount=(liveCoupon.reservedCount||0)+1;}s.storeOrders.push(order);s.storeEvents.push({id:randomUUID(),orderId:order.id,type:'order_created',at:time,source:'store',details:{productId:p.id,amountCents:pricing.amountCents,discountAmountCents:pricing.discountCents,emailMasked:`${email.slice(0,2)}***@${email.split('@').at(-1)}`}});}});order=(await read()).state.storeOrders.find(item=>item.idempotencyKey===requestKey);}if(order.copyPaste)return json({success:true,orderId:order.id,copyPaste:order.copyPaste,qrCodeImage:order.qrCodeImage||'',amountCents:order.amountCents,discountAmountCents:order.discountAmountCents});let charge;try{charge=await efiRequest(`/v2/cob/${order.txid}`,{method:'PUT',body:{calendario:{expiracao:3600},valor:{original:(order.amountCents/100).toFixed(2)},chave:env.EFI_PIX_KEY,solicitacaoPagador:`Smoke · ${order.productName}`}});}catch{charge=await efiRequest(`/v2/cob/${order.txid}`);}const qr=await efiRequest(`/v2/loc/${charge.loc.id}/qrcode`);if(charge.txid!==order.txid)fail(502,'A Efí retornou uma cobrança diferente do pedido.');await mutate(s=>{const saved=s.storeOrders.find(item=>item.id===order.id);if(!saved)return;saved.status='pending';saved.efiLocationId=charge.loc.id;saved.copyPaste=charge.pixCopiaECola||qr.qrcode;saved.qrCodeImage=qr.imagemQrcode||'';saved.expiresAt=now()+3600000;s.storeEvents||=[];s.storeEvents.push({id:randomUUID(),orderId:saved.id,type:'charge_created',at:now(),source:'efi',details:{txid:saved.txid,amountCents:saved.amountCents}});});const ready=(await read()).state.storeOrders.find(item=>item.id===order.id);return json({success:true,orderId:ready.id,copyPaste:ready.copyPaste,qrCodeImage:ready.qrCodeImage||'',amountCents:ready.amountCents,discountAmountCents:ready.discountAmountCents});
      }
      if(action==='store_order_check'){
        const current=(await read()).state,{user}=auth(current,request,time),order=current.storeOrders?.find(item=>item.id===input.orderId&&item.userId===user.id);if(!order)fail(404,'Pedido não encontrado.');await confirmStoreOrder(order.id);const latest=(await read()).state.storeOrders.find(item=>item.id===order.id);return json({success:true,status:latest.status});
      }
      if (action === 'lua_menu_file_upload') {
        if (!canManageLuaMenu(u, input.menuId, s.luaMenus || [])) fail(403, 'Acesso restrito.');
        const name = clean(input.name, 120);
        if (!/\.(lua|txt)$/i.test(name)) fail(400, 'Apenas arquivos .lua ou .txt são aceitos.');
        const encoded = String(input.contentBase64 || '');
        if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) fail(400, 'Arquivo inválido.');
        const data = Buffer.from(encoded, 'base64');
        if (!data.length || data.length > 50 * 1024 * 1024) fail(413, 'Envie um arquivo Lua de até 50 MB.');
        if (data.includes(0)) fail(400, 'O arquivo contém bytes nulos e não parece ser um script Lua válido.');
        const menuId = input.menuId;
        if (!menuId || !(s.luaMenus || []).some(m => m.id === menuId)) fail(404, 'Menu não encontrado.');
        stagedFile = { id: randomUUID(), name, size: data.length, sha256: sha(data), createdAt: time };
        await db().set(`file/${stagedFile.id}`, data);
      }
      const result = await mutate(state => execute(state, request, input, action, time, ip, stagedFile));
      if(['store_banner_save','store_banner_remove'].includes(action)&&result.oldBannerId)await db().delete?.(`file/${result.oldBannerId}`).catch(()=>{});
      if(action==='store_delivery_resend'&&result.resendOrderId)await deliverStoreOrder(result.resendOrderId,{actorId:'admin',reason:input.reason});
      if(action==='hosted_file_remove'&&result.removedId)await db().delete?.(`hosted/${result.removedId}`).catch(()=>{});
      if(action==='hosted_file_replace'&&result.oldBlobId)await db().delete?.(`hosted/${result.oldBlobId}`).catch(()=>{});
      if(action==='lua_menu_file_upload'&&result.oldLuaFileId)await db().delete?.(`file/${result.oldLuaFileId}`).catch(()=>{});
      if(action==='lua_menu_delete'&&result.removedFileId)await db().delete?.(`file/${result.removedFileId}`).catch(()=>{});
      if(action==='avatar_update'&&result.oldAvatarId){const latest=(await read()).state;if(!latest.users.some(user=>user.avatar?.fileId===result.oldAvatarId))await db().delete?.(`file/${result.oldAvatarId}`).catch(()=>{});delete result.oldAvatarId;}
      if (result.mail) { const { to, token } = result.mail; delete result.mail; await mail(to, 'Verifique seu e-mail — Smoke', `<a href="${env.PUBLIC_SITE_URL || url.origin}/dashboard?verify=${token}">Verificar e-mail</a>`); }
      return json(result);
    } catch (error) {
      if (action === 'file_upload') {
        const code = String(error?.code || 'unknown').replace(/[^A-Z0-9_-]/gi, '').slice(0, 32);
        const safeMessage = String(error?.message || '').replace(/[^A-Za-z0-9 _:-]/g, '').slice(0, 120);
        console.error('[smoke-auth] file upload failed', request.headers.get('x-request-id') || 'no-request-id', fileUploadPhase, Number(error?.status) || 503, error?.name || 'unknown', code, safeMessage);
      }
      if(['hosted_file_upload','hosted_file_replace'].includes(action)&&stagedFile?.id)try{await db().delete?.(`hosted/${stagedFile.id}`);}catch{}
      if(action==='store_banner_save'&&stagedFile?.id)try{const latest=(await read()).state;if(latest.storeConfig?.banner?.id!==stagedFile.id)await db().delete?.(`file/${stagedFile.id}`);}catch{}
      if(action==='avatar_update'&&stagedFile?.id)try{const latest=(await read()).state;if(!latest.users.some(user=>user.avatar?.fileId===stagedFile.id))await db().delete?.(`file/${stagedFile.id}`);}catch{}
      if(action==='lua_menu_file_upload'&&stagedFile?.id)try{const latest=(await read()).state;if(!(latest.luaMenus||[]).some(m=>m.luaFileId===stagedFile.id))await db().delete?.(`file/${stagedFile.id}`);}catch{}
      if(error.status===429||Number(error.status)>=500||(['license_redeem','device_check','download_ticket'].includes(action)&&Number(error.status)<500))try{const status=Number(error.status)||503;await mutate(state=>audit(state,null,`${action}_failure`,clean(input.productId||input.id||'request',120),now(),'failure',{origin:input.origin==='exe'?'exe':'site',ip,deviceId:typeof input.deviceId==='string'?input.deviceId:undefined,deviceKey:env.AUTH_SECRET,productId:clean(input.productId,120)||null,licenseId:clean(input.licenseId||input.id,120)||null,correlationId:request.headers.get('x-request-id'),details:`http_${status}`}));}catch{}
      // License creation depends on the signing secret. Log only safe metadata
      // so production failures can be diagnosed without exposing credentials,
      // keys, request bodies, or database connection details.
      if (LICENSE_ACTIONS.has(action) && Number(error?.status) >= 500) {
        // Classify key-generation configuration failures without logging
        // request content, generated keys, secrets, or database details.
        const message = String(error?.message || '');
        const reason = message === 'Configure AUTH_SECRET no servidor.' ? 'auth_secret_missing_or_short'
          : message === 'Armazenamento sem ETag: escrita segura indisponível.' ? 'storage_etag_missing'
          : error?.code ? `backend_code_${String(error.code).slice(0, 24)}` : 'unexpected_server_error';
        console.error('[smoke-auth] license action failed', action,
          Number(error.status), reason, error?.name || 'unknown');
      }
      return json({ success: false, message: error.status ? error.message : 'Serviço indisponível. Tente novamente.' }, error.status || 503);
    }
  };
  handler.flushAuditQueue=flushAuditQueue;
  handler.reconcileStore=reconcileStore;
  handler.getMultiloaderBytes=async()=>{const s=(await read()).state;const meta=s.multiloaderMeta;if(!meta?.fileId)return null;const bytes=await db().get(`multiloader/${meta.fileId}`,{type:'arrayBuffer'});return bytes?Buffer.from(bytes):null;};
  return handler;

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
if (action==='license_redeem'&&String(input.licenseKey||'').trim().toUpperCase().startsWith('SMK-MENU-')) {
      const raw=String(input.licenseKey||'').trim().toUpperCase().replace(/\s+/g,'');
      if(!/^SMK-MENU-[A-F0-9]{48}$/.test(raw))fail(400,'Formato de key de menu inválido. Confira a key e tente novamente.');
      const fingerprint=session.origin==='exe'&&input.deviceId?sha(clean(input.deviceId,128)):null;
      const keys=s.luaMenuKeys||(s.luaMenuKeys=[]), key=keys.find(item=>item.hash===menuKeyHash(raw));
      if(!key)fail(404,'Key de menu não encontrada. Confira se digitou ou colou corretamente.');
      if(key.status==='revoked')fail(410,'Esta key de menu foi revogada.');
      if(key.redeemedBy){
        if(key.redeemedBy!==u.id)fail(409,'Esta key já foi resgatada por outra conta.');
        const grant=(s.luaMenuEntitlements||[]).find(item=>item.id===key.entitlementId);
        if(grant&&grant.status==='active'&&(!grant.expiresAt||grant.expiresAt>time)&&(!fingerprint||!grant.deviceFingerprint||grant.deviceFingerprint===fingerprint))return {success:true,message:'Esta key de menu já está ativa na sua conta.',menuId:key.menuId,idempotent:true};
        fail(409,'Esta key já está vinculada a outro dispositivo ou o acesso não está mais ativo.');
      }
      if(key.status!=='active')fail(410,'Esta key de menu não está mais disponível.');
      if(key.redeemByAt&&key.redeemByAt<=time)fail(410,'O prazo para resgatar esta key terminou.');
      const menu=(s.luaMenus||[]).find(item=>item.id===key.menuId);
      if(!menu||menu.accessType!=='premium')fail(410,'O menu desta key não está mais disponível como Premium.');
      const entitlement={id:randomUUID(),keyId:key.id,userId:u.id,menuId:key.menuId,deviceFingerprint:fingerprint,grantedAt:time,expiresAt:key.durationDays?time+key.durationDays*DAY:null,status:'active'};
      (s.luaMenuEntitlements||(s.luaMenuEntitlements=[])).push(entitlement);key.status='redeemed';key.redeemedBy=u.id;key.redeemedAt=time;key.entitlementId=entitlement.id;
      s.luaMenuRevision=(s.luaMenuRevision||0)+1;target=menu.id;out.menuId=menu.id;out.menuName=menu.name;out.expiresAt=entitlement.expiresAt;out.message=`${menu.name} foi liberado na sua biblioteca de menus.`;
    } else if (LICENSE_ACTIONS.has(action)) {
      const result = applyLicenseAction({ action, state:s, input, user:u, time, ip, admin, secret, rate, expiry, access, validLicense, fail, clean, day:DAY });
      out = result.out; target = result.target;
      if (action === 'license_redeem') {
        const license=s.licenses.find(item=>item.userId===u.id&&item.redeemedAt===time);
        if(license)addNotification(s,u.id,'license','Licença ativada','Sua licença foi vinculada à conta Smoke.', 'licenses',`license:${license.id}:redeemed`,time);
      }
    } else if (action === 'lua_menu_key_redeem') {
      const raw=String(input.key||'').trim().toUpperCase().replace(/\s+/g,'');
      if(!/^SMK-MENU-[A-F0-9]{48}$/.test(raw))fail(400,'Formato de key inválido. Confira a key e tente novamente.');
      const redeemFingerprint=input.origin==='exe'&&input.deviceId?sha(clean(input.deviceId,128)):null;
      if(redeemFingerprint&&session.deviceFingerprint&&session.deviceFingerprint!==redeemFingerprint)fail(403,'Este executor está vinculado a outro dispositivo.');
      const hash=menuKeyHash(raw), keys=s.luaMenuKeys||(s.luaMenuKeys=[]), key=keys.find(item=>item.hash===hash);
      if(!key)fail(404,'Key não encontrada. Confira se digitou ou colou corretamente.');
      if(key.status==='revoked')fail(410,'Esta key foi revogada.');
      if(key.redeemedBy){if(key.redeemedBy!==u.id)fail(409,'Esta key já foi resgatada por outra conta.');const grant=(s.luaMenuEntitlements||[]).find(item=>item.id===key.entitlementId);if(grant?.deviceFingerprint!==redeemFingerprint)fail(409,'Esta key já foi vinculada a outro dispositivo.');if(grant&&grant.status==='active'&&(!grant.expiresAt||grant.expiresAt>time))return {success:true,message:'Esta key já está ativa neste dispositivo.',menuId:key.menuId,idempotent:true};fail(410,'O acesso desta key não está mais ativo. Consulte o suporte.');}
      if(key.status!=='active')fail(410,'Esta key não está mais disponível.');
      if(key.redeemByAt&&key.redeemByAt<=time)fail(410,'O prazo para resgatar esta key terminou.');
      const menu=(s.luaMenus||[]).find(item=>item.id===key.menuId);if(!menu)fail(410,'O menu desta key não está mais disponível.');if(menu.accessType!=='premium')fail(410,'Keys são aceitas somente para menus Premium. Os menus Free são liberados para todos.');
      const entitlement={id:randomUUID(),keyId:key.id,userId:u.id,menuId:key.menuId,deviceFingerprint:redeemFingerprint,grantedAt:time,expiresAt:key.durationDays?time+key.durationDays*DAY:null,status:'active'};
      (s.luaMenuEntitlements||(s.luaMenuEntitlements=[])).push(entitlement);key.status='redeemed';key.redeemedBy=u.id;key.redeemedAt=time;key.entitlementId=entitlement.id;
      s.luaMenuRevision=(s.luaMenuRevision||0)+1;target=menu.id;out.menuId=menu.id;out.menuName=menu.name;out.expiresAt=entitlement.expiresAt;out.message=`${menu.name} foi liberado na sua biblioteca.`;
    } else switch (action) {
      case 'catalog_bootstrap': { admin(); out.created=initializeCatalog(s,time); break; }
      case 'game_save': {
        admin();
        const games=s.games||(s.games=[]),old=input.id?games.find(game=>game.id===input.id):null;
        if(input.id&&!old)fail(404,'Jogo não encontrado.');
        const parseGameUrl=(value,label,{optional=false}={})=>{
          const raw=clean(value,1000);if(!raw&&optional)return '';
          let parsed;try{parsed=new URL(raw);}catch{fail(400,`${label} inválida.`);}
          if(!['https:','http:'].includes(parsed.protocol)||parsed.username||parsed.password)fail(400,`${label} precisa usar HTTP ou HTTPS e não pode conter credenciais.`);
          if(parsed.protocol==='http:')parsed.protocol='https:';
          return parsed.href;
        };
        const name=clean(input.name,80),url=parseGameUrl(input.url,'URL do jogo'),cover=parseGameUrl(input.cover,'URL da capa',{optional:true});
        if(!name)fail(400,'Informe o nome do jogo.');
        const game={id:old?.id||randomUUID(),name,category:clean(input.category,60)||'Jogos',url,cover,description:clean(input.description,500),published:input.published===true,updatedAt:time};
        if(old)Object.assign(old,game);else games.push(game);
        target=game.id;out.id=game.id;out.message='Jogo salvo.';break;
      }
      case 'game_delete': {
        admin();const games=s.games||[],index=games.findIndex(game=>game.id===input.id);
        if(index<0)fail(404,'Jogo não encontrado.');
        const [removed]=games.splice(index,1);target=removed.id;out.message='Jogo removido.';break;
      }
      case 'store_config_save': { admin();const title=clean(input.title,100),description=clean(input.description,500);if(!title)fail(400,'Informe o nome da loja.');s.storeConfig={...(s.storeConfig||{}),title,description};out.message='Configurações da loja salvas.';break; }
      case 'store_banner_save': { admin();if(!stagedFile?.type)fail(400,'Selecione uma imagem válida.');s.storeConfig||={title:'Loja Smoke',description:'Produtos digitais para o seu próximo nível.'};out.oldBannerId=s.storeConfig.banner?.id||null;s.storeConfig.banner={id:stagedFile.id,name:stagedFile.name,type:stagedFile.type,size:stagedFile.size,updatedAt:time};out.message='Banner da loja atualizado.';break; }
      case 'store_banner_remove': { admin();out.oldBannerId=s.storeConfig?.banner?.id||null;if(s.storeConfig)delete s.storeConfig.banner;out.message='Banner removido.';break; }
      case 'store_product_save': { admin();const p=product(),price=Number(input.priceCents);if(!Number.isSafeInteger(price)||price<1||price>99999999)fail(400,'Informe o preço em centavos (de R$ 0,01 a R$ 999.999,99).');p.priceCents=price;p.storeDescription=clean(input.storeDescription,2000);p.storePublished=input.published===true;out.message='Produto da loja atualizado.';target=p.id;break; }
      case 'store_coupon_save': { admin();const config=couponConfiguration(input,time);s.storeCoupons||=[];const byId=s.storeCoupons.find(item=>item.id===input.id),byCode=s.storeCoupons.find(item=>item.code===config.code);if(byCode&&byCode!==byId)fail(409,'Já existe um cupom com este código.');if(byId){Object.assign(byId,config);target=byId.id;}else{const coupon={id:randomUUID(),...config,usedCount:0,reservedCount:0,createdAt:time};s.storeCoupons.push(coupon);target=coupon.id;}out.message='Cupom salvo.';break; }
      case 'store_coupon_delete': { admin();const coupon=(s.storeCoupons||[]).find(item=>item.id===input.id);if(!coupon)fail(404,'Cupom não encontrado.');if(coupon.reservedCount)fail(409,'Este cupom tem pedidos aguardando pagamento e não pode ser removido ainda.');s.storeCoupons=s.storeCoupons.filter(item=>item!==coupon);out.message='Cupom removido.';break; }
      case 'store_order_status': { admin();const order=(s.storeOrders||[]).find(item=>item.id===input.id);if(!order)fail(404,'Pedido não encontrado.');out.order={id:order.id,status:order.status,txid:order.txid,copyPaste:order.copyPaste,qrCodeImage:order.qrCodeImage};break; }
      case 'store_delivery_resend': { admin();const order=(s.storeOrders||[]).find(item=>item.id===input.id);if(!order||!order.licenseId)fail(404,'Pedido pago com licença não encontrado.');const reason=clean(input.reason,200);if(!reason)fail(400,'Informe o motivo do reenvio.');input.auditDetails=reason;out.resendOrderId=order.id;target=order.id;out.message='Reenvio solicitado.';break; }
      case 'logout': s.sessions = s.sessions.filter(x => x.id !== session.id); break;
      case 'session_revoke': s.sessions = s.sessions.filter(x => !(x.userId === u.id && (input.all || x.id === input.id))); break;
      case 'favorite_toggle': {
        const itemProduct=s.products.find(item=>item.id===input.productId&&!item.archived&&item.published);
        if(!itemProduct)fail(404,'Produto publicado não encontrado.');
        s.favorites||=[];let row=s.favorites.find(item=>item.userId===u.id);
        if(!row){row={userId:u.id,productIds:[],updatedAt:time};s.favorites.push(row);}
        const index=row.productIds.indexOf(itemProduct.id);
        if(index>=0){row.productIds.splice(index,1);out.favorite=false;}else{row.productIds.push(itemProduct.id);out.favorite=true;}
        row.updatedAt=time;out.productId=itemProduct.id;target=itemProduct.id;break;
      }
      case 'notification_read': {
        const item=(s.notifications||[]).find(note=>note.id===input.id&&note.userId===u.id);
        if(!item)fail(404,'Notificação não encontrada.');
        item.readAt ||= time;target=item.id;break;
      }
      case 'notification_read_all': {
        for(const item of s.notifications||[])if(item.userId===u.id&&!item.readAt)item.readAt=time;
        out.message='Notificações marcadas como lidas.';target=u.id;break;
      }
      case 'preferences_save': {
        const preferences=input.preferences||{};
        if(typeof preferences.notifications!=='boolean'||typeof preferences.reduceMotion!=='boolean')fail(400,'Preferências inválidas.');
        u.preferences={notifications:preferences.notifications,reduceMotion:preferences.reduceMotion};
        out.preferences=u.preferences;target=u.id;break;
      }
      case 'product_save': {
        admin();
        const old=input.productId?product():null, previous=old?{name:old.name,version:old.version,status:old.status,description:old.description,published:old.published}:null;
        const p={...old,id:old?.id||randomUUID(),name:clean(input.name,100),description:clean(input.description,5000),category:clean(input.category,80),version:clean(input.version,40),requirements:clean(input.requirements,2000),documentation:clean(input.documentation,10000),changelog:clean(input.changelog,5000),status:input.status||'active',published:input.published===true,archived:old?.archived||false,files:old?.files||[],updatedAt:time};
        if(input.bannerFileId!==undefined){const banner=p.files.find(f=>f.id===input.bannerFileId);if(input.bannerFileId&&(!banner||! /\.(png|jpe?g)$/i.test(banner.name)))fail(400,'Selecione uma imagem PNG ou JPG deste produto para o banner.');p.bannerFileId=input.bannerFileId||null;}
        if(!p.name||!['active','maintenance','unavailable','discontinued'].includes(p.status))fail(400,'Nome ou status inválido.');
        if(old)Object.assign(old,p);else s.products.push(p);
        const changed=!previous||previous.name!==p.name||previous.version!==p.version||previous.status!==p.status||previous.description!==p.description||previous.published!==p.published;
        if(p.published&&changed){
          for(const recipient of s.users){if(recipient.role==='owner'||recipient.role==='admin'||recipient.role==='support')continue;
            const entitled=s.licenses.some(license=>license.userId===recipient.id&&license.productIds.includes(p.id)&&validLicense(license,time));
            if(!previous||entitled)addNotification(s,recipient.id,'product',previous?'Produto atualizado':'Novo produto Smoke',`${p.name}${p.version?` · versão ${p.version}`:''}${p.status==='maintenance'?' · em manutenção':p.status==='active'?' · disponível':''}.`,'catalog',`product:${p.id}:${time}`,time);
          }
        }
        target=p.id;out.productId=p.id;break;
      }
      case 'product_archive': admin(); product().archived = true; break;
      case 'file_upload': admin(); product().files.push(stagedFile); out.fileId = stagedFile.id; break;
      case 'hosted_file_upload': { admin();if(!stagedFile?.type)fail(400,'Arquivo inválido.');s.hostedFiles||=[];if(s.hostedFiles.some(file=>norm(file.name)===norm(stagedFile.name)))fail(409,'Já existe um arquivo com esse nome. Renomeie o arquivo e tente novamente.');s.hostedFiles.push(stagedFile);out.fileId=stagedFile.id;out.url=stagedFile.visibility==='public'?`/api/auth?hosted_file=${encodeURIComponent(stagedFile.id)}`:null;break; }
      case 'hosted_file_replace': { admin();const file=(s.hostedFiles||[]).find(f=>f.id===input.id);if(!file||!stagedFile)fail(404,'Arquivo indisponível.');if(file.type!==stagedFile.type)fail(400,'A substituição deve manter o formato.');const blobId=stagedFile.id;out.oldBlobId=file.blobId||file.id;Object.assign(file,stagedFile,{id:file.id,blobId,visibility:file.visibility,category:file.category,updatedAt:time});out.fileId=file.id;break; }
      case 'hosted_file_rename': { admin();const file=(s.hostedFiles||[]).find(item=>item.id===input.id);if(!file)fail(404,'Arquivo não encontrado.');const name=clean(input.name,120);if(!/^[\p{L}\p{N}_. ()-]+\.(png|jpe?g|webp|gif|pdf|txt|csv|zip|mp4|webm)$/iu.test(name)||name.split('.').pop().toLowerCase()!==file.name.split('.').pop().toLowerCase())fail(400,'Mantenha o formato e use um nome de arquivo válido.');if(s.hostedFiles.some(item=>item.id!==file.id&&norm(item.name)===norm(name)))fail(409,'Já existe um arquivo com esse nome.');file.name=name;out.message='Arquivo renomeado.';break; }
      case 'hosted_file_ticket': { admin();const file=(s.hostedFiles||[]).find(item=>item.id===input.id);if(!file)fail(404,'Arquivo não encontrado.');const payload=Buffer.from(JSON.stringify({id:file.id,until:time+5*60*1000})).toString('base64url'),mac=createHmac('sha256',secret()).update(payload).digest('hex');out.url=file.visibility==='public'?`/api/auth?hosted_file=${encodeURIComponent(file.id)}`:`/api/auth?hosted_download=${payload}.${mac}`;out.name=file.name;out.type=file.type;break; }
      case 'hosted_file_remove': { admin();const index=(s.hostedFiles||[]).findIndex(item=>item.id===input.id);if(index<0)fail(404,'Arquivo não encontrado.');const references=hostedFileReferences(s,input.id);if(references.length)fail(409,`Não é possível remover este arquivo: ele está em uso por ${references.join(', ')}.`);out.removedId=s.hostedFiles[index].blobId||s.hostedFiles[index].id;s.hostedFiles.splice(index,1);out.message='Arquivo removido da biblioteca.';break; }
      case 'showcase_image_save': { admin();const slot=String(input.slot||'');if(!['library','updates','support'].includes(slot)||!stagedFile?.type)fail(400,'Imagem de prévia inválida.');s.showcaseImages||={};s.showcaseImages[slot]={id:stagedFile.id,name:stagedFile.name,type:stagedFile.type,size:stagedFile.size,updatedAt:time};target=`landing_${slot}`;out.imageUrl=`/api/auth?showcase_image=${slot}&v=${stagedFile.id}`;break; }
      case 'exe_preview_start': {admin();if(!s.exeDraft)fail(400,'Salve um rascunho primeiro.');u.exePreviewUntil=time+300000;out.message='Prévia habilitada por cinco minutos somente para sua conta administrativa.';target='exe_preview';break;}
      case 'exe_preview_stop': {admin();delete u.exePreviewUntil;target='exe_preview';break;}
      case 'exe_config_save': { admin();const config=validateExeConfig(input.config,s);if(input.operation==='draft'){s.exeDraft=config;out.message='Rascunho salvo.';}else if(input.operation==='publish'){s.exeHistory||=[];s.exeHistory.unshift({id:randomUUID(),savedAt:s.exePublishedAt||time,adminId:s.exePublisherId||u.id,config:s.exeConfig||publicExeConfig(s).config});s.exeHistory=s.exeHistory.slice(0,20);s.exeConfig=config;s.exePublishedAt=time;s.exePublisherId=u.id;delete s.exeDraft;for(const account of s.users)delete account.exePreviewUntil;out.message='Configuração do EXE publicada.';}else fail(400,'Operação inválida.');target='exe_config';break; }
      case 'exe_config_restore': { admin();const entry=(s.exeHistory||[]).find(x=>x.id===input.id);if(!entry)fail(404,'Versão indisponível.');const restored=validateExeConfig(entry.config,s);s.exeHistory.unshift({id:randomUUID(),savedAt:s.exePublishedAt||time,adminId:s.exePublisherId||u.id,config:s.exeConfig||publicExeConfig(s).config});s.exeHistory=s.exeHistory.slice(0,20);s.exeConfig=restored;s.exePublishedAt=time;s.exePublisherId=u.id;delete s.exeDraft;target='exe_config';break; }
      case 'avatar_update': { const previousFrame=u.avatar?.frame||'none';if(input.frame!==undefined&&!['none','white','green','violet'].includes(input.frame))fail(400,'Moldura inválida.');out.oldAvatarId=u.avatar?.fileId||null;const preset=String(input.preset||'');if(preset==='none'){u.avatar=null;u.avatarUpdatedAt=time;}else if(preset){if(!['leaf','fox','cat','wolf','star','moon','fire','wave'].includes(preset))fail(400,'Avatar indisponível.');u.avatar={kind:'preset',preset,updatedAt:time,type:'image/png'};}else if(input.keepAvatar===true&&u.avatar){u.avatar.updatedAt=time;}else{if(!stagedFile?.type)fail(400,'Selecione uma imagem válida.');u.avatar={kind:'upload',fileId:stagedFile.id,type:stagedFile.type,size:stagedFile.size,updatedAt:time};}if(u.avatar)u.avatar.frame=input.frame||previousFrame;out.message='Avatar atualizado.';break; }
      case 'showcase_image_remove': { admin();const slot=String(input.slot||'');if(!['library','updates','support'].includes(slot))fail(400,'Prévia inválida.');if(s.showcaseImages)delete s.showcaseImages[slot];target=`landing_${slot}`;break; }
      case 'download_guide_save': { admin(); s.downloadGuide=parseDownloadGuide(input.guide||{}); target='download_guide'; out.message='Tutorial e links de dependências atualizados.'; break; }
      case 'designer_config_save': { admin(); const defaults=defaultDesignerConfig(), incoming=input.config||{}, config={}; for(const key of ['brandName','homeKicker','homeHeadline','homeDescription','mediaHint','editorNotes']) config[key]=clean(incoming[key] ?? defaults[key], key==='mediaHint'||key==='editorNotes'?500:key==='homeDescription'?500:180); for(const key of ['dashboardOwnerTitle','dashboardOwnerDescription','dashboardOwnerCta','dashboardClientTitle','dashboardClientDescription','dashboardClientCta']) config[key]=clean(incoming[key] ?? defaults[key], key.endsWith('Description')?240:100); for(const key of ['dashboardOwnerTarget','dashboardClientTarget']) config[key]=['products','news','downloads','redeem','profile','support'].includes(incoming[key])?incoming[key]:defaults[key]; for(const key of ['accentColor','pageColor','surfaceColor']) { const value=String(incoming[key] ?? defaults[key]); if(!/^#[0-9a-f]{6}$/i.test(value))fail(400,`Cor inválida em ${key}. Use o formato #RRGGBB.`); config[key]=value.toLowerCase(); } config.logoFileId=incoming.logoFileId===undefined?(s.designerConfig?.logoFileId||null):(incoming.logoFileId||null);if(config.logoFileId&&!s.hostedFiles?.some(file=>file.id===config.logoFileId&&file.visibility==='public'&&file.type?.startsWith('image/')))fail(400,'Selecione uma imagem pública da biblioteca para o logo.'); config.fontFamily=['Inter','Segoe UI','Arial','system-ui'].includes(incoming.fontFamily)?incoming.fontFamily:defaults.fontFamily; config.cornerRadius=['8','12','16','20'].includes(String(incoming.cornerRadius))?String(incoming.cornerRadius):defaults.cornerRadius; config.density=['comfortable','compact'].includes(incoming.density)?incoming.density:defaults.density; for(const key of ['homeHeroVisible','homeShowcaseVisible','homePlatformVisible','homeCommunityVisible','homeCtaVisible']) config[key]=Object.hasOwn(incoming,key)?incoming[key]===true||incoming[key]==='true'||incoming[key]==='on':defaults[key]; const operation=input.operation||'publish';if(operation==='draft'){s.designerDraftConfig=config;out.message='Rascunho salvo. As alterações ainda não aparecem publicamente.';}else if(operation==='publish'){s.designerHistory||=[];if(s.designerConfig)s.designerHistory.unshift({id:randomUUID(),savedAt:time,config:s.designerConfig});s.designerHistory=s.designerHistory.slice(0,20);s.designerConfig=config;delete s.designerDraftConfig;out.message='Personalização publicada.';}else fail(400,'Operação de personalização inválida.');target='designer_config';break; }
      case 'designer_draft_discard': { admin();delete s.designerDraftConfig;out.message='Rascunho descartado; a versão publicada foi mantida.';target='designer_draft';break; }
      case 'designer_history_restore': { admin();const snapshot=(s.designerHistory||[]).find(item=>item.id===input.id);if(!snapshot)fail(404,'Versão anterior não encontrada.');s.designerHistory.unshift({id:randomUUID(),savedAt:time,config:s.designerConfig});s.designerHistory=s.designerHistory.slice(0,20);s.designerConfig=snapshot.config;delete s.designerDraftConfig;out.message='Versão restaurada e publicada.';target='designer_config';break; }
      case 'file_remove': { admin(); const p = product(); p.files = p.files.filter(f => f.id !== input.id); if(p.bannerFileId===input.id)p.bannerFileId=null; break; }
      case 'device_check': { const device = clean(input.deviceId, 128); if (manager(u)) { product(); break; } if (!device || !access(s, u, input.productId, time)) fail(403, 'Produto indisponível ou licença inválida.'); const l = s.licenses.find(l => l.userId === u.id && l.productIds.includes(input.productId) && validLicense(l, time)); if (!l.devices.includes(sha(device))) { if (l.devices.length >= l.deviceLimit) fail(403, 'Limite de dispositivos atingido.'); l.devices.push(sha(device)); } break; }
      case 'user_update': { admin(); const other = s.users.find(x => x.id === input.id); if (!other) fail(404, 'Usuário não encontrado.'); if (other.role === 'owner' || other.id === u.id || (other.role === 'admin' && u.role !== 'owner')) fail(403, 'Não é possível alterar esta conta.'); if (input.role) { owner(); if (!['client','admin','support','reseller'].includes(input.role)) fail(400, 'Cargo inválido.'); other.role = input.role; if(input.role!=='reseller'){other.keyProductIds=[];other.luaMenuIds=[];} } if (input.operation === 'key_products') { owner(); const ids=[...new Set((Array.isArray(input.keyProductIds)?input.keyProductIds:[]).map(id=>clean(id,120)).filter(Boolean))];if(ids.some(id=>!s.products.some(p=>p.id===id&&!p.archived)))fail(400,'Selecione produtos válidos.');const menuIds=[...new Set((Array.isArray(input.luaMenuIds)?input.luaMenuIds:[]).map(id=>clean(id,120)).filter(Boolean))];if(menuIds.some(id=>!(s.luaMenus||[]).some(menu=>menu.id===id)))fail(400,'Selecione menus Lua válidos.');other.keyProductIds=ids;other.luaMenuIds=menuIds;if(other.role!=='reseller')other.role='reseller'; } if (input.operation === 'blacklist') { if (!clean(input.reason)) fail(400, 'Informe o motivo.'); other.blacklisted = true; } if (input.operation === 'restore') { other.blacklisted = false; other.suspendedUntil = null; } if (input.operation === 'suspend') { const days = Number(input.days); if (!Number.isInteger(days) || days < 1 || days > 3650 || !clean(input.reason)) fail(400, 'Informe dias e motivo.'); other.suspendedUntil = time + days * DAY; } other.reason = clean(input.reason, 500); other.changedBy = u.id; other.changedAt = time; other.sessionVersion = (other.sessionVersion || 0) + 1; break; }
      case 'post_save': { admin(); const old=input.id&&s.posts.find(item=>item.id===input.id);const previous=old?{title:old.title,body:old.body,productId:old.productId,published:old.published}:null;if(input.productId)product();const publishAt=input.publishAt?Date.parse(input.publishAt):null;if(publishAt!==null&&!Number.isFinite(publishAt))fail(400,'Agendamento inválido.');const p={id:old?.id||randomUUID(),title:clean(input.title,150),body:clean(input.body,10000),productId:input.productId||null,published:input.published===true,pinned:input.pinned===true,publishAt,updatedAt:time};if(!p.title||!p.body)fail(400,'Informe título e conteúdo.');if(old)Object.assign(old,p);else s.posts.push(p);const changed=!previous||previous.title!==p.title||previous.body!==p.body||previous.productId!==p.productId||previous.published!==p.published;if(p.published&&changed&&(!p.publishAt||p.publishAt<=time)){for(const recipient of s.users){if(recipient.role==='owner'||recipient.role==='admin'||recipient.role==='support')continue;if(!p.productId||access(s,recipient,p.productId,time))addNotification(s,recipient.id,'updates','Nova publicação Smoke',p.title,'updates',`post:${p.id}:${time}`,time);}}break; }
      case 'ticket_create': { rate(s, ip, action, time, 10, DAY); const subject = clean(input.subject, 150), body = clean(input.body, 5000); if (!subject || !body) fail(400, 'Informe assunto e mensagem.'); s.tickets.push({ id: randomUUID(), userId: u.id, username: u.username, subject, body, createdAt: time, status: 'open' }); break; }
      case 'ticket_reply': { if (!manager(u) && u.role !== 'support') fail(403, 'Acesso restrito.'); const t = s.tickets.find(t => t.id === input.id); if (!t) fail(404, 'Chamado não encontrado.'); t.reply = clean(input.reply, 5000); t.status = 'answered'; t.answeredAt = time; break; }
      case 'totp_setup': { if (u.totpSecret) fail(409, 'Desative o segundo fator atual antes de configurar outro.'); const seed = base32(randomBytes(20)); u.pendingTotp = seed; out.secret = seed; out.uri = `otpauth://totp/Smoke:${encodeURIComponent(u.username)}?secret=${seed}&issuer=Smoke`; break; }
      case 'totp_enable': if (!u.pendingTotp || !checkTotp(u.pendingTotp, input.code, time)) fail(400, 'Código inválido.'); u.totpSecret = u.pendingTotp; delete u.pendingTotp; break;
      case 'totp_disable': if (!u.totpSecret || !checkTotp(u.totpSecret, input.code, time)) fail(400, 'Código inválido.'); delete u.totpSecret; break;
      case 'verify_email_send': { if ((!env.RESEND_API_KEY || !env.MAIL_FROM) && !sendMail) fail(503, 'Configure o envio de e-mail.'); if (!u.email) fail(400, 'Configure OWNER_EMAIL.'); rate(s, ip, action, time, 5, DAY); const token = randomBytes(32).toString('base64url'); s.mailTokens = s.mailTokens.filter(t => t.until > time && !(t.userId === u.id && t.kind === 'verify')); s.mailTokens.push({ hash: sha(token), kind: 'verify', userId: u.id, until: time + DAY }); out.mail = { to: u.email, token }; break; }
      case 'verify_email': { const t = s.mailTokens.find(t => t.hash === sha(String(input.token)) && t.userId === u.id && t.kind === 'verify' && t.until > time); if (!t) fail(400, 'Link inválido.'); u.emailVerified = true; s.mailTokens = s.mailTokens.filter(x => x !== t); break; }
      case 'release_save': { admin();if(!env.UPDATE_PRIVATE_KEY||!env.UPDATE_PUBLIC_KEY)fail(503,'Configure as chaves de assinatura Ed25519.');const p=product(),f=p.files.find(file=>file.id===input.fileId);if(!f||!f.name.endsWith('.zip'))fail(400,'Selecione um pacote ZIP já enviado.');if(!/^\d+\.\d+\.\d+$/.test(input.version||'')||!/^\d+\.\d+\.\d+$/.test(input.minimumVersion||'0.0.0')||!['stable','beta'].includes(input.channel||'stable'))fail(400,'Versão ou canal inválido.');const manifest={version:input.version,minimumVersion:input.minimumVersion||'0.0.0',channel:input.channel||'stable',productId:p.id,fileId:f.id,sha256:f.sha256,size:f.size,publishedAt:time},payload=JSON.stringify(manifest),signature=sign(null,Buffer.from(payload),env.UPDATE_PRIVATE_KEY.replaceAll('\\n','\n')).toString('base64');const release={id:randomUUID(),manifest,payload,signature,published:input.published===true};s.releases.push(release);if(release.published){for(const recipient of s.users){if(recipient.role==='owner'||recipient.role==='admin'||recipient.role==='support')continue;const entitled=s.licenses.some(license=>license.userId===recipient.id&&license.productIds.includes(p.id)&&validLicense(license,time));if(entitled)addNotification(s,recipient.id,'updates',`Nova versão ${manifest.version}`,`${p.name} recebeu uma atualização ${manifest.channel==='beta'?'beta':'estável'}.`,'updates',`release:${release.id}`,time);}}break; }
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
      case 'lua_menu_save': {
        const menus = s.luaMenus || (s.luaMenus = []);
        const old = input.id ? menus.find(m => m.id === input.id) : null;
        if (input.id && !old) fail(404, 'Menu não encontrado.');
        if (!manager(u) && (!old || !canManageLuaMenu(u, old.id, menus))) fail(403, 'Você não tem permissão para editar este menu Lua.');
        const name = clean(input.name, 100), description = clean(input.description, 5000), category = clean(input.category, 80), game = clean(input.game, 80), version = clean(input.version, 40);
        if (!name) fail(400, 'Informe o nome do menu.');
        if (!['free', 'premium'].includes(input.accessType)) fail(400, 'Tipo de acesso inválido (free ou premium).');
        if (input.accessType === 'premium' && input.productId) { const p = s.products.find(p => p.id === input.productId && !p.archived); if (!p) fail(400, 'Produto vinculado não encontrado.'); }
        const menu = {
          id: old?.id || randomUUID(), name, description, category: category || 'Geral', game: game || 'FiveM', version: version || '1.0',
          accessType: !manager(u) && old ? old.accessType : input.accessType, requiresKey: (!manager(u) && old ? old.accessType : input.accessType) === 'premium', productId: !manager(u) && old ? (old.productId || null) : input.accessType === 'premium' ? (input.productId || null) : null,
          status: input.status || old?.status || 'active', published: old?.published || false,
          luaFileId: old?.luaFileId || null, luaCode: old?.luaCode || null, luaSha256: old?.luaSha256 || null, luaSize: old?.luaSize || 0,
          imageFileId: input.imageFileId !== undefined ? (input.imageFileId || null) : (old?.imageFileId || null),
          requirements: clean(input.requirements, 2000), changelog: clean(input.changelog, 5000),
          downloads: old?.downloads || 0, createdAt: old?.createdAt || time, updatedAt: time, createdBy: old?.createdBy || u.id,
          versionHistory: old?.versionHistory || []
        };
        if (!['active', 'maintenance', 'discontinued'].includes(menu.status)) fail(400, 'Status inválido.');
        if (old) Object.assign(old, menu); else menus.push(menu);
        s.luaMenuRevision = (s.luaMenuRevision || 0) + 1;
        target = menu.id; out.menuId = menu.id; out.message = old ? 'Menu atualizado.' : 'Menu criado.'; break;
      }
      case 'lua_menu_delete': {
        admin();
        const menus = s.luaMenus || [];
        const index = menus.findIndex(m => m.id === input.id);
        if (index < 0) fail(404, 'Menu não encontrado.');
        const [removed] = menus.splice(index, 1);
        for(const key of (s.luaMenuKeys||[]))if(key.menuId===removed.id&&key.status==='active')key.status='revoked';
        for(const grant of (s.luaMenuEntitlements||[]))if(grant.menuId===removed.id&&grant.status==='active')grant.status='revoked';
        s.luaMenuRevision = (s.luaMenuRevision || 0) + 1;
        out.removedFileId = removed.luaFileId || null;
        target = removed.id; out.message = 'Menu removido.'; break;
      }
      case 'lua_menu_publish': {
        const menu = (s.luaMenus || []).find(m => m.id === input.id);
        if (!menu) fail(404, 'Menu não encontrado.');
        if (!canManageLuaMenu(u, menu.id, s.luaMenus || [])) fail(403, 'Você não tem permissão para publicar este menu Lua.');
        menu.published = input.published === true;
        menu.updatedAt = time;
        s.luaMenuRevision = (s.luaMenuRevision || 0) + 1;
        target = menu.id; out.published = menu.published; out.message = menu.published ? 'Menu publicado.' : 'Menu despublicado.'; break;
      }
      case 'lua_menu_key_create': {
        const menu=(s.luaMenus||[]).find(item=>item.id===(input.menuId||input.id));if(!menu)fail(404,'Menu não encontrado.');
        if(!canManageLuaMenu(u,menu.id,s.luaMenus||[]))fail(403,'Você não tem permissão para gerar keys deste menu Lua.');
        if(menu.accessType!=='premium')fail(400,'Keys só podem ser geradas para menus Premium. Os menus Free ficam disponíveis para todos.');
        if(menu.status!=='active')fail(400,'Gere keys somente para menus Premium ativos.');
        const count=Number(input.count??1),durationDays=Number(input.durationDays??0),redeemByDays=Number(input.redeemByDays??0);
        if(!Number.isInteger(count)||count<1||count>100)fail(400,'Gere entre 1 e 100 keys por vez.');
        if(!Number.isInteger(durationDays)||durationDays<0||durationDays>36500)fail(400,'Validade inválida. Use 0 para acesso permanente.');
        if(!Number.isInteger(redeemByDays)||redeemByDays<0||redeemByDays>3650)fail(400,'Prazo de resgate inválido. Use 0 para não definir prazo.');
        const keys=s.luaMenuKeys||(s.luaMenuKeys=[]),generated=[],existingHashes=new Set(keys.map(key=>key.hash));
        for(let i=0;i<count;i++){let value,hash;for(let attempt=0;attempt<10;attempt++){value=`SMK-MENU-${randomBytes(24).toString('hex').toUpperCase()}`;hash=menuKeyHash(value);if(!existingHashes.has(hash))break;value=null;}if(!value)fail(503,'Não foi possível gerar uma key única. Tente novamente.');existingHashes.add(hash);const id=randomUUID();keys.push({id,hash,suffix:value.slice(-8),menuId:menu.id,status:'active',createdAt:time,createdBy:u.id,durationDays,redeemByAt:redeemByDays?time+redeemByDays*DAY:null,redeemedBy:null,redeemedAt:null,entitlementId:null});generated.push(value);}
        target=menu.id;out.menuName=menu.name;out.keys=generated;out.message=`${count} key(s) gerada(s) para ${menu.name}. Copie agora: a chave completa não será mostrada novamente.`;break;
      }
      case 'lua_menu_key_revoke': {
        const key=(s.luaMenuKeys||[]).find(item=>item.id===input.id);if(!key)fail(404,'Key não encontrada.');if(!canManageLuaMenu(u,key.menuId,s.luaMenus||[]))fail(403,'Você não tem permissão para revogar keys deste menu Lua.');
        if(key.status==='revoked'){out.message='Esta key já estava revogada.';target=key.menuId;break;}
        key.status='revoked';key.revokedAt=time;key.revokedBy=u.id;
        const grant=(s.luaMenuEntitlements||[]).find(item=>item.id===key.entitlementId);if(grant&&grant.status==='active'){grant.status='revoked';grant.revokedAt=time;}
        s.luaMenuRevision=(s.luaMenuRevision||0)+1;target=key.menuId;out.message='Key revogada; o acesso correspondente foi encerrado.';break;
      }
      case 'lua_menu_file_upload': {
        if (!stagedFile) fail(400, 'Envie um arquivo Lua válido.');
        const menu = (s.luaMenus || []).find(m => m.id === input.menuId);
        if (!menu) fail(404, 'Menu não encontrado.');
        if (!canManageLuaMenu(u, menu.id, s.luaMenus || [])) fail(403, 'Você não tem permissão para enviar arquivo neste menu Lua.');
        out.oldLuaFileId = menu.luaFileId || null;
        menu.luaFileId = stagedFile.id; menu.luaSha256 = stagedFile.sha256; menu.luaSize = stagedFile.size;
        delete menu.luaCode;
        menu.versionHistory = menu.versionHistory || [];
        if (menu.versionHistory.length >= 20) menu.versionHistory.pop();
        menu.versionHistory.unshift({ version: menu.version, luaSha256: stagedFile.sha256, updatedAt: time, fileId: stagedFile.id });
        menu.updatedAt = time;
        s.luaMenuRevision = (s.luaMenuRevision || 0) + 1;
        target = menu.id; out.fileId = stagedFile.id; out.message = 'Arquivo Lua atualizado.'; break;
      }
      default: fail(400, 'Ação desconhecida.');
    }
    audit(s,u,action,target,time,'success',{sessionId:session?.id,origin:input.origin==='exe'?'exe':'site',deviceId:input.deviceId,deviceKey:env.AUTH_SECRET,licenseId:input.licenseId||(LICENSE_ACTIONS.has(action)?target:null),productId:input.productId||null,ip,correlationId:request.headers.get('x-request-id'),details:input.auditDetails});return out;
  }
}



