import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../session.js', import.meta.url), 'utf8');
function storage(seed = {}) {
  const values = new Map(Object.entries(seed));
  return { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, String(value)), removeItem: key => values.delete(key) };
}
function session(localStorage, sessionStorage, now) {
  const window = {};
  class FakeDate extends Date { static now() { return now; } }
  vm.runInNewContext(source, { window, localStorage, sessionStorage, Date: FakeDate, Number });
  return window.SmokeSession;
}

test('session survives a new tab and expires at the server supplied 24-hour deadline', () => {
  const now = 1_800_000_000_000, local = storage(), tab = storage();
  session(local, tab, now).set('secure-token', now + 86400000);
  assert.equal(session(local, storage(), now + 86399999).get(), 'secure-token');
  assert.equal(session(local, storage(), now + 86400000).get(), '');
  assert.equal(local.getItem('auroraToken'), null);
});

test('migrates a legacy tab session once and caps it at 24 hours', () => {
  const now = 1_800_000_000_000, local = storage(), oldTab = storage({ auroraToken: 'legacy-token' });
  assert.equal(session(local, oldTab, now).get(), 'legacy-token');
  assert.equal(local.getItem('auroraTokenExpiresAt'), String(now + 86400000));
  assert.equal(oldTab.getItem('auroraToken'), null);
});
