import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthHandler } from '../server/auth.mjs';

function memoryStore() {
  let state = null, etag = 0;
  return {
    async getWithMetadata(key) { assert.equal(key, 'state/v1'); return state ? { data: structuredClone(state), etag: String(etag) } : null; },
    snapshot() { return structuredClone(state); },
    async setJSON(key, value, condition = {}) {
      assert.equal(key, 'state/v1');
      if (condition.onlyIfNew) { if (state) return { modified: false }; state = structuredClone(value); etag = 1; return { modified: true, etag: String(etag) }; }
      if (condition.onlyIfMatch !== undefined && String(condition.onlyIfMatch) !== String(etag)) return { modified: false };
      state = structuredClone(value); etag++; return { modified: true, etag: String(etag) };
    }
  };
}

async function post(handler, action, values = {}, token = '') {
  return handler(new Request('https://smoke.test/api/auth', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify({ action, ...values }) }));
}

test('favorites, notificações e preferências são persistidos por conta e protegidos por sessão', async () => {
  const store = memoryStore();
  const handler = createAuthHandler({ getStore: () => store, now: () => 1_800_000_000_000,
    env: { AUTH_SECRET: 'test-auth-secret-that-is-long-enough-123456', OWNER_USERNAME: 'Smoke', OWNER_EMAIL: 'smoke@example.test', OWNER_PASSWORD: 'local-test-password-long-enough', REQUIRE_DISCORD_AUTH: 'false' } });
  const owner = await (await post(handler, 'login', { username: 'Smoke', password: 'local-test-password-long-enough' })).json();
  const overview = await (await post(handler, 'dashboard_overview', {}, owner.token)).json();
  assert.equal(overview.dailyAccess.length, 7);
  assert.ok(overview.dailyAccess.some(day => day.count > 0));
  assert.ok(overview.recent.every(event => !Object.hasOwn(event, 'details')));
  assert.equal((await (await post(handler, 'dashboard_overview', { days: 30 }, owner.token)).json()).dailyAccess.length, 30);
  assert.equal((await post(handler, 'dashboard_overview', {}, '')).status, 401);
  assert.equal((await post(handler, 'catalog_bootstrap', {}, owner.token)).status, 200);
  const product = await (await post(handler, 'product_save', { name: 'Produto teste', status: 'active', published: true }, owner.token)).json();
  const productId = product.product?.id || store.snapshot().products.find(item => item.name === 'Produto teste').id;

  assert.equal((await post(handler, 'register', { username: 'cliente', email: 'cliente@example.test', password: 'client-test-password-long-enough' })).status, 201);
  const client = await (await post(handler, 'login', { username: 'cliente', password: 'client-test-password-long-enough' })).json();
  const clientOverview = await (await post(handler, 'dashboard_overview', {}, client.token)).json();
  assert.equal(clientOverview.account.products, 0);
  assert.equal(clientOverview.account.tickets, 0);
  assert.ok(clientOverview.events.every(event => event.actor === 'cliente'));
  assert.equal((await post(handler, 'favorite_toggle', { productId }, client.token)).status, 200);
  assert.deepEqual((await (await post(handler, 'favorites', {}, client.token)).json()).productIds, [productId]);

  await post(handler, 'post_save', { title: 'Atualização teste', body: 'Conteúdo publicado', published: true }, owner.token);
  let notifications = await (await post(handler, 'notifications', {}, client.token)).json();
  assert.equal(notifications.notifications.length, 1);
  assert.equal(notifications.unreadCount, 1);
  assert.equal((await post(handler, 'notification_read', { id: notifications.notifications[0].id }, client.token)).status, 200);
  notifications = await (await post(handler, 'notifications', {}, client.token)).json();
  assert.equal(notifications.unreadCount, 0);
  assert.equal((await post(handler, 'preferences_save', { preferences: { notifications: false, reduceMotion: true } }, client.token)).status, 200);
  assert.deepEqual((await (await post(handler, 'preferences', {}, client.token)).json()).preferences, { notifications: false, reduceMotion: true });
  assert.equal((await post(handler, 'notifications')).status, 401);
});
