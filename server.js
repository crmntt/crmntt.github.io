// The site's own little server: the page, and the one number everybody shares (how many balls have gone past a counter).
// bun server.js   — PORT (8740), HOST (127.0.0.1), DATA_DIR (./data)
// GitHub Pages serves the same page without this file; there the counter talks to https://carminatti.dev/api/balls.
import { join } from 'node:path';
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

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
function allow(ids, n) {      // ids: the address and the page's key; each has its own minute's allowance
  const now = Date.now();
  if (now - all.t > 60000) all = { t: now, n: 0 };
  const ss = ids.map(id => { let s = seen.get(id); if (!s || now - s.t > 60000) { s = { t: now, n: 0 }; seen.set(id, s); } return s; });
  if (all.n + n > FOR_ALL || ss.some(s => s.n + n > PER_IP)) return false;
  for (const s of ss) s.n += n;
  all.n += n; return true;
}
setInterval(() => { const now = Date.now(); for (const [k, s] of seen) if (now - s.t > 60000) seen.delete(k); }, 60000);

/* Only the site's own pages may add to the count. A browser always says which page a POST comes from (Origin), so a
   request from any other website, or a bare script, is turned away. On top of that a page has to show a key the server
   handed it a little earlier. A determined person can still imitate a browser by hand; what this buys is that the easy
   ways in (another site, a copied request, a one-line loop) no longer work, and the per-minute limits cap the rest. */
const LIVE = process.env.NODE_ENV === 'production';
const ORIGINS = LIVE ? /^https:\/\/(crmntt\.github\.io|carminatti\.dev)$/ : /^https:\/\/(crmntt\.github\.io|carminatti\.dev)$|^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const SECRET = randomBytes(32), KEY_LIFE = 12 * 3600e3;
const sign = t => createHmac('sha256', SECRET).update(t).digest('base64url').slice(0, 22);
const newKey = () => { const t = Date.now().toString(36); return t + '.' + sign(t); };
function keyOk(k) {
  if (typeof k !== 'string' || k.length > 60) return false;
  const [t, sig] = k.split('.'), at = parseInt(t, 36), want = sign(t || '');
  if (!sig || sig.length !== want.length || !timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return false;
  return Date.now() - at >= 0 && Date.now() - at < KEY_LIFE;
}
/* is this request coming from one of our own pages? */
function ours(req) {
  const o = req.headers.get('origin'); if (o) return ORIGINS.test(o);
  if (req.method !== 'GET') return false;                           // a browser never leaves Origin off a POST
  const ref = req.headers.get('referer'); let ro = ''; try { ro = new URL(ref).origin; } catch {}
  return req.headers.get('sec-fetch-site') === 'same-origin' || ORIGINS.test(ro);
}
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
      if (req.method === 'GET') return api(req, ours(req) ? { count, key: newKey() } : { count });   // anyone may read the number
      if (req.method !== 'POST') return api(req, { error: 'method' }, 405);
      if (!ours(req)) return api(req, { error: 'origin', count }, 403);
      let n = 0, k; try { const j = JSON.parse((await req.text()).slice(0, 300)); n = Math.floor(j.n); k = j.k; } catch {}
      if (!keyOk(k)) return api(req, { error: 'key', count, key: newKey() }, 403);   // stale page or restarted server: here is a fresh one
      if (!(n >= 1)) return api(req, { error: 'n', count }, 400);
      n = Math.min(n, PER_REQ);
      const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || srv.requestIP(req)?.address || '?';
      if (!allow([ip, 'key ' + k], n)) return api(req, { error: 'slow down', count }, 429);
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
