const clone = value => value == null ? value : structuredClone(value);

export async function initializeSmokeStore(pool) {
  await pool.query(`CREATE TABLE IF NOT EXISTS smoke_store (
    namespace TEXT NOT NULL,
    object_key TEXT NOT NULL,
    etag BIGINT NOT NULL DEFAULT 1,
    is_binary BOOLEAN NOT NULL DEFAULT FALSE,
    json_value JSONB,
    binary_value BYTEA,
    PRIMARY KEY (namespace, object_key),
    CHECK ((is_binary AND binary_value IS NOT NULL AND json_value IS NULL)
      OR (NOT is_binary AND json_value IS NOT NULL AND binary_value IS NULL))
  )`);
  // The table holds the whole application state and must never be exposed to
  // browser roles through Supabase's Data API. The server connects directly
  // with its private PostgreSQL credentials.
  await pool.query('ALTER TABLE smoke_store ENABLE ROW LEVEL SECURITY');
  await pool.query('REVOKE ALL ON TABLE smoke_store FROM PUBLIC');
  await pool.query(`DO $$
    BEGIN
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        EXECUTE 'REVOKE ALL ON TABLE smoke_store FROM anon';
      END IF;
      IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
        EXECUTE 'REVOKE ALL ON TABLE smoke_store FROM authenticated';
      END IF;
    END
  $$`);
}

export function createPostgresStore(pool) {
  return ({ name = 'smoke-discloud-v1' } = {}) => ({
    async delete(key) { const result=await pool.query('DELETE FROM smoke_store WHERE namespace=$1 AND object_key=$2',[name,key]);return {deleted:result.rowCount===1}; },
    async getWithMetadata(key) {
      const { rows } = await pool.query(
        'SELECT json_value, etag, is_binary FROM smoke_store WHERE namespace=$1 AND object_key=$2',
        [name, key]
      );
      const row = rows[0];
      return !row || row.is_binary ? null : { data: clone(row.json_value), etag: String(row.etag) };
    },
    async get(key, { type } = {}) {
      const { rows } = await pool.query(
        'SELECT json_value, binary_value, is_binary FROM smoke_store WHERE namespace=$1 AND object_key=$2',
        [name, key]
      );
      const row = rows[0];
      if (!row) return null;
      if (row.is_binary) return Buffer.from(row.binary_value);
      return type === 'json' ? clone(row.json_value) : JSON.stringify(row.json_value);
    },
    async setJSON(key, value, options = {}) {
      const serialized = JSON.stringify(value);
      if (options.onlyIfNew) {
        const result = await pool.query(
          'INSERT INTO smoke_store(namespace,object_key,etag,is_binary,json_value) VALUES($1,$2,1,FALSE,$3::jsonb) ON CONFLICT DO NOTHING',
          [name, key, serialized]
        );
        return { modified: result.rowCount === 1, ...(result.rowCount === 1 ? { etag: '1' } : {}) };
      }
      if (options.onlyIfMatch !== undefined) {
        const result = await pool.query(
          'UPDATE smoke_store SET etag=etag+1,is_binary=FALSE,json_value=$4::jsonb,binary_value=NULL WHERE namespace=$1 AND object_key=$2 AND etag=$3 RETURNING etag',
          [name, key, String(options.onlyIfMatch), serialized]
        );
        return result.rowCount ? { modified: true, etag: String(result.rows[0].etag) } : { modified: false };
      }
      const result = await pool.query(
        `INSERT INTO smoke_store(namespace,object_key,etag,is_binary,json_value)
         VALUES($1,$2,1,FALSE,$3::jsonb)
         ON CONFLICT(namespace,object_key) DO UPDATE
         SET etag=smoke_store.etag+1,is_binary=FALSE,json_value=EXCLUDED.json_value,binary_value=NULL
         RETURNING etag`,
        [name, key, serialized]
      );
      return { modified: true, etag: String(result.rows[0].etag) };
    },
    async set(key, value, options = {}) {
      const bytes = Buffer.from(value);
      if (options.onlyIfNew) {
        const result = await pool.query(
          'INSERT INTO smoke_store(namespace,object_key,etag,is_binary,binary_value) VALUES($1,$2,1,TRUE,$3) ON CONFLICT DO NOTHING',
          [name, key, bytes]
        );
        return { modified: result.rowCount === 1, ...(result.rowCount === 1 ? { etag: '1' } : {}) };
      }
      const result = await pool.query(
        `INSERT INTO smoke_store(namespace,object_key,etag,is_binary,binary_value)
         VALUES($1,$2,1,TRUE,$3)
         ON CONFLICT(namespace,object_key) DO UPDATE
         SET etag=smoke_store.etag+1,is_binary=TRUE,json_value=NULL,binary_value=EXCLUDED.binary_value
         RETURNING etag`,
        [name, key, bytes]
      );
      return { modified: true, etag: String(result.rows[0].etag) };
    }
  });
}
