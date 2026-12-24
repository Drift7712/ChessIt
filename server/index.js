import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { openStore } from './store.js';
import { createEngines } from './engines.js';
import { createCore } from './core.js';

const env = process.env;
const ROOT = fileURLToPath(new URL('../public/', import.meta.url));
const scrypt = promisify(crypto.scrypt);
const hash = async p => { const s = crypto.randomBytes(16); return s.toString('hex') + ':' + (await scrypt(p, s, 32)).toString('hex'); };
const DUMMY = await hash('nobody');
// An unknown user costs the same time as a wrong password.
const verify = async (p, h) => { const [s, k] = (h || DUMMY).split(':'); const ok = crypto.timingSafeEqual(await scrypt(p, Buffer.from(s, 'hex'), 32), Buffer.from(k, 'hex')); return ok && !!h; };

const db = env.DB_FILE || fileURLToPath(new URL('../data/chessit.db', import.meta.url));
fs.mkdirSync(path.dirname(db), { recursive: true });
const store = openStore(db), engines = createEngines();
const core = createCore({
  store, engines, hash, verify, token: () => crypto.randomBytes(32).toString('base64url'),
  tour: { tz: env.TOURNAMENT_TZ || 'Europe/Brussels', hours: (env.TOURNAMENT_HOURS || '14,19').split(',').map(Number) },
  cheatsInTours: env.CHEATS_IN_TOURNAMENTS !== 'false',
});
if (!await core.seedOwner(env.DRIFT_PASSWORD)) console.warn('DRIFT_PASSWORD is not set, so there is no Drift account yet.');

const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' };
const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
  let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
  if (p === '/health') { res.end('ok'); return; }
  const f = path.join(ROOT, p === '/' ? 'index.html' : p);
  if (!f.startsWith(ROOT)) { res.writeHead(404).end(); return; }
  fs.readFile(f, (e, data) => {
    if (e) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
    res.writeHead(200, {
      'content-type': TYPE[path.extname(f)] || 'application/octet-stream', 'cache-control': f.endsWith('.woff2') ? 'max-age=31536000' : 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
      'content-security-policy': "default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
    }).end(req.method === 'HEAD' ? undefined : data);
  });
});

// Slow down password guessing and message floods, per address.
const hits = new Map();
const limited = (key, max, ms) => { const t = Date.now(), h = hits.get(key); if (!h || h.until < t) { hits.set(key, { n: 1, until: t + ms }); return false; } return ++h.n > max; };
setInterval(() => { const t = Date.now(); for (const [k, h] of hits) if (h.until < t) hits.delete(k); }, 60e3).unref();

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
wss.on('connection', (ws, req) => {
  const fwd = env.TRUST_PROXY === 'true' && req.headers['x-forwarded-for'];
  const ip = fwd ? fwd.split(',').pop().trim() : req.socket.remoteAddress;
  const c = { send: o => ws.readyState === 1 && ws.send(JSON.stringify(o)) };
  let n = 0, win = Date.now(); ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', raw => {
    if (Date.now() - win > 5000) { win = Date.now(); n = 0; }
    if (++n > 80) return ws.close(1008, 'slow down');
    let m; try { m = JSON.parse(raw); } catch { return; }
    if (!m || typeof m !== 'object') return;
    if ((m.t === 'login' || m.t === 'register') && limited('auth' + ip, 12, 60e3)) return c.send({ re: m.id, err: 'Too many tries. Wait a minute.' });
    if (m.t === 'join' && limited('join' + ip, 30, 60e3)) return c.send({ re: m.id, err: 'Too many tries. Wait a minute.' });
    core.handle(c, m);
  });
  ws.on('close', () => core.close(c));
});
setInterval(() => wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }), 20e3);
setInterval(() => { try { core.tick(); } catch (e) { console.error(e); } }, 250);
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => { core.stop(); engines.close(); store.close(); process.exit(); });
const port = +env.PORT || 3000;
server.listen(port, () => console.log(`ChessIt is running: http://localhost:${port}`));
