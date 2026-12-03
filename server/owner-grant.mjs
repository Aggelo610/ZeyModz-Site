import { randomUUID } from 'node:crypto';

// Deployment-only, one-time change requested for an existing reseller account.
// This is never exposed as an HTTP endpoint or applied during public signup.
const migrationId = 'owner-derrubafederall-20261101-v1';
export async function applyRequestedOwnerGrant(store, now = Date.now) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const record = await store.getWithMetadata('state/v1', { type: 'json' });
    if (!record?.data) return { status: 'no-existing-state' };
    if (!record.etag) throw new Error('Owner migration requires conditional writes');
    const state = structuredClone(record.data);
    state.deploymentMigrations ||= {};
    if (state.deploymentMigrations[migrationId]) return { status: 'already-processed' };
    const matches = (state.users || []).filter(user => String(user.username || '').trim().toLowerCase() === 'derrubafederall');
    const target = matches.length === 1 ? matches[0] : null;
    const owners = (state.users || []).filter(user => user.role === 'owner');
    let status = 'skipped-account-not-eligible';
    const time = now();
    if (target?.role === 'owner') status = 'already-owner';
    else if (target && target.role === 'reseller' && !target.blacklisted && !(target.suspendedUntil > time) && owners.length === 1 && (target.identities || []).some(identity => identity.provider === 'discord' && identity.subject)) {
      target.role = 'owner';
      target.sessionVersion = (target.sessionVersion || 0) + 1;
      target.changedAt = time;
      target.changedBy = migrationId;
      state.audit ||= [];
      state.audit.unshift({ id: randomUUID(), at: time, actor: 'deployment', action: 'owner_grant', target: target.username, result: 'success', origin: 'server', details: { userId: target.id, migrationId } });
      status = 'promoted';
    }
    // Consume the migration even if ineligible: a later signup/rename cannot claim it.
    state.deploymentMigrations[migrationId] = { status, at: time, userId: target?.id || null };
    state.revision = (state.revision || 0) + 1;
    const saved = await store.setJSON('state/v1', state, { onlyIfMatch: record.etag });
    if (saved.modified) return { status };
  }
  throw new Error('Concurrent updates prevented the requested owner migration');
}
