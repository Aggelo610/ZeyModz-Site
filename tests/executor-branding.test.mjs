import test from 'node:test';
import assert from 'node:assert/strict';
import {defaultExeConfig, publicExeConfig, validateExeConfig} from '../server/exe-config.mjs';

test('executor colors and PNG logo are published in the client manifest', () => {
  const file={id:'fc7e4047-6773-4ad6-966c-77386889df91',type:'image/png',visibility:'public',sha256:'logo-v1',size:200};
  const state={hostedFiles:[file]};
  const config=validateExeConfig({...defaultExeConfig(),executorAccentColor:'#123456',media:{...defaultExeConfig().media,executorLogo:`/api/auth?hosted_file=${file.id}`}},state);
  const manifest=publicExeConfig({...state,exeConfig:config});
  assert.equal(manifest.config.executorAccentColor,'#123456');
  assert.equal(manifest.media.executorLogo.version,'logo-v1');
  assert.equal(manifest.media.executorLogo.url,config.media.executorLogo);
  assert.throws(()=>validateExeConfig({...config,executorTextColor:'invalid'},state));
  assert.throws(()=>validateExeConfig({...config,media:{executorLogo:'/assets/brand/smoke-animated.gif'}},state));
});
