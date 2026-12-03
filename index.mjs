import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { resolve, relative, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createAuthHandler } from './auth.mjs';
import { createPostgresStore, initializeSmokeStore } from './postgres-store.mjs';

const { Pool } = pg;
const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
const publicDir = resolve(root, 'dist');
const port = Number(process.env.PORT || 8080);
const publicUrl = process.env.PUBLIC_SITE_URL;
if (!process.env.DATABASE_URL) throw new Error('Configure DATABASE_URL no ambiente do Discloud.');
if (!publicUrl) throw new Error('Configure PUBLIC_SITE_URL com o subdomínio HTTPS do Discloud.');

const expectedHost = new URL(publicUrl).host.toLowerCase();
process.env.AURORA_STORE ||= 'smoke-discloud-v1';
const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 6, idleTimeoutMillis: 30000, connectionTimeoutMillis: 10000 });
await initializeSmokeStore(pool);
const handler = createAuthHandler({ getStore: createPostgresStore(pool) });
const contentTypes = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg',
  '.jpeg':'image/jpeg', '.gif':'image/gif', '.webp':'image/webp', '.ico':'image/x-icon', '.txt':'text/plain; charset=utf-8'
};
const securityHeaders = {
  'X-Frame-Options':'DENY', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'no-referrer',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' blob:; connect-src 'self' https://*.ably.io https://*.ably.net https://*.ably-realtime.com https://*.ably-realtime.net wss://*.ably.io wss://*.ably.net wss://*.ably-realtime.com wss://*.ably-realtime.net; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'"
};

async function handle(request, response) {
  const externalHost = String(request.headers['x-forwarded-host'] || request.headers.host || '').toLowerCase();
  const url = new URL(request.url || '/', publicUrl);
  if (url.pathname === '/api/auth' && url.searchParams.has('oauth')) console.info('[smoke-server] oauth request', request.method || 'GET', String(url.searchParams.get('oauth')).slice(0, 16), String(url.searchParams.get('stage') || 'unknown').slice(0, 16), externalHost || 'missing');
  if (externalHost !== expectedHost) { console.warn('[smoke-server] host mismatch', externalHost || 'missing', expectedHost); response.writeHead(421, { 'Content-Type':'text/plain; charset=utf-8', ...securityHeaders }); response.end('Host não configurado.'); return; }
  if (url.pathname === '/healthz') {
    try { await pool.query('SELECT 1'); response.writeHead(200, { 'Content-Type':'text/plain; charset=utf-8', 'Cache-Control':'no-store', ...securityHeaders }); response.end('ok'); }
    catch { response.writeHead(503, { 'Content-Type':'text/plain; charset=utf-8', 'Cache-Control':'no-store', ...securityHeaders }); response.end('indisponível'); }
    return;
  }
  if (url.pathname === '/api/auth') {
    if (!['GET','POST'].includes(request.method || 'GET')) { response.writeHead(405, { 'Allow':'GET, POST', ...securityHeaders }); response.end(); return; }
    let body;
    if (request.method === 'POST') {
      const chunks = []; let size = 0;
      for await (const chunk of request) { size += chunk.length; if (size > 4500000) { response.writeHead(413, { 'Content-Type':'application/json; charset=utf-8', ...securityHeaders }); response.end(JSON.stringify({ success:false, message:'Solicitação muito grande.' })); return; } chunks.push(chunk); }
      body = Buffer.concat(chunks);
    }
    const headers = new Headers();
    for (const [key, value] of Object.entries(request.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
    const clientIp = String(request.headers['x-real-ip'] || request.headers['x-forwarded-for'] || request.socket.remoteAddress || '').split(',').at(-1).trim().slice(0, 64);
    if (clientIp) headers.set('x-nf-client-connection-ip', clientIp);
    const apiRequest = new Request(url, { method:request.method, headers, ...(body ? { body, duplex:'half' } : {}) });
    try {
      const result = await handler(apiRequest);
      const responseHeaders = new Headers(result.headers);
      for (const [name, value] of Object.entries(securityHeaders)) responseHeaders.set(name, value);
      response.writeHead(result.status, Object.fromEntries(responseHeaders.entries()));
      response.end(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      console.error('[smoke-api] request failed', error?.name || 'unknown', Number(error?.status) || 0);
      response.writeHead(503, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', ...securityHeaders });
      response.end(JSON.stringify({ success:false, message:'Serviço temporariamente indisponível.' }));
    }
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405, { 'Allow':'GET, HEAD', ...securityHeaders }); response.end(); return; }
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { response.writeHead(400, securityHeaders); response.end(); return; }
  if (pathname === '/') pathname = '/index.html';
  if (pathname === '/dashboard') pathname = '/dashboard.html';
  const filename = resolve(publicDir, `.${pathname}`), rel = relative(publicDir, filename);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || rel.startsWith(sep)) { response.writeHead(404, securityHeaders); response.end(); return; }
  try {
    if (!(await stat(filename)).isFile()) throw new Error('not a file');
    const bytes = await readFile(filename);
    response.writeHead(200, { 'Content-Type':contentTypes[extname(filename).toLowerCase()] || 'application/octet-stream', 'Content-Length':bytes.length, 'Cache-Control':extname(filename) === '.html' ? 'no-cache' : 'public, max-age=300', ...securityHeaders });
    response.end(request.method === 'HEAD' ? undefined : bytes);
  } catch {
    response.writeHead(404, { 'Content-Type':'text/plain; charset=utf-8', ...securityHeaders }); response.end('Não encontrado.');
  }
}

const server = createServer((request, response) => { handle(request, response).catch(error => { console.error('[smoke-server] request failed', error?.name || 'unknown', Number(error?.status) || 0); if (!response.headersSent) response.writeHead(500, { ...securityHeaders, 'Cache-Control':'no-store' }); response.end('Erro interno.'); }); });
server.listen(port, '0.0.0.0', () => console.log(`Smoke Discloud ativo na porta ${port}.`));
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => server.close(async () => { await pool.end(); process.exit(0); }));
