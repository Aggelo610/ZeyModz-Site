import { readFile } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { createPostgresStore, initializeSmokeStore } from '../server/postgres-store.mjs';

if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL na sessão antes da importação.');
process.env.AURORA_STORE ||= 'smoke-discloud-v1';
const directory = resolve(process.argv[2] || '');
if (directory === resolve('.')) throw new Error('Informe a pasta exportada pelo backup da Netlify.');
const manifest = JSON.parse(await readFile(join(directory, 'manifest.json'), 'utf8'));
if (manifest.schema !== 1 || !Array.isArray(manifest.entries) || !manifest.entries.some(entry => entry.key === 'state/v1')) throw new Error('Manifesto de backup inválido.');
const { Pool } = pg, pool = new Pool({ connectionString:process.env.DATABASE_URL, max:2, connectionTimeoutMillis:10000 });
const client = await pool.connect();
const store = createPostgresStore(client)({ name:process.env.AURORA_STORE || 'smoke-discloud-v1' });
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
try {
  await client.query('BEGIN');
  await initializeSmokeStore(client);
  const occupied = await client.query('SELECT COUNT(*)::int AS count FROM smoke_store WHERE namespace=$1', [process.env.AURORA_STORE || 'smoke-discloud-v1']);
  if (occupied.rows[0].count) throw new Error('O banco já contém dados. A importação só ocorre em um store vazio.');
  const entries = [...manifest.entries].sort((a,b) => Number(a.key === 'state/v1') - Number(b.key === 'state/v1'));
  const verified = [];
  for (const entry of entries) {
    if (!/^state\/v1$|^file\/[a-f0-9-]{36}$/.test(entry.key) || !/^\d+\.blob$/.test(entry.file)) throw new Error('Entrada inválida no manifesto.');
    const bytes = await readFile(join(directory, entry.file));
    if (sha(bytes) !== entry.sha256) throw new Error(`Falha de integridade no objeto ${entry.key}.`);
    verified.push({ entry, bytes });
  }
  for (const { entry, bytes } of verified) {
    let saved;
    if (entry.key === 'state/v1') {
      const state = JSON.parse(bytes.toString('utf8'));
      if (!Array.isArray(state.users) || !Array.isArray(state.products) || !Array.isArray(state.licenses)) throw new Error('Estado Smoke inválido no backup.');
      saved = await store.setJSON(entry.key, state, { onlyIfNew:true });
    } else saved = await store.set(entry.key, bytes, { onlyIfNew:true });
    if (!saved.modified) throw new Error(`Conflito ao importar ${entry.key}.`);
  }
  await client.query('COMMIT');
  console.log(`Importados ${entries.length} objetos do store ${manifest.store || 'Netlify'}.`);
} catch (error) { try { await client.query('ROLLBACK'); } catch {} throw error; }
finally { client.release(); await pool.end(); }
