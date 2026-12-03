import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthHandler } from '../server/auth.mjs';

function memoryStore() {
  let state = null;
  let etag = 0;
  return {
    async getWithMetadata(key) {
      assert.equal(key, 'state/v1');
      return state ? { data: structuredClone(state), etag: String(etag) } : null;
    },
    async setJSON(key, value, condition = {}) {
      assert.equal(key, 'state/v1');
      if (condition.onlyIfNew) {
        if (state) return { modified: false };
        state = structuredClone(value);
        etag = 1;
        return { modified: true, etag: String(etag) };
      }
      if (condition.onlyIfMatch !== undefined && String(condition.onlyIfMatch) !== String(etag)) return { modified: false };
      state = structuredClone(value);
      etag++;
      return { modified: true, etag: String(etag) };
    },
    snapshot: () => structuredClone(state)
  };
}

async function post(handler, action, values = {}, token = '') {
  return handler(new Request('https://smoke.test/api/licenses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ action, ...values })
  }));
}

test('gera, lista, suspende e restaura licença com persistência e autorização', async () => {
  const store = memoryStore();
  const handler = createAuthHandler({
    getStore: () => store,
    now: () => 1_800_000_000_000,
    env: { AUTH_SECRET: 'test-auth-secret-that-is-long-enough-123456', OWNER_USERNAME: 'Smoke', OWNER_EMAIL: 'smoke@example.test', OWNER_PASSWORD: 'local-test-password-long-enough', REQUIRE_DISCORD_AUTH: 'false' }
  });

  const loginResponse = await post(handler, 'login', { username: 'Smoke', password: 'local-test-password-long-enough' });
  assert.equal(loginResponse.status, 200);
  const login = await loginResponse.json();
  assert.equal(login.success, true);
  assert.ok(login.token);
  assert.equal(login.expiresAt, 1_800_000_000_000 + 86400000);
  assert.equal(store.snapshot().sessions[0].expiresAt, login.expiresAt);

  const bootstrapResponse = await post(handler, 'catalog_bootstrap', {}, login.token);
  assert.equal(bootstrapResponse.status, 200);

  const createResponse = await post(handler, 'license_create', {
    productIds: ['smoke-menu'], count: 1, days: 30, deviceLimit: 3, startOnRedeem: true
  }, login.token);
  assert.equal(createResponse.status, 200);
  const created = await createResponse.json();
  assert.equal(created.success, true);
  assert.equal(created.keys.length, 1);
  assert.match(created.keys[0], /^SMK-[A-F0-9]{48}$/);

  let syncResponse = await post(handler, 'sync', {}, login.token);
  let sync = await syncResponse.json();
  assert.equal(sync.licenses.length, 1);
  assert.deepEqual(sync.licenses[0].productIds, ['smoke-menu']);
  assert.equal(sync.licenses[0].days, 30);
  assert.equal(sync.licenses[0].deviceLimit, 3);
  assert.equal(sync.licenses[0].startOnRedeem, true);
  assert.equal(sync.licenses[0].hash, undefined);

  const registerResponse = await post(handler, 'register', { username: 'cliente', email: 'cliente@example.test', password: 'client-test-password-long-enough' });
  assert.equal(registerResponse.status, 201);
  const clientLoginResponse = await post(handler, 'login', { username: 'cliente', password: 'client-test-password-long-enough' });
  assert.equal(clientLoginResponse.status, 200);
  const clientLogin = await clientLoginResponse.json();
  const redeemResponse = await post(handler, 'license_redeem', { licenseKey: created.keys[0], deviceId: 'test-device-1' }, clientLogin.token);
  assert.equal(redeemResponse.status, 200);
  const redeemed = await redeemResponse.json();
  assert.equal(redeemed.success, true);
  assert.equal(redeemed.pendingProductCount, 1);
  const clientSyncResponse = await post(handler, 'sync', {}, clientLogin.token);
  const clientSync = await clientSyncResponse.json();
  assert.equal(clientSync.licenses.length, 1);
  assert.equal(clientSync.licenses[0].userId, clientLogin.user.id);
  assert.equal(clientSync.licenses[0].deviceCount, 1);

  const licenseId = sync.licenses[0].id;
  const suspendResponse = await post(handler, 'license_update', { id: licenseId, operation: 'suspend', days: 2, reason: 'Teste local', pause: true }, login.token);
  assert.equal(suspendResponse.status, 200);
  syncResponse = await post(handler, 'sync', {}, login.token);
  sync = await syncResponse.json();
  assert.ok(sync.licenses[0].suspendedUntil > 0);

  const restoreResponse = await post(handler, 'license_update', { id: licenseId, operation: 'restore' }, login.token);
  assert.equal(restoreResponse.status, 200);
  syncResponse = await post(handler, 'sync', {}, login.token);
  sync = await syncResponse.json();
  assert.equal(sync.licenses[0].suspendedUntil, null);
  assert.equal(store.snapshot().licenses.length, 1);

  const badProduct = await post(handler, 'license_create', { productIds: ['missing-product'], count: 1 }, login.token);
  assert.equal(badProduct.status, 400);
  const noSession = await post(handler, 'license_create', { productIds: ['smoke-menu'], count: 1 });
  assert.equal(noSession.status, 401);
});

test('sessão de navegador expira no servidor após 24 horas', async () => {
  const store = memoryStore();
  let currentTime = 1_800_000_000_000;
  const handler = createAuthHandler({
    getStore: () => store,
    now: () => currentTime,
    env: { AUTH_SECRET: 'test-auth-secret-that-is-long-enough-123456', OWNER_USERNAME: 'Smoke', OWNER_EMAIL: 'smoke@example.test', OWNER_PASSWORD: 'local-test-password-long-enough', REQUIRE_DISCORD_AUTH: 'false' }
  });
  const login = await (await post(handler, 'login', { username: 'Smoke', password: 'local-test-password-long-enough' })).json();
  assert.equal(login.expiresAt, currentTime + 86400000);
  currentTime += 86400000;
  const expired = await post(handler, 'sync', {}, login.token);
  assert.equal(expired.status, 401);
});
