import { createHmac, randomBytes, randomUUID, createHash } from 'node:crypto';

export const LICENSE_ACTIONS = new Set(['license_create','license_update','license_bulk','license_redeem']);
const sha = value => createHash('sha256').update(value).digest('hex');
const keyHash = (key, secret) => createHmac('sha256', secret).update(String(key).trim().toUpperCase()).digest('hex');

// License mutations live behind this single, testable service boundary.
// Authentication, permissions, validation, state change and audit still occur
// inside the same compare-and-swap transaction used by the platform store.
export function applyLicenseAction({ action, state, input, user, time, ip, admin, secret, rate, expiry, access, validLicense, fail, clean, day }) {
  const licenses = state.licenses ||= [];
  const out = { success:true, message:'Alteração salva.' };
  let target = input.productId || input.id || user.id;

  if (action === 'license_create') {
    const reseller = user.role === 'reseller';
    if (!reseller) admin();
    const authSecret = secret();
    state.products ||= [];
    const rawIds = Array.isArray(input.productIds) ? input.productIds : typeof input.productIds === 'string' ? input.productIds.split(',') : [input.productId];
    const productIds = [...new Set(rawIds.map(id => clean(id, 120)).filter(Boolean))];
    if (!productIds.length || productIds.some(id => !state.products.some(product => product.id === id && !product.archived))) fail(400, 'Selecione produtos válidos.');
    if (reseller && productIds.some(id => !(user.keyProductIds || []).includes(id))) fail(403, 'Você não tem permissão para gerar keys deste produto.');
    const count = Number(input.count ?? 1), days = Number(input.days || 0), deviceLimit = Number(input.deviceLimit ?? 3);
    if (!Number.isInteger(count) || count < 1 || count > 100 || ![0,1,3,7,30,90].includes(days) || !Number.isInteger(deviceLimit) || deviceLimit < 1 || deviceLimit > 100) fail(400, 'Quantidade, validade ou dispositivos inválidos.');
    const fixed = input.expiresAt ? Date.parse(input.expiresAt) : null;
    if (fixed !== null && (!Number.isFinite(fixed) || fixed <= time)) fail(400, 'Vencimento inválido.');
    const productName = productIds.map(id => state.products.find(product => product.id === id)?.name || '').filter(Boolean).join('-');
    const prefix = productName.normalize('NFKD').replace(/\p{Diacritic}/gu, '').replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'Smoke';
    state.audit ||= [];
    out.keys = [];
    const existingHashes = new Set(licenses.map(license => license.hash));
    for (let i = 0; i < count; i++) {
      let key, hash;
      for (let attempt = 0; attempt < 10; attempt++) {
        const digits = [...randomBytes(24)].map(value => String(value % 10)).join('').slice(0, 17);
        key = `${prefix}-${digits.slice(0,5)}-${digits.slice(5,14)}-${digits.slice(14)}`;
        hash = keyHash(key, authSecret);
        if (!existingHashes.has(hash)) break;
        key = null;
      }
      if (!key) fail(503, 'Não foi possível gerar uma key única. Tente novamente.');
      existingHashes.add(hash);
      licenses.push({ id:randomUUID(), hash, productIds, days, startOnRedeem:input.startOnRedeem !== false, expiresAt:fixed || (input.startOnRedeem === false && days ? time + days * day : null), fixedExpiry:!!fixed, deviceLimit, devices:[], status:'active', createdAt:time, userId:null, createdBy:user.id });
      out.keys.push(key);
    }
    target = `${count} licenses`;
  } else if (action === 'license_update') {
    admin();
    const license = licenses.find(item => item.id === input.id);
    if (!license) fail(404, 'Licença não encontrada.');
    if (input.operation === 'revoke') license.status = 'revoked';
    else if (input.operation === 'restore') {
      if (license.pause && license.suspendedFrom) license.expiresAt = expiry(license, time);
      license.pause = false; license.suspendedFrom = null; license.suspendedUntil = null; license.status = 'active';
    } else if (input.operation === 'extend') {
      const days = Number(input.days);
      if (!Number.isInteger(days) || days < 1 || days > 36500) fail(400, 'Dias inválidos.');
      license.expiresAt = Math.max(time, expiry(license, time) || time) + days * day; license.pause = false;
    } else if (input.operation === 'suspend') {
      const days = Number(input.days);
      if (!Number.isInteger(days) || days < 1 || days > 3650 || !clean(input.reason)) fail(400, 'Informe dias e motivo.');
      if (license.pause && license.suspendedFrom) license.expiresAt = expiry(license, time);
      license.suspendedFrom = time; license.suspendedUntil = time + days * day; license.pause = input.pause === true; license.reason = clean(input.reason, 500);
    } else fail(400, 'Operação inválida.');
    target = license.id;
  } else if (action === 'license_bulk') {
    admin();
    const ids = [...new Set(Array.isArray(input.ids) ? input.ids.filter(id => typeof id === 'string') : [])];
    if (!ids.length || ids.length > 5000) fail(400, 'Selecione de 1 a 5.000 licenças.');
    const rows = ids.map(id => licenses.find(license => license.id === id));
    if (rows.some(license => !license)) fail(404, 'Uma ou mais licenças não foram encontradas. Atualize a lista e tente novamente.');
    const operation = input.operation;
    if (operation === 'delete') {
      const selected = new Set(ids);
      state.licenses = licenses.filter(license => !selected.has(license.id));
      out.message = `${rows.length} key(s) apagada(s) permanentemente.`;
    }
    else if (operation === 'revoke') rows.forEach(license => { license.status = 'revoked'; });
    else if (operation === 'restore') rows.forEach(license => { if (license.pause && license.suspendedFrom) license.expiresAt = expiry(license, time); license.pause = false; license.suspendedFrom = null; license.suspendedUntil = null; license.status = 'active'; });
    else if (operation === 'suspend') {
      const days = Number(input.days), reason = clean(input.reason, 500);
      if (!Number.isInteger(days) || days < 1 || days > 3650 || !reason) fail(400, 'Informe um motivo e uma duração entre 1 e 3.650 dias.');
      rows.forEach(license => { if (license.pause && license.suspendedFrom) license.expiresAt = expiry(license, time); license.suspendedFrom = time; license.suspendedUntil = time + days * day; license.pause = input.pause === true; license.reason = reason; });
    } else fail(400, 'Operação em lote inválida.');
    if (operation !== 'delete') out.message = `${rows.length} licença(s) ${operation === 'revoke' ? 'revogada(s)' : operation === 'restore' ? 'restaurada(s)' : 'suspensa(s)'}.`;
    target = `${rows.length} licenses`;
  } else if (action === 'license_redeem') {
    rate(state, ip, action, time, 30);
    const license = licenses.find(item => item.hash === keyHash(input.licenseKey, secret()));
    if (!license || license.status !== 'active' || (expiry(license, time) && expiry(license, time) <= time) || license.suspendedUntil > time) fail(400, 'Chave inválida, expirada ou suspensa.');
    if (license.userId && license.userId !== user.id) fail(409, 'Chave já resgatada por outra conta.');
    if (!license.userId) { license.userId = user.id; license.redeemedAt = time; if (!license.fixedExpiry && license.startOnRedeem && license.days) license.expiresAt = time + license.days * day; }
    const device = clean(input.deviceId, 128);
    if (device && !license.devices.includes(sha(device))) { if (license.devices.length >= license.deviceLimit) fail(403, 'Limite de dispositivos atingido.'); license.devices.push(sha(device)); }
    target = license.id;
    out.availableProductIds = license.productIds.filter(id => access(state, user, id, time));
    out.pendingProductCount = license.productIds.length - out.availableProductIds.length;
    out.message = out.pendingProductCount ? 'Licença resgatada. Há produtos aguardando publicação ou indisponíveis no momento. Eles aparecerão quando forem liberados pelo administrador.' : 'Licença resgatada. Seu produto já está disponível no catálogo.';
  }
  return { out, target };
}
