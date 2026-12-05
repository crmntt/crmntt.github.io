// The site's own little server: the page, and the one number everybody shares (how many balls have gone past a counter).
// bun server.js   — PORT (8740), HOST (127.0.0.1), DATA_DIR (./data)
// GitHub Pages serves the same page without this file; there the counter talks to https://carminatti.dev/api/balls.
import { join } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';

const ROOT = import.meta.dir, PORT = +(process.env.PORT || 8740), HOST = process.env.HOST || '127.0.0.1';
const DATA = process.env.DATA_DIR || join(ROOT, 'data'), FILE = join(DATA, 'balls.json');
mkdirSync(DATA, { recursive: true });

let count = 0, dirty = false;
try { count = Math.max(0, Math.floor(JSON.parse(readFileSync(FILE, 'utf8')).count) || 0); } catch {}
function flush() {
  if (!dirty) return; dirty = false;
  try { writeFileSync(FILE + '.tmp', JSON.stringify({ count, at: new Date().toISOString() })); renameSync(FILE + '.tmp', FILE); } catch (e) { dirty = true; console.error('save failed', e.message); }
}
setInterval(flush, 2000);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { flush(); process.exit(0); });

/* nobody adds more than a busy board could: per address, and for everyone together, per minute */
const PER_REQ = 60, PER_IP = 300, FOR_ALL = 6000, seen = new Map();
let all = { t: 0, n: 0 };
function allow(ip, n) {
  const now = Date.now();
  if (now - all.t > 60000) all = { t: now, n: 0 };
  let s = seen.get(ip); if (!s || now - s.t > 60000) { s = { t: now, n: 0 }; seen.set(ip, s); }
  if (s.n + n > PER_IP || all.n + n > FOR_ALL) return false;
  s.n += n; all.n += n; return true;
}
setInterval(() => { const now = Date.now(); for (const [k, s] of seen) if (now - s.t > 60000) seen.delete(k); }, 60000);

const ORIGINS = /^https:\/\/(crmntt\.github\.io|carminatti\.dev)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
function api(req, body, status = 200) {
  const o = req.headers.get('origin'), h = { 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'origin' };
  if (o && ORIGINS.test(o)) { h['access-control-allow-origin'] = o; h['access-control-allow-methods'] = 'GET, POST, OPTIONS'; h['access-control-allow-headers'] = 'content-type'; h['access-control-max-age'] = '86400'; }
  return new Response(body == null ? null : JSON.stringify(body), { status, headers: h });
}

const TYPES = { html: 'text/html; charset=utf-8', js: 'text/javascript; charset=utf-8', mjs: 'text/javascript; charset=utf-8', mp3: 'audio/mpeg', svg: 'image/svg+xml', png: 'image/png', txt: 'text/plain; charset=utf-8', xml: 'application/xml' };
const PUBLIC = /^(index\.html|pt\/index\.html|machine\.js|robots\.txt|sitemap\.xml|vendor\/[\w.-]+|sounds\/[\w.-]+)$/;

Bun.serve({
  port: PORT, hostname: HOST,
  async fetch(req, srv) {
    const url = new URL(req.url), p = url.pathname;
    if (p === '/api/balls') {
      if (req.method === 'OPTIONS') return api(req, null, 204);
      if (req.method === 'GET') return api(req, { count });
      if (req.method !== 'POST') return api(req, { error: 'method' }, 405);
      let n = 0; try { n = Math.floor(JSON.parse((await req.text()).slice(0, 200)).n); } catch {}
      if (!(n >= 1)) return api(req, { error: 'n', count }, 400);
      n = Math.min(n, PER_REQ);
      const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || srv.requestIP(req)?.address || '?';
      if (!allow(ip, n)) return api(req, { error: 'slow down', count }, 429);
      count += n; dirty = true;
      return api(req, { count });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return new Response('method not allowed', { status: 405 });
    if (p === '/pt') return Response.redirect('/pt/', 301);
    let rel; try { rel = decodeURIComponent(p).slice(1); } catch { rel = '\0'; }
    if (rel === '' || rel === 'pt/') rel += 'index.html';
    const f = PUBLIC.test(rel) ? Bun.file(join(ROOT, rel)) : null;
    if (!f || !(await f.exists())) return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain' } });
    const ext = rel.slice(rel.lastIndexOf('.') + 1);
    return new Response(f, { headers: { 'content-type': TYPES[ext] || 'application/octet-stream', 'cache-control': /^(sounds|vendor)\//.test(rel) ? 'public, max-age=86400' : 'no-cache' } });
  },
});
console.log(`crmntt site on http://${HOST}:${PORT}  (${count} balls so far)`);
