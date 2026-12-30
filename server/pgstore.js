// Accounts in Postgres, for hosts without a permanent disk (Netlify).
// Everything is kept in memory so the game can read it at once; every change is
// written to the database within a moment. Same functions as store.js.
import crypto from 'node:crypto';

const DAY = 864e5, NEW = { owner: 0, banned: 0, elo: 500, peak: 500, streak: 0, best: 0, wins: 0, losses: 0, draws: 0, cups: 0, board: 'classic', pieces: 'classic', email: null, verified: 0, pic: null };
const sha = t => crypto.createHash('sha256').update(t).digest('hex'); // only a hash of a login token is stored

export async function openPgStore(pool, { delay = 250 } = {}) {
  const users = new Map(), byName = new Map(), sessions = new Map(), tours = new Map(), clubs = new Map();
  const dirty = new Map(); let timer = null, busy = Promise.resolve();
  const putUser = (id, name, data) => { const u = { ...data, id: Number(id), name }; users.set(u.id, u); byName.set(name.toLowerCase(), u.id); return u; };
  const dropUser = id => { const u = users.get(id); if (u) { users.delete(id); byName.delete(u.name.toLowerCase()); } for (const [t, s] of sessions) if (s.uid === id) sessions.delete(t); for (const t of tours.values()) delete t.players[id]; };

  await pool.query('DELETE FROM sessions WHERE created < $1', [Date.now() - 90 * DAY]);
  for (const r of (await pool.query('SELECT id,name,data FROM users')).rows) putUser(r.id, r.name, r.data);
  for (const r of (await pool.query('SELECT token,uid,created FROM sessions')).rows) sessions.set(r.token, { uid: Number(r.uid), created: Number(r.created) });
  for (const r of (await pool.query('SELECT id,data FROM tours')).rows) tours.set(r.id, r.data);
  for (const r of (await pool.query('SELECT id,data FROM clubs')).rows) clubs.set(r.id, r.data);

  async function write(kind, id) {
    if (kind === 'user') {
      const u = users.get(id);
      if (!u) return pool.query('DELETE FROM users WHERE id=$1', [id]);
      const { id: _, name, ...data } = u;
      return pool.query('INSERT INTO users(id,name,data) VALUES($1,$2,$3) ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data', [id, name, JSON.stringify(data)]);
    }
    if (kind === 'session') {
      const s = sessions.get(id);
      return s ? pool.query('INSERT INTO sessions(token,uid,created) VALUES($1,$2,$3) ON CONFLICT DO NOTHING', [id, s.uid, s.created]) : pool.query('DELETE FROM sessions WHERE token=$1', [id]);
    }
    if (kind === 'club') return clubs.has(id) ? pool.query('INSERT INTO clubs(id,data) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data', [id, JSON.stringify(clubs.get(id))]) : pool.query('DELETE FROM clubs WHERE id=$1', [id]);
    return pool.query('INSERT INTO tours(id,data) VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET data=EXCLUDED.data', [id, JSON.stringify(tours.get(id))]);
  }
  function flush() {
    clearTimeout(timer); timer = null;
    return busy = busy.then(async () => {
      const list = [...dirty.values()]; dirty.clear();
      list.sort((a, b) => (a[0] === 'user' ? 0 : 1) - (b[0] === 'user' ? 0 : 1)); // sessions point at users
      for (const [kind, id, tries] of list) {
        try { await write(kind, id); } catch (e) { console.error('database:', e.message); if (tries < 5 && !dirty.has(kind + id)) { dirty.set(kind + id, [kind, id, tries + 1]); timer ||= setTimeout(flush, 2000); } }
      }
    });
  }
  const touch = (kind, id) => { dirty.set(kind + id, [kind, id, 0]); timer ||= setTimeout(flush, delay); };
  const edit = id => { touch('user', id); return users.get(id); };
  const tour = id => { if (!tours.has(id)) { tours.set(id, { id, done: 0, winner: null, players: {} }); touch('tour', id); } return tours.get(id); };
  const pub = u => { if (!u) return undefined; const { boards, games, learned, posts, ...x } = u; return { ...x }; };

  return {
    // While a new version starts, the old one may still be saving. So read an
    // account again from the database when somebody logs in.
    async refresh({ name, token, email, id: uid }) {
      if (uid !== undefined) { if (Number.isSafeInteger(uid) && !dirty.has('user' + uid)) { const { rows: [r] } = await pool.query('SELECT id,name,data FROM users WHERE id=$1', [uid]); if (r) putUser(uid, r.name, r.data); } return; }
      const t = token && sha(token);
      const { rows } = t ? await pool.query('SELECT u.id,u.name,u.data,s.created FROM sessions s JOIN users u ON u.id=s.uid WHERE s.token=$1', [t]) : email ? await pool.query("SELECT id,name,data FROM users WHERE data->>'email'=$1", [email]) : await pool.query('SELECT id,name,data FROM users WHERE LOWER(name)=LOWER($1)', [name]);
      const r = rows[0]; if (!r) return;
      const id = Number(r.id);
      if (!dirty.has('user' + id)) putUser(id, r.name, r.data);
      if (t && !dirty.has('session' + t)) sessions.set(t, { uid: id, created: Number(r.created) });
    },
    user: id => pub(users.get(id)),
    userByName: n => pub(users.get(byName.get(n.toLowerCase()))),
    userByEmail: e => pub([...users.values()].find(u => u.email === e)),
    addUser(name, pass, owner = 0) { const id = crypto.randomInt(1, 2 ** 47); putUser(id, name, { ...NEW, pass, owner, created: Date.now(), boards: [], games: [], learned: [] }); touch('user', id); return id; },
    setUser(id, o) { Object.assign(edit(id), o); },
    delUser(id) { dropUser(id); touch('user', id); },
    banned: () => [...users.values()].filter(u => u.banned).map(({ id, name, bannedby }) => ({ id, name, by: bannedby || null })),
    mods: () => [...users.values()].filter(u => u.mod).map(({ id, name }) => ({ id, name })),
    top: () => [...users.values()].filter(u => !u.banned && u.wins + u.losses + u.draws).sort((a, b) => b.elo - a.elo).slice(0, 20).map(({ name, elo, streak, cups, pic, mod, owner, hidetag }) => ({ name, elo, streak, cups, pic, mod: hidetag ? 0 : mod || 0, own: hidetag ? 0 : owner })),
    // One picture per player. The id is random and changes with every upload.
    async setPic(uid, mime, data) {
      const id = crypto.randomBytes(12).toString('hex'); await flush(); // the account itself must be saved first
      await pool.query('INSERT INTO pics(id,uid,mime,data) VALUES($1,$2,$3,$4) ON CONFLICT(uid) DO UPDATE SET id=EXCLUDED.id,mime=EXCLUDED.mime,data=EXCLUDED.data', [id, uid, mime, data]);
      if (users.has(uid)) edit(uid).pic = id;
    },
    async delPic(uid) { if (users.has(uid)) edit(uid).pic = null; await pool.query('DELETE FROM pics WHERE uid=$1', [uid]); },
    pic: async id => (await pool.query('SELECT mime,data FROM pics WHERE id=$1', [id])).rows[0],
    addSession(t, uid) { sessions.set(sha(t), { uid, created: Date.now() }); touch('session', sha(t)); },
    session(t) { const s = sessions.get(sha(t)); return s && s.created > Date.now() - 90 * DAY ? s.uid : undefined; },
    delSession(t) { if (t && sessions.delete(sha(t))) touch('session', sha(t)); },
    delSessions(uid) { for (const [t, s] of sessions) if (s.uid === uid) { sessions.delete(t); touch('session', t); } },
    boards: uid => users.get(uid).boards.map(b => ({ ...b })),
    addBoard(uid, name, fen) { edit(uid).boards.unshift({ id: Date.now() * 10 + crypto.randomInt(10), name, fen }); },
    delBoard(uid, id) { const u = edit(uid); u.boards = u.boards.filter(b => b.id !== id); },
    addGame(uid, g) { const u = edit(uid); u.games = [{ opp: g.opp, oppElo: g.oppElo, kind: g.kind, result: g.result, delta: g.delta, at: g.at || Date.now(), line: g.line }, ...u.games].slice(0, 15); },
    games: uid => users.get(uid).games,
    clubs: () => [...clubs.values()], club: id => clubs.get(id),
    saveClub(c) { clubs.set(c.id, { ...c }); touch('club', c.id); },
    delClub(id) { for (const u of users.values()) if (u.club === id) edit(u.id).club = null; clubs.delete(id); touch('club', id); },
    members: id => [...users.values()].filter(u => u.club === id && !u.banned).map(pub),
    tagged: () => [...users.values()].filter(u => u.label || u.cheater).map(pub),
    teachers: () => [...users.values()].filter(u => u.coach && !u.banned).map(pub),
    posts: () => [...users.values()].flatMap(u => (u.posts || []).map(p => ({ ...p, uid: u.id }))),
    savePost(uid, p) { const u = edit(uid), { uid: _, ...x } = p; u.posts = [...(u.posts || []).filter(o => o.id !== p.id), x]; },
    delPost(uid, id) { const u = edit(uid); u.posts = (u.posts || []).filter(o => o.id !== id); },
    learned: uid => users.get(uid).learned,
    learn(uid, id) { const u = users.get(uid); if (!u.learned.includes(id)) edit(uid).learned.push(id); },
    tour,
    openTours: () => [...tours.values()].filter(t => !t.done).map(t => t.id),
    endTour(id, winner) { Object.assign(tour(id), { done: 1, winner }); touch('tour', id); },
    lastTours: () => [...tours.values()].filter(t => t.done).sort((a, b) => (a.id < b.id ? 1 : -1)).slice(0, 6).map(({ id, winner }) => ({ id, winner })),
    joinTour(tid, uid) { (tour(tid).players[uid] ||= { score: 0, wins: 0, games: 0 }).out = 0; touch('tour', tid); },
    leaveTour(tid, uid) { const t = tours.get(tid); if (!t?.players[uid]) return; if (t.players[uid].games) t.players[uid].out = 1; else delete t.players[uid]; touch('tour', tid); },
    tourScore(tid, uid, pts, win) { const p = tour(tid).players[uid]; if (p) { p.score += pts; p.wins += win; p.games++; touch('tour', tid); } },
    tourTable: tid => Object.entries(tours.get(tid)?.players || {}).map(([uid, p]) => { const u = users.get(+uid); return u && !u.banned && { uid: +uid, ...p, name: u.name, elo: u.elo, mod: u.hidetag ? 0 : u.mod || 0, own: u.hidetag ? 0 : u.owner }; }).filter(Boolean).sort((a, b) => b.score - a.score || b.wins - a.wins || a.games - b.games || a.elo - b.elo || a.uid - b.uid),
    flush, async close() { await flush(); if (dirty.size) await flush(); },
  };
}
