// Copies accounts from an earlier ChessIt site, one by one: when a player logs in
// here with the name and password of the old site, that site checks them and hands
// over the player's own data. Nobody's data is copied without their password.
import WebSocket from 'ws';

export function createMove(site) {
  if (!site) return null;
  const base = site.replace(/\/$/, '');
  // Opens a connection, runs `work(call)` and closes it. call() throws the server's own words.
  async function talk(work) {
    const ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws', { handshakeTimeout: 10000 }), open = new Map(); let n = 0;
    const fail = () => { for (const w of open.values()) w.no(Object.assign(new Error('offline'), { offline: true })); open.clear(); };
    try {
      await new Promise((ok, no) => { ws.once('open', ok); ws.once('error', () => no(Object.assign(new Error('offline'), { offline: true }))); });
      ws.on('error', fail); ws.on('close', fail);
      ws.on('message', m => { const r = JSON.parse(m), w = open.get(r.re); if (w) { open.delete(r.re); r.err ? w.no(new Error(r.err)) : w.ok(r.ok); } });
      const t = setTimeout(() => ws.terminate(), 15000);
      try { return await work((type, d = {}) => new Promise((ok, no) => { open.set(++n, { ok, no }); ws.send(JSON.stringify({ id: n, t: type, d })); })); } finally { clearTimeout(t); }
    } finally { ws.terminate(); }
  }
  return {
    // Does this name belong to a player of the old site? Asks without making anything:
    // a sign-up with an impossible email is refused, but first the name is checked.
    async taken(name) {
      try { return await talk(async call => { if (!(await call('hello')).emails) return false; return call('register', { name, pass: 'x'.repeat(12), email: 'x' }).then(() => false, e => /taken/.test(e.message)); }); } catch { return false; }
    },
    // The player's data, or null if the old site does not know this name and password.
    async load(name, pass) {
      try {
        return await talk(async call => {
          let l; try { l = await call('login', { name, pass }); } catch (e) { if (/Wrong/.test(e.message)) return null; throw e; }
          if (!l.me) throw new Error('First confirm your email on the old site. Then log in here again.');
          const soft = p => p.catch(e => { if (e.offline) throw e; return null; });
          const [p, learned, boards, puzzle] = await Promise.all([call('profile'), soft(call('lessons')), soft(call('boards')), soft(call('puzzle'))]), games = [];
          for (const g of p.games) {
            const o = g.replay ? await soft(call('oldGame', { at: g.at })) : null;
            games.push({ ...g, line: o ? JSON.stringify({ you: o.you, elo: o.elo, f: o.line.map(x => x.fen), l: o.line.map(x => x.last), m: o.moves }) : null });
          }
          let pic = null; if (p.me.pic) { try { const r = await fetch(`${base}/pic/${p.me.pic}`, { signal: AbortSignal.timeout(8000) }); if (r.ok) pic = Buffer.from(await r.arrayBuffer()); } catch { /* without a picture then */ } }
          await soft(call('logout')); return { me: p.me, games, learned: learned?.learned || [], boards: boards?.boards || [], puzzle, pic };
        });
      } catch (e) { if (e.offline) throw new Error('The old site does not answer, so your old account cannot be copied now. Try again later.'); throw e; }
    },
  };
}
