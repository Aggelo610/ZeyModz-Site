import test from 'node:test';
import assert from 'node:assert/strict';
import { migrateSmokeStore } from '../scripts/migrate-postgres.mjs';

function client(rows = [], { corrupt = false, existing = '0' } = {}) {
  const calls = []; let cursor = 0;
  return {rows,calls,async query(sql, values) {
    calls.push(sql);
    if (sql.startsWith('DECLARE')) cursor = 0;
    if (sql.startsWith('FETCH')) {
      const row = rows[cursor++];
      return {rows:row ? [{...row,...(corrupt ? {etag:'999'} : {})}] : []};
    }
    if (sql.startsWith('SELECT count')) return {rows:[{count:existing}]};
    if (sql.startsWith('INSERT')) rows.push(Object.fromEntries(['namespace','object_key','etag','is_binary','json_value','binary_value'].map((key,i)=>[key,values[i]])));
    return {rows:[]};
  }};
}
const records = () => [
  {namespace:'smoke-discloud-v1',object_key:'media',etag:'9007199254740993',is_binary:true,json_value:null,binary_value:Buffer.from([0,255,128,1])},
  {namespace:'smoke-discloud-v1',object_key:'state',etag:'12',is_binary:false,json_value:'{"large": 9007199254740993}',binary_value:null},
  {namespace:'second',object_key:'state',etag:'2',is_binary:false,json_value:'{"users": []}',binary_value:null}
];
test('migration preserves every namespace, binary byte, large integer and etag, then verifies before commit',async()=>{
  const source=client(records()), target=client();
  const result=await migrateSmokeStore(source,target);
  assert.equal(result.records,3); assert.match(result.checksum,/^[a-f0-9]{64}$/);
  assert.deepEqual(target.rows,source.rows);
  assert.ok(target.calls.includes('COMMIT'));
  assert.ok(source.calls.includes('ROLLBACK'));
  assert.ok(!source.calls.some(sql=>/INSERT|UPDATE|DELETE/.test(sql)));
});
test('migration refuses an occupied destination and rolls back',async()=>{
  const source=client(records()),target=client([],{existing:'1'});
  await assert.rejects(migrateSmokeStore(source,target),/TARGET_NOT_EMPTY/);
  assert.ok(target.calls.includes('ROLLBACK')); assert.equal(target.rows.length,0);
});
test('checksum mismatch prevents commit and rolls back',async()=>{
  const source=client(records()),target=client([],{corrupt:true});
  await assert.rejects(migrateSmokeStore(source,target),/VERIFICATION_FAILED/);
  assert.ok(target.calls.includes('ROLLBACK')); assert.ok(!target.calls.includes('COMMIT'));
});
test('empty source cannot silently replace the existing site with a fresh database',async()=>{
  const source=client(),target=client();
  await assert.rejects(migrateSmokeStore(source,target),/SOURCE_EMPTY/);
  assert.equal(target.calls.length,0);
});
