import test from 'node:test';
import assert from 'node:assert/strict';
import { databaseStartupMessage } from '../server/database-diagnostics.mjs';

test('private DNS failures identify VLAN and cluster requirements without leaking connection details', () => {
  for (const code of ['EAI_AGAIN','ENOTFOUND']) {
    const message = databaseStartupMessage({code,message:'private-host with private-password'});
    assert.match(message,/VLAN=true/);
    assert.match(message,/mesmo cluster/);
    assert.doesNotMatch(message,/private-host|private-password/);
  }
});

test('identifies the observed Neon quota failure without leaking provider details', () => {
  const message = databaseStartupMessage({code:'53000',message:'Your account or project has exceeded the quota. Upgrade your plan to increase limits. postgresql://private:secret@host/db'});
  assert.match(message, /Neon.*cota esgotada/);
  assert.match(message, /automaticamente/);
  assert.doesNotMatch(message, /private|secret|postgresql:\/\//);
});

test('keeps unknown database failures private and avoids misclassifying other resource limits', () => {
  for (const error of [{code:'28P01',message:'password secret rejected'}, {code:'53000',message:'insufficient resources'}, null]) {
    const message = databaseStartupMessage(error);
    assert.match(message, /DATABASE_URL/);
    assert.doesNotMatch(message, /secret|cota esgotada/);
  }
});
