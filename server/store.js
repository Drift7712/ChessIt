// Everything that must survive a restart. SQLite, built into Node.
import { DatabaseSync } from 'node:sqlite';
import crypto from 'node:crypto';

export function openStore(file) {
  const db = new DatabaseSync(file);
  db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
  CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, name TEXT UNIQUE COLLATE NOCASE NOT NULL, pass TEXT NOT NULL, owner INTEGER DEFAULT 0, banned INTEGER DEFAULT 0,
    elo INTEGER DEFAULT 500, peak INTEGER DEFAULT 500, streak INTEGER DEFAULT 0, best INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, losses INTEGER DEFAULT 0, draws INTEGER DEFAULT 0, cups INTEGER DEFAULT 0,
    board TEXT DEFAULT 'classic', pieces TEXT DEFAULT 'classic', created INTEGER);
  CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, uid INTEGER REFERENCES users(id) ON DELETE CASCADE, created INTEGER);
  CREATE TABLE IF NOT EXISTS boards(id INTEGER PRIMARY KEY, uid INTEGER REFERENCES users(id) ON DELETE CASCADE, name TEXT, fen TEXT);
  CREATE TABLE IF NOT EXISTS games(id INTEGER PRIMARY KEY, uid INTEGER REFERENCES users(id) ON DELETE CASCADE, opp TEXT, oppElo INTEGER, kind TEXT, result TEXT, delta INTEGER, at INTEGER);
  CREATE INDEX IF NOT EXISTS games_uid ON games(uid, id);
  CREATE TABLE IF NOT EXISTS pics(id TEXT PRIMARY KEY, uid INTEGER UNIQUE REFERENCES users(id) ON DELETE CASCADE, mime TEXT, data BLOB);
  CREATE TABLE IF NOT EXISTS clubs(id TEXT PRIMARY KEY, data TEXT);
  CREATE TABLE IF NOT EXISTS posts(id TEXT PRIMARY KEY, uid INTEGER REFERENCES users(id) ON DELETE CASCADE, data TEXT);
  CREATE TABLE IF NOT EXISTS learned(uid INTEGER REFERENCES users(id) ON DELETE CASCADE, lesson TEXT, PRIMARY KEY(uid, lesson));
  CREATE TABLE IF NOT EXISTS tours(id TEXT PRIMARY KEY, done INTEGER DEFAULT 0, winner TEXT);
  CREATE TABLE IF NOT EXISTS tour_players(tid TEXT, uid INTEGER REFERENCES users(id) ON DELETE CASCADE, score INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, games INTEGER DEFAULT 0, PRIMARY KEY(tid, uid));`);
  // Columns added later; older files do not have them yet.
  for (const [t, c] of [['users', 'email TEXT'], ['users', 'verified INTEGER DEFAULT 0'], ['users', 'pic TEXT'], ['users', 'pday TEXT'], ['users', 'pstreak INTEGER DEFAULT 0'], ['users', 'nocheat INTEGER DEFAULT 0'], ['users', 'safe TEXT'], ['users', 'mod INTEGER DEFAULT 0'], ['users', 'bannedby TEXT'], ['users', 'coach TEXT'], ['users', 'hidetag INTEGER DEFAULT 0'], ['users', 'moved INTEGER DEFAULT 0'], ['users', 'teach TEXT'], ['users', 'stars TEXT'], ['users', 'taught TEXT'], ['users', 'chats TEXT'], ['users', 'gptday TEXT'], ['users', 'gptn INTEGER DEFAULT 0'], ['users', 'club TEXT'], ['users', 'hideclub INTEGER DEFAULT 0'], ['users', 'label TEXT'], ['users', 'cheater INTEGER DEFAULT 0'], ['users', 'logins TEXT'], ['users', 'devs TEXT'], ['users', 'here INTEGER DEFAULT 0'], ['users', 'tiny INTEGER DEFAULT 0'], ['games', 'line TEXT'], ['tour_players', 'out INTEGER DEFAULT 0']]) {
    if (!db.prepare(`SELECT 1 FROM pragma_table_info('${t}') WHERE name=?`).get(c.split(' ')[0])) db.exec(`ALTER TABLE ${t} ADD COLUMN ${c}`);
  }
  const cache = {};
  const q = s => cache[s] ||= db.prepare(s);
  const COLS = ['pass', 'owner', 'banned', 'elo', 'peak', 'streak', 'best', 'wins', 'losses', 'draws', 'cups', 'board', 'pieces', 'email', 'verified', 'pic', 'pday', 'pstreak', 'nocheat', 'safe', 'tiny', 'mod', 'bannedby', 'coach', 'hidetag', 'moved', 'teach', 'stars', 'taught', 'chats', 'gptday', 'gptn', 'club', 'hideclub', 'label', 'cheater', 'logins', 'devs', 'here'];
  return {
    user: id => q('SELECT * FROM users WHERE id=?').get(id),
    userByName: n => q('SELECT * FROM users WHERE name=?').get(n),
    userByEmail: e => q('SELECT * FROM users WHERE email=?').get(e),
    addUser: (name, pass, owner = 0) => Number(q('INSERT INTO users(name,pass,owner,created) VALUES(?,?,?,?)').run(name, pass, owner, Date.now()).lastInsertRowid),
    setUser(id, o) { const k = Object.keys(o); if (!k.every(x => COLS.includes(x))) throw new Error('bad column'); q(`UPDATE users SET ${k.map(x => x + '=?').join(',')} WHERE id=?`).run(...Object.values(o), id); },
    delUser: id => q('DELETE FROM users WHERE id=?').run(id),
    banned: () => q('SELECT id,name,bannedby AS by FROM users WHERE banned=1 ORDER BY name').all(),
    mods: () => q('SELECT id,name FROM users WHERE mod=1 ORDER BY name').all(),
    top: () => q('SELECT name,elo,streak,cups,pic,mod*(1-hidetag) AS mod,owner*(1-hidetag) AS own FROM users WHERE banned=0 AND wins+losses+draws>0 ORDER BY elo DESC LIMIT 20').all(),
    // One picture per player. The id is random and changes with every upload.
    async setPic(uid, mime, data) { const id = crypto.randomBytes(12).toString('hex'); q('DELETE FROM pics WHERE uid=?').run(uid); q('INSERT INTO pics VALUES(?,?,?,?)').run(id, uid, mime, data); q('UPDATE users SET pic=? WHERE id=?').run(id, uid); },
    async delPic(uid) { q('DELETE FROM pics WHERE uid=?').run(uid); q('UPDATE users SET pic=NULL WHERE id=?').run(uid); },
    pic: async id => q('SELECT mime,data FROM pics WHERE id=?').get(id),
    addSession: (token, uid) => q('INSERT INTO sessions VALUES(?,?,?)').run(token, uid, Date.now()),
    session: t => q('SELECT uid FROM sessions WHERE token=? AND created>?').get(t, Date.now() - 90 * 864e5)?.uid,
    delSession: t => q('DELETE FROM sessions WHERE token=?').run(t),
    delSessions: uid => q('DELETE FROM sessions WHERE uid=?').run(uid),
    boards: uid => q('SELECT id,name,fen FROM boards WHERE uid=? ORDER BY id DESC').all(uid),
    addBoard: (uid, name, fen) => q('INSERT INTO boards(uid,name,fen) VALUES(?,?,?)').run(uid, name, fen),
    delBoard: (uid, id) => q('DELETE FROM boards WHERE uid=? AND id=?').run(uid, id),
    addGame: (uid, g) => q('INSERT INTO games(uid,opp,oppElo,kind,result,delta,at,line) VALUES(?,?,?,?,?,?,?,?)').run(uid, g.opp, g.oppElo, g.kind, g.result, g.delta, g.at || Date.now(), g.line),
    games: uid => q('SELECT opp,oppElo,kind,result,delta,at,line FROM games WHERE uid=? ORDER BY id DESC LIMIT 15').all(uid),
    // Gambits and tricks of players: { id, name, idea, kind, side, line, at, flags }.
    // Clubs: { id, name, tag, about, owner, at }. Members carry the id in users.club.
    clubs: () => q('SELECT data FROM clubs').all().map(r => JSON.parse(r.data)),
    club(id) { const r = id && q('SELECT data FROM clubs WHERE id=?').get(id); return r ? JSON.parse(r.data) : undefined; },
    saveClub: c => q('INSERT INTO clubs VALUES(?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(c.id, JSON.stringify(c)),
    delClub(id) { q('UPDATE users SET club=NULL WHERE club=?').run(id); q('DELETE FROM clubs WHERE id=?').run(id); },
    members: id => q('SELECT * FROM users WHERE club=? AND banned=0').all(id),
    tagged: () => q('SELECT * FROM users WHERE label IS NOT NULL OR cheater=1 ORDER BY name').all(),
    teachers: () => q('SELECT * FROM users WHERE coach IS NOT NULL AND banned=0').all(),
    posts: () => q('SELECT uid,data FROM posts').all().map(r => ({ ...JSON.parse(r.data), uid: r.uid })),
    savePost(uid, p) { q('INSERT INTO posts VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data').run(p.id, uid, JSON.stringify(p)); },
    delPost: (uid, id) => q('DELETE FROM posts WHERE id=? AND uid=?').run(id, uid),
    learned: uid => q('SELECT lesson FROM learned WHERE uid=?').all(uid).map(r => r.lesson),
    learn: (uid, id) => q('INSERT OR IGNORE INTO learned VALUES(?,?)').run(uid, id),
    tour(id) { q('INSERT OR IGNORE INTO tours(id) VALUES(?)').run(id); return q('SELECT * FROM tours WHERE id=?').get(id); },
    openTours: () => q('SELECT id FROM tours WHERE done=0').all().map(r => r.id),
    endTour: (id, winner) => q('UPDATE tours SET done=1,winner=? WHERE id=?').run(winner, id),
    lastTours: () => q('SELECT id,winner FROM tours WHERE done=1 ORDER BY id DESC LIMIT 6').all(),
    joinTour: (tid, uid) => q('INSERT INTO tour_players(tid,uid) VALUES(?,?) ON CONFLICT DO UPDATE SET out=0').run(tid, uid),
    // Somebody who already played keeps their points but gets no new games.
    leaveTour(tid, uid) { q('UPDATE tour_players SET out=1 WHERE tid=? AND uid=?').run(tid, uid); q('DELETE FROM tour_players WHERE tid=? AND uid=? AND games=0').run(tid, uid); },
    tourScore: (tid, uid, pts, win) => q('UPDATE tour_players SET score=score+?,wins=wins+?,games=games+1 WHERE tid=? AND uid=?').run(pts, win, tid, uid),
    tourTable: tid => q('SELECT p.uid,p.score,p.wins,p.games,p.out,u.name,u.elo,u.mod*(1-u.hidetag) AS mod,u.owner*(1-u.hidetag) AS own FROM tour_players p JOIN users u ON u.id=p.uid WHERE p.tid=? AND u.banned=0 ORDER BY p.score DESC,p.wins DESC,p.games ASC,u.elo ASC,p.uid').all(tid),
    close: () => db.close(),
  };
}
