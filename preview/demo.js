// Runs the real game rules (server/core.js) inside the page, so ChessIt can be
// tried without a server. Accounts are kept in this browser only, and there are
// no other players.
import { createCore } from '../server/core.js';

// Drift's account already exists. Only a salted, slow hash is stored here.
const DRIFT = '__DRIFT_HASH__';
const KEY = 'chessit.preview';
let T; try { T = JSON.parse(localStorage.getItem(KEY)); } catch { /* start fresh */ }
T ||= { users: [], boards: [], games: [], sessions: {}, n: 0 }; T.tours = {};
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(T)); } catch { /* private window */ } };
const find = id => T.users.find(u => u.id === id);
const store = {
  user: id => { const u = find(id); return u && { ...u }; }, userByName: n => store.user(T.users.find(u => u.name.toLowerCase() === n.toLowerCase())?.id),
  addUser(name, pass, owner = 0) { T.users.push({ id: ++T.n, name, pass, owner, banned: 0, elo: 500, peak: 500, streak: 0, best: 0, wins: 0, losses: 0, draws: 0, cups: 0, board: 'classic', pieces: 'classic' }); return T.n; },
  setUser: (id, o) => Object.assign(find(id), o), banned: () => [], top: () => T.users.filter(u => u.wins + u.losses + u.draws).sort((a, b) => b.elo - a.elo),
  delUser: id => { T.users = T.users.filter(u => u.id !== id); T.boards = T.boards.filter(b => b.uid !== id); T.games = T.games.filter(g => g.uid !== id); },
  addSession: (t, uid) => { T.sessions[t] = uid; }, session: t => T.sessions[t], delSession: t => { delete T.sessions[t]; }, delSessions: uid => { for (const t in T.sessions) if (T.sessions[t] === uid) delete T.sessions[t]; },
  async delPic() {}, teachers: () => [], tagged: () => [], clubs: () => [], club: () => undefined, members: () => [], posts: () => Object.values(T.posts || {}), savePost: (uid, p) => { (T.posts ||= {})[p.id] = { ...p, uid }; }, delPost: (uid, id) => { delete (T.posts || {})[id]; }, boards: uid => T.boards.filter(b => b.uid === uid), addBoard: (uid, name, fen) => T.boards.unshift({ id: ++T.n, uid, name, fen }), delBoard: (uid, id) => { T.boards = T.boards.filter(b => b.id !== id); },
  addGame: (uid, g) => T.games.unshift({ uid, ...g }), games: uid => T.games.filter(g => g.uid === uid).slice(0, 15),
  learned: uid => (T.learned ||= {})[uid] || [], learn: (uid, id) => { const l = ((T.learned ||= {})[uid] ||= []); if (!l.includes(id)) l.push(id); },
  tour: id => (T.tours[id] ||= { id, done: 0 }), openTours: () => [], lastTours: () => [], tourTable: () => [],
};
const worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }), jobs = new Map(); let j = 0;
worker.onmessage = e => { jobs.get(e.data.id)(e.data.ok); jobs.delete(e.data.id); };
const run = job => new Promise(r => { jobs.set(++j, r); worker.postMessage({ id: j, ...job }); });
const engines = { bot: (fen, elo, avoid) => run({ fn: 'bot', fen, elo, avoid }), analyse: (fen, opt) => run({ fn: 'analyse', fen, opt }) };

const hex = b => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function slow(pass, salt) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', iterations: 600000, salt: Uint8Array.from(salt.match(/../g), x => parseInt(x, 16)) }, k, 256));
}
const rnd = n => hex(crypto.getRandomValues(new Uint8Array(n)));
const hash = async p => { const s = rnd(16); return s + ':' + await slow(p, s); };
const verify = async (p, h) => { const [s, k] = (h || '00:x').split(':'); return await slow(p, s) === k; };

const core = createCore({ store, engines, hash, verify, token: () => rnd(24) });
if (!store.userByName('Drift')) store.addUser('Drift', DRIFT, 1);
setInterval(() => { core.tick(); }, 250); setInterval(save, 1000); addEventListener('pagehide', save);

const ONLINE = ['queue', 'host', 'join', 'joinTour'];
let n = 0; const wait = new Map();
const conn = { send: m => { save(); if (m.re !== undefined) { const w = wait.get(m.re); wait.delete(m.re); m.err ? w[1](new Error(m.err)) : w[0](m.ok); } else net.on(m); } };
const net = window.CHESSIT_NET = {
  on() {},
  call(t, d) {
    if (ONLINE.includes(t)) return Promise.reject(new Error('Playing other people needs the real server. This preview has bots only.'));
    return new Promise((res, rej) => { const id = ++n; wait.set(id, [res, rej]); core.handle(conn, { id, t, d: structuredClone(d) }); });
  },
  start() { net.on({ t: 'up' }); },
};
window.CHESSIT_ICON = 'public/icons/icon-512.png';
