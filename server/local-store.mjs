// Local development adapter only. The Discloud production server uses PostgreSQL.
import { mkdir, readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
export async function localStore(directory) {
  await mkdir(directory, { recursive:true }); const filename = join(directory, 'local-store.json');
  let records; try { records = new Map(JSON.parse(await readFile(filename, 'utf8'))); } catch (e) { if(e.code!=='ENOENT')throw e; records = new Map(); }
  let queue = Promise.resolve();
  async function persist() { const snapshot=JSON.stringify([...records]); const pending=queue.then(async()=>{await writeFile(filename+'.tmp',snapshot,{mode:0o600});await rename(filename+'.tmp',filename);}); queue=pending.catch(()=>{}); await pending; }
  return {
    async flush(){await queue;},
    async delete(key) { const existed=records.delete(key);if(existed)await persist();return {deleted:existed}; },
    async getWithMetadata(key) { const r=records.get(key);return r?{data:structuredClone(r.value),etag:r.etag}:null; },
    async get(key,{type}={}) { const r=records.get(key);if(!r)return null;if(r.binary)return Buffer.from(r.value,'base64');return type==='json'?structuredClone(r.value):JSON.stringify(r.value); },
    async setJSON(key,value,options={}) { const old=records.get(key);if(options.onlyIfNew&&old || options.onlyIfMatch&&old?.etag!==options.onlyIfMatch)return {modified:false};const etag=String(Number(old?.etag||0)+1);records.set(key,{etag,value:structuredClone(value)});await persist();return {modified:true,etag}; },
    async set(key,value) { records.set(key,{etag:'1',value:Buffer.from(value).toString('base64'),binary:true});await persist();return {modified:true,etag:'1'}; }
  };
}
