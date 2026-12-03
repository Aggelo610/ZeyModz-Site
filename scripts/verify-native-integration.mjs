import { createServer } from 'node:http';
import { readFile, mkdir, copyFile } from 'node:fs/promises';
import { resolve, dirname, relative, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import sharp from 'sharp';
import { integrationFixture } from '../tests/helpers/integration-fixture.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const output=resolve(root,'../verification-native');await mkdir(output,{recursive:true});
const isolated=resolve(output,'isolated-client');await mkdir(isolated,{recursive:true});
const executable=resolve(isolated,'Smoke-integrado.exe');await copyFile(resolve(root,'../exe/build/Smoke-integrado.exe'),executable);
const fixture=integrationFixture();
const avatar=await sharp({create:{width:320,height:320,channels:4,background:'#c24b6b'}}).webp().toBuffer();
const a=await fixture.post('avatar_update',{name:'a.webp',type:'image/webp',contentBase64:avatar.toString('base64')},'a');if(a.status!==200)throw Error(await a.text());
await fixture.post('avatar_update',{preset:'wolf'},'b');
const logo=await readFile(resolve(root,'assets/brand/smoke-logo.png'));
const uploaded=await fixture.post('hosted_file_upload',{name:'remote-logo.png',visibility:'public',category:'Logos',contentBase64:logo.toString('base64')});if(uploaded.status!==200)throw Error(await uploaded.text());
const media=await uploaded.json(),settings=await(await fixture.post('exe_config_admin')).json();
settings.config.media.secondaryLogo=media.url;
await fixture.post('exe_config_save',{config:settings.config,operation:'publish'});
let offline=false,requests=0,mediaRequests=0;
const server=createServer(async(req,res)=>{
 try{
  requests++;const url=new URL(req.url,'http://'+req.headers.host);
  if(url.pathname==='/test/stats'){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({mediaRequests}));return;}
  if(url.pathname==='/test/offline'||url.pathname==='/test/online'){offline=url.pathname.endsWith('offline');res.end('ok');return;}
  if(url.pathname==='/api/auth'){
   if(url.searchParams.has('hosted_file'))mediaRequests++;
   if(offline){res.writeHead(503,{'Content-Type':'application/json'});res.end(JSON.stringify({success:false,message:'Fixture offline'}));return;}
   const response=await fixture.handler(new Request(url,{method:req.method,headers:req.headers,...(req.method==='POST'?{body:req,duplex:'half'}:{})}));res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
  }
  const file=resolve(root,'public','.'+url.pathname);if(relative(resolve(root,'public'),file).startsWith('..'))throw Error('Invalid path');
  const bytes=await readFile(file),types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.gif':'image/gif','.png':'image/png','.webp':'image/webp'};if(['.png','.gif','.webp'].includes(extname(file)))mediaRequests++;res.writeHead(200,{'Content-Type':types[extname(file)]||'application/octet-stream'});res.end(bytes);
 }catch(error){res.writeHead(500);res.end(error.message);}
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const origin=`http://127.0.0.1:${server.address().port}`;
try{
 for(let run=1;run<=2;run++){
  const runOutput=resolve(output,'run-'+run);await mkdir(runOutput,{recursive:true});
  const child=spawn(executable,['--integration-ui-test'],{cwd:isolated,windowsHide:true,env:{...process.env,SMOKE_INTEGRATION_URL:origin,SMOKE_INTEGRATION_OUTPUT:runOutput,SMOKE_INTEGRATION_ADMIN:fixture.tokens.admin,SMOKE_INTEGRATION_A:fixture.tokens.a,SMOKE_INTEGRATION_B:fixture.tokens.b}});
  const exit=await new Promise((resolve,reject)=>{child.once('error',reject);child.once('exit',resolve);});
  const report=JSON.parse(await readFile(resolve(runOutput,'native-report.json'),'utf8'));console.log(JSON.stringify({run,exit,requests,...report}));if(exit!==0||!report.success)throw Error(report.error||'Native verification failed');
 }
 if(process.env.SMOKE_PLAYWRIGHT_MODULE){const {verifyWeb}=await import('./verify-web-integration.mjs');await verifyWeb(origin,fixture,output);}
}finally{await new Promise(resolve=>server.close(resolve));}
