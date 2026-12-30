// The web and game server, shared by every way of hosting it.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { WebSocketServer } from 'ws';
import { createCore } from './core.js';
import { createMail } from './mail.js';
import { createMove } from './move.js';
import { createChatGPT } from './chatgpt.js';
import { checkPicture } from './picture.js';

const scrypt = promisify(crypto.scrypt);
const hash = async p => { const s = crypto.randomBytes(16); return s.toString('hex') + ':' + (await scrypt(p, s, 32)).toString('hex'); };
const withoutSend = m => m && { on: m.on, check: m.check }; // LOGIN_EMAILS=false: only new players confirm their email
const DUMMY = await hash('nobody');
// An unknown user costs the same time as a wrong password.
const verify = async (p, h) => { const [s, k] = (h || DUMMY).split(':'); const ok = crypto.timingSafeEqual(await scrypt(p, Buffer.from(s, 'hex'), 32), Buffer.from(k, 'hex')); return ok && !!h; };

// `root` is the folder with the website, or null when something else serves it.
export async function createApp({ store, engines, env, root }) {
  const core = createCore({
    store, engines, hash, verify, token: () => crypto.randomBytes(32).toString('base64url'),
    tour: { tz: env.TOURNAMENT_TZ || 'Europe/Brussels', hours: (env.TOURNAMENT_HOURS || '14,19').split(',').map(Number) },
    mail: env.LOGIN_EMAILS === 'false' ? withoutSend(createMail(env.SITE_URL)) : createMail(env.SITE_URL), digest: t => crypto.createHash('sha256').update(t).digest('hex'), move: createMove(env.OLD_SITE), gpt: createChatGPT(env), checkPicture,
    cheatsInTours: env.CHEATS_IN_TOURNAMENTS !== 'false',
  });
  if (!await core.seedOwner(env.DRIFT_PASSWORD, env.DRIFT_EMAIL)) console.warn('DRIFT_PASSWORD is not set, so there is no Drift account yet.');

  const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.webmanifest': 'application/manifest+json' };
  const APPS = ['capacitor://localhost', 'https://localhost']; // our own iPhone and Android app
  async function upload(req, res) {
    const say = (code, o) => res.writeHead(code, { 'content-type': 'application/json' }).end(JSON.stringify(o));
    if (limited('pic' + addr(req), 10, 60e3)) return say(429, { err: 'Too many tries. Wait a minute.' });
    const parts = []; let n = 0;
    for await (const p of req) { n += p.length; if (n > 5.3e6) { say(413, { err: 'That file is too big. The limit is 5 MB.' }); req.destroy(); return; } parts.push(p); }
    const data = Buffer.concat(parts); let mime; try { mime = checkPicture(data); } catch (e) { return say(400, { err: e.message }); }
    return await core.setPic((req.headers.authorization || '').replace(/^Bearer /, ''), mime, data) ? say(200, { ok: {} }) : say(401, { err: 'Please log in again.' });
  }
  async function picture(id, res) {
    const p = /^[0-9a-f]{24}$/.test(id) && await store.pic(id);
    if (!p) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'content-type': p.mime, 'cache-control': 'private, max-age=86400', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'", 'cross-origin-resource-policy': 'cross-origin' }).end(Buffer.from(p.data));
  }
  const server = http.createServer((req, res) => {
    const oops = e => { console.error(e); if (!res.headersSent) res.writeHead(500); res.end(); };
    if (req.url === '/pic') {
      if (APPS.includes(req.headers.origin)) { res.setHeader('access-control-allow-origin', req.headers.origin); res.setHeader('access-control-allow-headers', 'authorization, content-type'); }
      if (req.method === 'OPTIONS') { res.writeHead(204).end(); return; }
      if (req.method === 'POST') { upload(req, res).catch(oops); return; }
    }
    if (req.method === 'GET' && req.url.startsWith('/pic/')) { picture(req.url.slice(5), res).catch(oops); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405).end(); return; }
    let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; }
    if (p === '/health') { res.end('ok'); return; }
    if (!root) { res.writeHead(404).end(); return; }
    const f = path.join(root, ['/', '/teachers', '/teachers/'].includes(p) ? 'index.html' : p);
    if (!f.startsWith(root)) { res.writeHead(404).end(); return; }
    fs.readFile(f, (e, data) => {
      if (e) { res.writeHead(404, { 'content-type': 'text/plain' }).end('Not found'); return; }
      res.writeHead(200, {
        'content-type': TYPE[path.extname(f)] || 'application/octet-stream', 'cache-control': f.endsWith('.woff2') ? 'max-age=31536000' : 'no-cache', 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      }).end(req.method === 'HEAD' ? undefined : data);
    });
  });

  // Slow down password guessing and message floods, per address.
  function addr(req) { const f = env.TRUST_PROXY === 'true' && req.headers['x-forwarded-for']; return f ? f.split(',').pop().trim() : req.socket.remoteAddress; }
  const hits = new Map();
  const limited = (key, max, ms) => { const t = Date.now(), h = hits.get(key); if (!h || h.until < t) { hits.set(key, { n: 1, until: t + ms }); return false; } return ++h.n > max; };
  setInterval(() => { const t = Date.now(); for (const [k, h] of hits) if (h.until < t) hits.delete(k); }, 60e3).unref();

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 16384 });
  wss.on('connection', (ws, req) => {
    const ip = addr(req);
    const c = { send: o => ws.readyState === 1 && ws.send(JSON.stringify(o)) };
    let n = 0, win = Date.now(); ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    ws.on('error', () => {});
    ws.on('message', raw => {
      if (Date.now() - win > 5000) { win = Date.now(); n = 0; }
      if (++n > 180) return ws.close(1008, 'slow down');
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || typeof m !== 'object') return;
      if (['login', 'register', 'setEmail', 'confirmEmail', 'resendLogin'].includes(m.t) && limited('auth' + ip, 12, 60e3)) return c.send({ re: m.id, err: 'Too many tries. Wait a minute.' });
      if ((m.t === 'join' || m.t === 'lessonJoin') && limited('join' + ip, 30, 60e3)) return c.send({ re: m.id, err: 'Too many tries. Wait a minute.' });
      core.handle(c, m);
    });
    ws.on('close', () => core.close(c));
  });
  const beat = setInterval(() => wss.clients.forEach(ws => { if (!ws.alive) return ws.terminate(); ws.alive = false; ws.ping(); }), 20e3);
  const clock = setInterval(() => { try { core.tick(); } catch (e) { console.error(e); } }, 250);

  return {
    server,
    // Stop politely: 1012 tells every browser to connect again at once.
    async stop() { core.stop(); clearInterval(beat); clearInterval(clock); for (const ws of wss.clients) ws.close(1012, 'restart'); engines.close(); await store.close(); },
  };
}
