import { createServer } from 'node:http';
import { randomUUID } from 'node:crypto';
import { gzipSync, constants as zlibConstants } from 'node:zlib';
import { readFile, stat } from 'node:fs/promises';
import { resolve, relative, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { createAuthHandler } from './auth.mjs';
import { applyRequestedOwnerGrant } from './owner-grant.mjs';
import { createPostgresStore, initializeSmokeStore } from './postgres-store.mjs';
import { databaseStartupMessage } from './database-diagnostics.mjs';

const { Pool } = pg;
const root = resolve(fileURLToPath(new URL('../', import.meta.url)));
// Discloud reserves `dist/` for its own build system. Keep the app's actual
// static output in `public/` so requests are served by this Node server.
const publicDir = resolve(root, 'public');
const port = Number(process.env.PORT || 8080);
// Keep the HTTP process alive when deployment variables or PostgreSQL are
// unavailable, so the site can return an actionable JSON diagnostic instead
// of a generic hosting HTML page to the dashboard.
const publicUrl = process.env.PUBLIC_SITE_URL || 'http://localhost:8080';

const normalizeHost = value => {
  const candidate = String(value || '').split(',')[0].trim();
  if (!candidate) return '';
  try { return new URL(`https://${candidate}`).host.toLowerCase(); }
  catch { return candidate.toLowerCase(); }
};
const expectedHost = process.env.PUBLIC_SITE_URL ? normalizeHost(new URL(publicUrl).host) : '';
// Accept only the exact HTTPS host configured for this deployment.
const allowedHosts = new Set([expectedHost]);
if (expectedHost) {
  const bare = expectedHost.replace(/:\d+$/, '');
  allowedHosts.add(bare);
  allowedHosts.add(bare + ':443');
  allowedHosts.add(bare + ':8080');
}
allowedHosts.delete('');
process.env.AURORA_STORE ||= 'smoke-discloud-v1';
let pool = null;
let handler = null;
let startupError = '';
let initializingBackend = false;
async function initializeBackend() {
  if (!pool || handler || initializingBackend) return;
  initializingBackend = true;
  try {
    await initializeSmokeStore(pool);
    const getStore = createPostgresStore(pool);
    const grant = await applyRequestedOwnerGrant(getStore({ name: process.env.AURORA_STORE }));
    console.info('[smoke-server] requested owner migration:', grant.status);
    handler = createAuthHandler({ getStore });
    startupError = '';
    console.info('[smoke-server] PostgreSQL and authentication backend ready.');
  } catch (error) {
    const code = String(error?.code || 'unknown').replace(/[^A-Z0-9_]/gi, '').slice(0, 40);
    startupError = databaseStartupMessage(error);
    console.error('[smoke-server] backend initialization failed', code, startupError);
  } finally {
    initializingBackend = false;
  }
}
const missingConfig = [];
if (!process.env.DATABASE_URL) missingConfig.push('DATABASE_URL (conexão PostgreSQL)');
if (!process.env.PUBLIC_SITE_URL) missingConfig.push('PUBLIC_SITE_URL (domínio HTTPS do site)');
if (!process.env.AUTH_SECRET || process.env.AUTH_SECRET.length < 32) {
  console.error('[smoke-server] AUTH_SECRET missing or shorter than 32 characters; key generation is disabled.');
} else {
  console.info('[smoke-server] AUTH_SECRET readiness check passed.');
}
if (missingConfig.length) {
  startupError = `Configure no painel Discloud: ${missingConfig.join(' e ')}.`;
  console.error('[smoke-server] missing deployment configuration:', missingConfig.join(', '));
} else {
  pool = new Pool({ connectionString:process.env.DATABASE_URL, max:6, idleTimeoutMillis:30000, connectionTimeoutMillis:10000 });
  pool.on('error', () => console.error('[smoke-server] idle PostgreSQL connection lost; the pool will reconnect.'));
  await initializeBackend();
}
const contentTypes = {
  '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.png':'image/png', '.jpg':'image/jpeg',
  '.jpeg':'image/jpeg', '.gif':'image/gif', '.webp':'image/webp', '.ico':'image/x-icon',
  '.mp4':'video/mp4', '.webm':'video/webm', '.txt':'text/plain; charset=utf-8', '.zip':'application/zip'
};
// The public directory is immutable for the lifetime of a deployment. Keep
// hot assets in memory and cache their pre-compressed forms so repeated page
// loads avoid filesystem reads and do not spend CPU recompressing responses.
const staticFileCache = new Map();
const compressedStaticCache = new Map();
async function getStaticAsset(filename) {
  const cached = staticFileCache.get(filename);
  if (cached) return cached;
  const info = await stat(filename);
  if (!info.isFile()) throw new Error('not a file');
  const bytes = await readFile(filename);
  const asset = {
    bytes,
    etag: `W/\"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}\"`,
  };
  staticFileCache.set(filename, asset);
  return asset;
}
const isGzipAccepted = value => String(value || '').split(',').some(part => {
  const [encoding, ...parameters] = part.trim().split(';');
  return encoding.toLowerCase() === 'gzip' && !parameters.some(parameter => /^q=0(?:\.0*)?$/i.test(parameter.trim()));
});
const pageRoutes = new Map([
  ['/','index.html'],
  ['/loja','store.html'],
  ['/login','login.html'],
  ['/registro','register.html'],
  ['/dashboard','dashboard.html'],
  ['/status','status.html'],
  ['/multiloader','multiloader/index.html'],
  ['/multiloader/','multiloader/index.html'],
]);
const legacyPageRoutes = new Map([
  ['/index.html','/'],
  ['/login.html','/login'],
  ['/register.html','/registro'],
  ['/dashboard.html','/dashboard'],
  ['/status.html','/status'],
]);
const securityHeaders = {
  'X-Frame-Options':'DENY', 'X-Content-Type-Options':'nosniff', 'Referrer-Policy':'strict-origin-when-cross-origin',
  'Permissions-Policy':'camera=(), microphone=(self), display-capture=(self), geolocation=(), interest-cohort=()',
  'X-XSS-Protection':'0',
  'Cross-Origin-Opener-Policy':'same-origin',
  'Cross-Origin-Resource-Policy':'same-origin',
  'X-Permitted-Cross-Domain-Policies':'none',
  'X-Download-Options':'noopen',
  ...(process.env.PUBLIC_SITE_URL?.startsWith('https://') ? { 'Strict-Transport-Security':'max-age=63072000; includeSubDomains; preload' } : {}),
  'Content-Security-Policy':"default-src 'self'; script-src 'self' https://challenges.cloudflare.com; style-src 'self'; img-src 'self' https: blob:; media-src 'self' blob:; connect-src 'self' https://challenges.cloudflare.com https://*.ably.io https://*.ably.net https://*.ably-realtime.com https://*.ably-realtime.net wss://*.ably.io wss://*.ably.net wss://*.ably-realtime.com wss://*.ably-realtime.net stun: turn: turns:; frame-src https: https://challenges.cloudflare.com https://challenges.cloudflare.com/cdn-cgi/challenge-platform/; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests"
};

// Global IP-based rate limiter for brute force protection
const ipRequestCounts = new Map();
const IP_RATE_WINDOW = 60000;
const IP_RATE_LIMIT = 120;
setInterval(() => ipRequestCounts.clear(), IP_RATE_WINDOW);

function checkGlobalRateLimit(ip) {
  const count = (ipRequestCounts.get(ip) || 0) + 1;
  ipRequestCounts.set(ip, count);
  return count <= IP_RATE_LIMIT;
}

// Suspicious payload detection
function hasSuspiciousPayload(body) {
  if (!body) return false;
  const str = body.toString('utf8').slice(0, 10000);
  const patterns = [
    /<script[\s>]/i,
    /javascript\s*:/i,
    /on(?:error|load|click|mouseover)\s*=/i,
    /\$\{.*\}/,
    /\{\{.*\}\}/,
    /(?:__|proto|constructor)\s*[.\[]/,
    /(?:require|import)\s*\(/,
    /eval\s*\(/,
    /Function\s*\(/,
  ];
  return patterns.some(p => p.test(str));
}


async function handle(request, response) {
  const requestId = randomUUID();
  const url = new URL(request.url || '/', publicUrl);
  // Never let an API request fall through to static page handling. Older
  // builds only recognized two exact API prefixes, which could turn an
  // unrecognized API URL into index.html with status 200.
  const apiPath = url.pathname === '/api' || url.pathname.startsWith('/api/') ||
    (request.method === 'POST' && String(request.headers['content-type'] || '').includes('application/json'));
  const externalHost = normalizeHost(request.headers['x-forwarded-host'] || request.headers.host);
  if (apiPath && url.searchParams.has('oauth')) console.info('[smoke-server] oauth request', request.method || 'GET', String(url.searchParams.get('oauth')).slice(0, 16), String(url.searchParams.get('stage') || 'unknown').slice(0, 16), externalHost || 'missing');
  if (expectedHost && !allowedHosts.has(externalHost)) {
    const isApiPost = request.method === 'POST' && (url.pathname === '/api/auth' || url.pathname === '/api');
    if (!isApiPost) {
      console.warn('[smoke-server] host mismatch', externalHost || 'missing', expectedHost);
      const isApi = url.pathname === '/api' || url.pathname.startsWith('/api/');
      const headers = { 'Content-Type':isApi ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8', 'Cache-Control':'no-store', ...securityHeaders, ...(isApi ? { 'X-Smoke-Backend':'discloud' } : {}) };
      response.writeHead(421, headers);
      response.end(isApi ? JSON.stringify({ success:false, message:`O domínio recebido (${externalHost || 'ausente'}) não corresponde aos domínios Discloud permitidos (${[...allowedHosts].join(', ')}). Confira o domínio do app e PUBLIC_SITE_URL no painel Discloud.` }) : 'Host não configurado.');
      return;
    }
    console.warn('[smoke-server] host mismatch (API POST allowed)', externalHost || 'missing', expectedHost);
  }
  if (url.pathname === '/healthz') {
    try {
      if (startupError || !pool) throw new Error('backend not initialized');
      await pool.query('SELECT 1');
      response.writeHead(200, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Smoke-Backend':'discloud', ...securityHeaders });
      response.end(JSON.stringify({ success:true, status:'online', backend:'discloud' }));
    } catch {
      response.writeHead(503, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Smoke-Backend':'discloud', ...securityHeaders });
      response.end(JSON.stringify({ success:false, status:'not_ready', backend:'discloud', message:startupError || 'Banco PostgreSQL indisponível.' }));
    }
    return;
  }
  // Global rate limit per IP
  const clientIpEarly = String(request.headers['x-real-ip'] || request.headers['x-forwarded-for'] || request.socket.remoteAddress || '').split(',').at(-1).trim().slice(0, 64);
  if (!checkGlobalRateLimit(clientIpEarly)) {
    response.writeHead(429, { 'Content-Type':'application/json; charset=utf-8', 'Retry-After':'60', ...securityHeaders });
    response.end(JSON.stringify({ success:false, message:'Muitas requisições. Aguarde antes de tentar novamente.' }));
    return;
  }

  if (apiPath) {
    const requestHeaders = { 'X-Request-Id':requestId, 'X-Smoke-Backend':'discloud', 'Cache-Control':'no-store', ...securityHeaders };
    if (!handler) {
      console.warn(`[smoke-api] ${requestId} ${request.method || 'GET'} ${url.pathname} backend_unavailable`);
      response.writeHead(503, { ...requestHeaders, 'Content-Type':'application/json; charset=utf-8' });
      response.end(JSON.stringify({ success:false, requestId, message:startupError || 'Backend de autenticação ainda não foi inicializado.' }));
      return;
    }
    if (!['GET','POST'].includes(request.method || 'GET')) { response.writeHead(405, { ...requestHeaders, 'Allow':'GET, POST', 'Content-Type':'application/json; charset=utf-8' }); response.end(JSON.stringify({ success:false, requestId, message:'Método não permitido.' })); return; }
    let body;
    if (request.method === 'POST') {
      const chunks = []; let size = 0;
      for await (const chunk of request) { size += chunk.length; if (size > 71000000) { response.writeHead(413, { 'Content-Type':'application/json; charset=utf-8', ...securityHeaders }); response.end(JSON.stringify({ success:false, message:'Solicitação muito grande. Limite: 50 MB por arquivo Lua.' })); return; } chunks.push(chunk); }
      body = Buffer.concat(chunks);
      if (hasSuspiciousPayload(body)) { response.writeHead(400, { 'Content-Type':'application/json; charset=utf-8', ...securityHeaders }); response.end(JSON.stringify({ success:false, message:'Requisição rejeitada.' })); return; }
    }
    const headers = new Headers();
    for (const [key, value] of Object.entries(request.headers)) if (value !== undefined) headers.set(key, Array.isArray(value) ? value.join(', ') : value);
    headers.set('x-request-id', requestId);
    const clientIp = String(request.headers['x-real-ip'] || request.headers['x-forwarded-for'] || request.socket.remoteAddress || '').split(',').at(-1).trim().slice(0, 64);
    if (clientIp) headers.set('x-nf-client-connection-ip', clientIp);
    const apiRequest = new Request(url, { method:request.method, headers, ...(body ? { body, duplex:'half' } : {}) });
    let action = 'unknown';
    if (body) { try { const supplied = String(JSON.parse(body.toString('utf8')).action || 'unknown').slice(0, 40); action = /^[a-z][a-z0-9_]{0,39}$/i.test(supplied) ? supplied : 'invalid-action'; } catch { action = 'invalid-json'; } }
    console.info(`[smoke-api] ${requestId} ${request.method || 'GET'} ${url.pathname} action=${action}`);
    try {
      const result = await handler(apiRequest);
      const responseHeaders = new Headers(result.headers);
      for (const [name, value] of Object.entries(requestHeaders)) responseHeaders.set(name, value);
      for (const [name, value] of Object.entries(securityHeaders)) responseHeaders.set(name, value);
      console.info(`[smoke-api] ${requestId} completed HTTP ${result.status} action=${action}`);
      response.writeHead(result.status, Object.fromEntries(responseHeaders.entries()));
      response.end(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      console.error(`[smoke-api] ${requestId} failed`, error?.name || 'unknown', Number(error?.status) || 0);
      response.writeHead(503, { ...requestHeaders, 'Content-Type':'application/json; charset=utf-8' });
      response.end(JSON.stringify({ success:false, requestId, message:'Serviço temporariamente indisponível.' }));
    }
    return;
  }
  if (request.method !== 'GET' && request.method !== 'HEAD') { response.writeHead(405, { 'Allow':'GET, HEAD', ...securityHeaders }); response.end(); return; }
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { response.writeHead(400, securityHeaders); response.end(); return; }
  const legacyTarget = legacyPageRoutes.get(pathname);
  if (legacyTarget) {
    response.writeHead(308, { 'Location': `${legacyTarget}${url.search}`, 'Cache-Control':'public, max-age=3600', ...securityHeaders });
    response.end();
    return;
  }
  pathname = pageRoutes.get(pathname) ? `/${pageRoutes.get(pathname)}` : pathname;
  let filename = resolve(publicDir, `.${pathname}`), rel = relative(publicDir, filename);
  if (!rel || rel === '..' || rel.startsWith(`..${sep}`) || rel.startsWith(sep)) { response.writeHead(404, securityHeaders); response.end(); return; }
  try {
    let asset;
    try {
      if (pathname === '/downloads/Smoke-Multiloader-Windows.zip') {
        const dbBytes = await handler.getMultiloaderBytes?.();
        if (dbBytes) {
          const headers = { 'Content-Type':'application/zip', 'Content-Disposition':'attachment; filename="Smoke-Multiloader-Windows.zip"', 'Cache-Control':'no-cache', ...securityHeaders };
          headers['Content-Length'] = dbBytes.length;
          response.writeHead(200, headers);
          response.end(request.method === 'HEAD' ? undefined : dbBytes);
          return;
        }
      }
      asset = await getStaticAsset(filename);
    }
    catch (error) {
      if (pathname !== '/downloads/Smoke-Multiloader-Windows.zip') throw error;
      filename = resolve(publicDir, 'downloads/Smoke-Multiloader-Windows.bin');
      asset = await getStaticAsset(filename);
    }
    const extension = extname(filename).toLowerCase();
    const contentType = pathname==='/downloads/Smoke-Multiloader-Windows.zip' ? 'application/zip' : contentTypes[extension] || 'application/octet-stream';
    const compressible = /^(text\/|application\/(javascript|json|xml))/.test(contentType) || contentType === 'image/svg+xml';
    const cacheControl = ['.html','.js','.css'].includes(extension) ? 'no-cache' : 'public, max-age=300';
    const headers = { 'Content-Type':contentType, 'Cache-Control':cacheControl, ETag:asset.etag, ...securityHeaders };
    if (compressible) headers.Vary = 'Accept-Encoding';
    if (request.headers['if-none-match'] === asset.etag) {
      response.writeHead(304, headers);
      response.end();
      return;
    }
    let bytes = asset.bytes;
    if (compressible && isGzipAccepted(request.headers['accept-encoding'])) {
      bytes = compressedStaticCache.get(filename);
      if (!bytes) {
        bytes = gzipSync(asset.bytes, { level:zlibConstants.Z_BEST_SPEED });
        compressedStaticCache.set(filename, bytes);
      }
      headers['Content-Encoding'] = 'gzip';
    }
    headers['Content-Length'] = bytes.length;
    if (pathname==='/downloads/Smoke-Multiloader-Windows.zip') headers['Content-Disposition'] = 'attachment; filename="Smoke-Multiloader-Windows.zip"';
    response.writeHead(200, headers);
    response.end(request.method === 'HEAD' ? undefined : bytes);
  } catch {
    const notFound = resolve(publicDir, '404.html');
    try {
      const bytes = await readFile(notFound);
      response.writeHead(404, { 'Content-Type':'text/html; charset=utf-8', 'Content-Length':bytes.length, 'Cache-Control':'no-store', ...securityHeaders });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch {
      response.writeHead(404, { 'Content-Type':'text/plain; charset=utf-8', 'Cache-Control':'no-store', ...securityHeaders }); response.end('Não encontrado.');
    }
  }
}

const server = createServer((request, response) => { handle(request, response).catch(error => { const requestId=randomUUID();console.error(`[smoke-server] ${requestId} request failed`, error?.name || 'unknown', Number(error?.status) || 0); if (!response.headersSent) response.writeHead(500, { 'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store', 'X-Smoke-Backend':'discloud', 'X-Request-Id':requestId, ...securityHeaders }); response.end(JSON.stringify({ success:false, requestId, message:'Serviço temporariamente indisponível.' })); }); });
server.listen(port, '0.0.0.0', () => console.log(`Smoke Discloud ativo na porta ${port}.`));
const auditDeliveryTimer=setInterval(()=>handler?.flushAuditQueue?.().catch(error=>console.error('[smoke-audit] delivery worker failed',error?.name||'unknown')),5000);auditDeliveryTimer.unref();
const storeReconciliationTimer=setInterval(()=>handler?.reconcileStore?.().catch(error=>console.error('[smoke-store] reconciliation worker failed',error?.name||'unknown')),30000);storeReconciliationTimer.unref();
const backendRetryTimer = setInterval(() => { void initializeBackend(); }, 30000);
backendRetryTimer.unref();
for (const signal of ['SIGINT','SIGTERM']) process.on(signal, () => {
  clearInterval(backendRetryTimer);
  clearInterval(auditDeliveryTimer);
  clearInterval(storeReconciliationTimer);
  server.close(async () => { await pool?.end(); process.exit(0); });
});
