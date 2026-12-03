import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, relative, sep, extname } from 'node:path';
import { createAuthHandler } from '../server/auth.mjs';
import { localStore } from '../server/local-store.mjs';

const root=fileURLToPath(new URL('../',import.meta.url)),publicDir=resolve(root,'public');
const port=Number(process.env.PORT||8888),origin=`http://localhost:${port}`;
const store=await localStore(resolve(root,process.env.SMOKE_LOCAL_DATA||'.local-data'));
const handler=createAuthHandler({getStore:()=>store});
const preview=process.env.SMOKE_PREVIEW==='1'&&process.env.SMOKE_LOCAL_DATA==='.preview-data'&&process.env.OWNER_USERNAME==='smokeadmin';
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.gif':'image/gif','.webp':'image/webp','.ico':'image/x-icon','.txt':'text/plain; charset=utf-8'};
const security={'X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self' https://*.ably.io https://*.ably.net https://*.ably-realtime.com https://*.ably-realtime.net wss://*.ably.io wss://*.ably.net wss://*.ably-realtime.com wss://*.ably-realtime.net; object-src 'none'; base-uri 'self'; frame-ancestors 'none'"};
async function handle(req,res){
 const url=new URL(req.url,origin);
 if(preview&&url.pathname==='/preview-admin'){res.writeHead(303,{Location:'/login.html#preview','Cache-Control':'no-store'});res.end();return;}
 if(preview&&url.pathname==='/api/preview-session'){
  if(req.method!=='POST'||req.headers.origin!==origin){res.writeHead(403,security);res.end();return;}
  const response=await handler(new Request(origin+'/api/auth',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'login',username:process.env.OWNER_USERNAME,password:process.env.OWNER_PASSWORD,device:'Prévia administrativa local'})}));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(Buffer.from(await response.arrayBuffer()));return;
 }
 if(url.pathname==='/api/auth'){
  const headers=new Headers();for(const[k,v]of Object.entries(req.headers))if(v!==undefined)headers.set(k,Array.isArray(v)?v.join(', '):v);
  headers.set('x-nf-client-connection-ip',req.socket.remoteAddress||'local');
  const response=await handler(new Request(url,{method:req.method,headers,...(!['GET','HEAD'].includes(req.method)?{body:req,duplex:'half'}:{})}));
  const out=new Headers(response.headers);for(const[k,v]of Object.entries(security))out.set(k,v);res.writeHead(response.status,Object.fromEntries(out));res.end(Buffer.from(await response.arrayBuffer()));return;
 }
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405,{'Allow':'GET, HEAD',...security});res.end();return;}
 let path;try{path=decodeURIComponent(url.pathname);}catch{res.writeHead(400,security);res.end();return;}
 const pages={'/':'/index.html','/loja':'/store.html','/login':'/login.html','/registro':'/register.html','/dashboard':'/dashboard.html','/status':'/status.html','/multiloader':'/multiloader/index.html','/multiloader/':'/multiloader/index.html'};if(pages[path])path=pages[path];
 const file=resolve(publicDir,`.${path}`),rel=relative(publicDir,file);if(!rel||rel==='..'||rel.startsWith(`..${sep}`)||rel.startsWith(sep)){res.writeHead(404,security);res.end();return;}
 try{if(!(await stat(file)).isFile())throw new Error();const data=await readFile(file);res.writeHead(200,{'Content-Type':types[extname(file).toLowerCase()]||'application/octet-stream','Cache-Control':extname(file)==='.html'?'no-cache':'public, max-age=300',...security});res.end(req.method==='HEAD'?undefined:data);}catch{res.writeHead(404,{'Content-Type':'text/plain; charset=utf-8',...security});res.end('Não encontrado.');}
}
const server=createServer((req,res)=>handle(req,res).catch(()=>{if(!res.headersSent)res.writeHead(500,security);res.end('Falha no servidor local.');}));
server.listen(port,'127.0.0.1',()=>console.log(`Smoke local: ${origin}${preview?'/preview-admin':''} (dados locais isolados)`));
process.on('SIGINT',()=>server.close(async()=>{await store.flush();process.exit(0);}));
