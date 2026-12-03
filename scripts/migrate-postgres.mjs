import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { initializeSmokeStore } from '../server/postgres-store.mjs';

const columns = 'namespace,object_key,etag::text AS etag,is_binary,json_value::text AS json_value,binary_value';
function hashRow(hash, row) {
  for (const value of [row.namespace,row.object_key,row.etag,row.is_binary ? '1' : '0',row.json_value,row.binary_value]) {
    if (value == null) { hash.update('-1:'); continue; }
    const bytes = Buffer.isBuffer(value) ? value : Buffer.from(String(value));
    hash.update(`${bytes.length}:`); hash.update(bytes);
  }
}

// Stop application writers before running. Source stays read-only; the target
// must be empty. Copy all namespaces, etags, JSON and binary assets atomically.
export async function migrateSmokeStore(source, target) {
  let sourceTransaction = false, targetTransaction = false;
  try {
    await source.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
    sourceTransaction = true;
    await source.query(`DECLARE smoke_source NO SCROLL CURSOR FOR SELECT ${columns} FROM smoke_store ORDER BY namespace COLLATE "C",object_key COLLATE "C"`);
    const first = await source.query('FETCH FORWARD 1 FROM smoke_source');
    if (!first.rows.length) throw new Error('SOURCE_EMPTY');
    await target.query('BEGIN');
    targetTransaction = true;
    await initializeSmokeStore(target);
    await target.query('LOCK TABLE smoke_store IN ACCESS EXCLUSIVE MODE');
    const existing = await target.query('SELECT count(*)::text AS count FROM smoke_store');
    if (existing.rows[0].count !== '0') throw new Error('TARGET_NOT_EMPTY');
    const sourceHash = createHash('sha256');
    let count = 0, batch = first;
    while (batch.rows.length) {
      for (const row of batch.rows) {
        hashRow(sourceHash, row);
        await target.query('INSERT INTO smoke_store(namespace,object_key,etag,is_binary,json_value,binary_value) VALUES($1,$2,$3::bigint,$4,$5::jsonb,$6)',[row.namespace,row.object_key,row.etag,row.is_binary,row.json_value,row.binary_value]);
        count++;
      }
      batch = await source.query('FETCH FORWARD 1 FROM smoke_source');
    }
    const targetHash = createHash('sha256');
    let verified = 0;
    await target.query(`DECLARE smoke_target NO SCROLL CURSOR FOR SELECT ${columns} FROM smoke_store ORDER BY namespace COLLATE "C",object_key COLLATE "C"`);
    do {
      batch = await target.query('FETCH FORWARD 1 FROM smoke_target');
      for (const row of batch.rows) { hashRow(targetHash, row); verified++; }
    } while (batch.rows.length);
    const checksum = sourceHash.digest('hex');
    if (count !== verified || checksum !== targetHash.digest('hex')) throw new Error('VERIFICATION_FAILED');
    await target.query('COMMIT');
    targetTransaction = false;
    await source.query('ROLLBACK');
    sourceTransaction = false;
    return { records:count, checksum };
  } finally {
    if (targetTransaction) await target.query('ROLLBACK').catch(() => {});
    if (sourceTransaction) await source.query('ROLLBACK').catch(() => {});
  }
}

async function main() {
  const sourceUrl = process.env.MIGRATION_SOURCE_DATABASE_URL;
  const targetUrl = process.env.MIGRATION_TARGET_DATABASE_URL;
  if (!sourceUrl || !targetUrl) throw new Error('MIGRATION_URLS_REQUIRED');
  const sourceAddress = new URL(sourceUrl), targetAddress = new URL(targetUrl);
  if (sourceAddress.host === targetAddress.host && sourceAddress.pathname === targetAddress.pathname) throw new Error('SOURCE_EQUALS_TARGET');
  if (process.env.MIGRATION_WRITERS_STOPPED !== 'true') throw new Error('STOP_APPLICATION_WRITERS_FIRST');
  const source = new pg.Client({connectionString:sourceUrl,connectionTimeoutMillis:15000});
  const target = new pg.Client({connectionString:targetUrl,connectionTimeoutMillis:15000});
  try {
    await source.connect();
    await target.connect();
    console.info('SMOKE_MIGRATION_VERIFIED', JSON.stringify(await migrateSmokeStore(source,target)));
  } finally {
    await Promise.allSettled([source.end(),target.end()]);
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch(error => {
    const known = ['SOURCE_EMPTY','TARGET_NOT_EMPTY','VERIFICATION_FAILED','MIGRATION_URLS_REQUIRED','SOURCE_EQUALS_TARGET','STOP_APPLICATION_WRITERS_FIRST'];
    console.error('SMOKE_MIGRATION_FAILED',known.includes(error.message) ? error.message : String(error.code || 'DATABASE_ERROR').replace(/[^a-z0-9_]/gi,'').slice(0,40));
    process.exitCode = 1;
  });
}
