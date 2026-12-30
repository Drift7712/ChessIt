import test from 'node:test';
import assert from 'node:assert/strict';
import { createCore } from '../server/core.js';
import { openStore } from '../server/store.js';
import { openPgStore } from '../server/pgstore.js';
import { OPENINGS } from '../public/js/openings.js';
import { explain } from '../public/js/explain.js';
import { checkPicture } from '../server/picture.js';
import { PUZZLES } from '../server/puzzles.js';
import { pack, unpack } from '../public/js/voice.js';
import { CHEATS } from '../server/cheats.js';
import { analyse, botMove } from '../public/js/engine.js';
import { Position, START, uci } from '../public/js/chess.js';

// TEST_STORE=pg runs the same tests on the Netlify store (see pgstore.test.js).
let MEM = null;
if (process.env.TEST_STORE === 'pg') { const pool = { query: async () => ({ rows: [] }) }, made = []; for (let i = 0; i < 60; i++) made.push(await openPgStore(pool, { delay: 5 })); MEM = () => made.pop(); }

const flush = () => new Promise(r => setTimeout(r, 5));
function setup(t0 = Date.UTC(2026, 5, 10, 6), mail = null, gpt = null) {
  const w = { t: t0 }; let k = 0;
  w.store = MEM ? MEM() : openStore(':memory:');
  w.core = createCore({
    store: w.store, mail, gpt, now: () => w.t, botDelay: 0, tour: { tz: 'Europe/Brussels', hours: [14, 19] },
    hash: async p => 'h' + p, verify: async (p, h) => h === 'h' + p, token: () => 'tok' + ++k,
    engines: { bot: async (f, e, a) => botMove(f, e, a), analyse: async (f, o) => analyse(f, { ...o, ms: 20 }) },
  });
  w.conn = () => {
    const c = { got: [], n: 0, send: m => c.got.push(m) };
    c.call = async (t, d) => { const id = ++c.n; await w.core.handle(c, { id, t, d }); const r = c.got.findLast(m => m.re === id); if (r.err) throw new Error(r.err); return r.ok; };
    c.g = () => c.got.findLast(m => m.t === 'game'); c.me = () => c.got.findLast(m => m.t === 'me')?.me;
    c.move = m => c.call('move', { game: c.g().id, m });
    c.cheat = (id, ...sq) => c.call('cheat', { game: c.g().id, id, sq });
    return c;
  };
  w.user = async name => { const c = w.conn(); if (name === 'Drift') { await w.core.seedOwner('test-owner-pw'); await c.call('login', { name, pass: 'test-owner-pw' }); } else await c.call('register', { name, pass: 'password1' }); return c; };
  w.match = async (a, b, o = {}) => { const { code } = await a.call('host', { time: '5+0', color: 'w', ...o }); await b.call('join', { code: code.toLowerCase() }); };
  return w;
}

test('accounts', async () => {
  const w = setup(), a = await w.user('Ann'), b = w.conn();
  await assert.rejects(b.call('register', { name: 'ann', pass: 'password1' }), /taken/);
  await assert.rejects(b.call('register', { name: 'DRIFT', pass: 'password1' }), /taken/);
  await assert.rejects(b.call('login', { name: 'Ann', pass: 'nope' }), /Wrong/);
  await assert.rejects(b.call('login', { name: 'Drift', pass: 'x' }), /Wrong/);
  await assert.rejects(b.call('profile'), /log in/);
  await assert.rejects(b.call('constructor'), /Unknown/);
  const r = await b.call('login', { name: 'Ann', pass: 'password1' });
  assert.equal(r.cheats, undefined);
  assert.equal((await w.conn().call('resume', { token: r.token })).me.name, 'Ann');
  await assert.rejects(a.call('deleteAccount', { pass: 'bad' }), /Wrong/);
  await a.call('deleteAccount', { pass: 'password1' });
  await assert.rejects(w.conn().call('login', { name: 'Ann', pass: 'password1' }), /Wrong/);
});

test('online match changes ELO and streak of both players', async () => {
  const w = setup(), a = await w.user('Ann'), b = await w.user('Bob');
  await a.call('queue', { time: '3+2' }); await b.call('queue', { time: '3+2' }); w.core.tick();
  const [x, y] = a.g().you === 'w' ? [a, b] : [b, a];
  await assert.rejects(y.move('e7e5'), /not your turn/);
  await assert.rejects(x.move('e2e5'), /not possible/);
  for (const [c, m] of [[x, 'f2f3'], [y, 'e7e5'], [x, 'g2g4'], [y, 'd8h4']]) await c.move(m);
  assert.equal(y.g().over.result, 'win'); assert.equal(y.g().over.why, 'checkmate');
  assert.equal(y.me().elo, 520); assert.equal(y.me().streak, 1); assert.equal(x.me().elo, 480); assert.equal(x.me().streak, 0);
});

test('clock and leaving', async () => {
  const w = setup(), a = await w.user('Ann'), b = await w.user('Bob');
  await w.match(a, b); w.t += 301e3; w.core.tick();
  assert.equal(b.g().over.result, 'win'); assert.match(b.g().over.why, /time/);
  await w.match(a, b, { time: 'none' }); w.core.close(b); w.t += 61e3; w.core.tick();
  assert.equal(a.g().over.result, 'win'); assert.match(a.g().over.why, /left/);
});

test('custom boards do not count for ELO', async () => {
  const w = setup(), a = await w.user('Ann'), b = await w.user('Bob');
  const fen = 'rnbqkbnr/pppppppp/8/8/8/3P4/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  await a.call('saveBoard', { name: 'Extra pawn', fen }); assert.equal((await a.call('boards')).boards[0].fen, fen);
  await assert.rejects(a.call('saveBoard', { name: 'x', fen: '8/8/8/8/8/8/8/8 w - - 0 1' }), /king/);
  await w.match(a, b, { fen }); assert.equal(b.g().fen, fen);
  await b.call('resign', { game: b.g().id });
  assert.equal(a.g().over.result, 'win'); assert.equal(a.me().elo, 500); assert.equal(a.me().streak, 0);
});

test('bot game plays to an answer', async () => {
  const w = setup(), a = await w.user('Ann');
  await a.call('bot', { id: 1, color: 'b' });
  for (let i = 0; i < 50 && !a.g().legal.length; i++) await flush();
  assert.equal(a.g().moves.length, 1); assert.equal(a.g().players.w.elo, 100);
  await a.call('resign', { game: a.g().id }); assert.ok(a.me().elo < 500);
});

test('Drift: ELO rules, and the opponent never sees cheats', async () => {
  const w = setup(), d = await w.user('Drift'), b = await w.user('Bob');
  w.store.setUser(w.store.userByName('Bob').id, { streak: 4 });
  await w.match(d, b);
  await assert.rejects(b.cheat('win'), /Unknown request/);
  await d.cheat('shield', 'e2'); await d.cheat('frz', 'e7'); await d.cheat('best'); await d.cheat('dbl');
  await d.cheat('sq', 'e4');
  const seen = JSON.stringify(b.got);
  for (const word of ['cheat', 'shield', 'frozen', '"x"', 'extra', 'owner":true', 'arrows']) assert.ok(!seen.includes(word), word);
  await d.cheat('win');
  assert.doesNotMatch(b.g().over.why, /drift|cheat|power/i);
  // A game against Drift counts for both...
  const elo = c => w.store.userByName(c === d ? 'Drift' : 'Bob');
  assert.equal(elo(b).elo, 480); assert.equal(elo(b).streak, 0); assert.equal(elo(b).losses, 1); assert.equal(elo(d).elo, 520); assert.equal(elo(d).streak, 1);
  // ...unless one of the switches is on. They stay on for the next game.
  const play = async (...ids) => { await w.match(d, b); for (const i of ids) await d.cheat(i); const before = [elo(d), elo(b)]; await d.cheat('win'); const now = [elo(d), elo(b)]; return now.map((x, i) => x.elo !== before[i].elo || x.streak !== before[i].streak || x.losses !== before[i].losses); };
  assert.deepEqual(await play('keepopp'), [true, false]); assert.equal(b.g().over.counted, false);
  assert.deepEqual(await play(), [true, false]);
  assert.deepEqual(await play('keepboth'), [false, false]);
  assert.deepEqual(await play('keepme'), [false, true]);
  assert.deepEqual(await play('keepme'), [true, true]); // tapped again: off
  assert.ok(!JSON.stringify(b.got).includes('keep'));
  // With the cheats switched off it is a normal game.
  await play('keepopp'); await d.call('cheats', { on: false }); await w.match(d, b); const old = elo(b).elo; await b.call('resign', { game: b.g().id }); assert.ok(elo(b).elo < old);
});

test('Drift: turn cheats', async () => {
  const w = setup(), d = await w.user('Drift'), b = await w.user('Bob');
  await w.match(d, b, { time: 'none' });
  await d.cheat('dbl'); await d.move('e2e4'); assert.equal(d.g().turn, 'w'); await d.move('d2d4'); assert.equal(d.g().turn, 'b');
  await d.cheat('frzp'); assert.ok(b.g().legal.every(m => !m.includes('7') || 'bg'.includes(m[0]) && m[1] === '8')); 
  await d.cheat('puppet').catch(() => {}); await d.cheat('randm'); assert.equal(d.g().turn, 'w');
  await d.cheat('free'); await d.move('a1h6'); assert.match(d.g().fen, /R/); assert.equal(d.g().turn, 'b');
  await d.cheat('undo'); assert.equal(d.g().turn, 'w');
  await d.cheat('shield', 'd4');
  await d.cheat('steal', 'd8'); assert.equal(new Position(d.g().fen).b[7 * 16 + 3], 5);
  await assert.rejects(d.cheat('del', 'e8'), /king/);
  await d.cheat('leave'); assert.equal(d.g().over.result, 'none');
});

test('a pawn can become any piece, also with "move anywhere"', async () => {
  const w = setup(), d = await w.user('Drift'), b = await w.user('Bob'), fen = '7k/P7/8/8/8/8/8/K7 w - - 0 1';
  for (const [k, P] of Object.entries({ q: 'Q', r: 'R', b: 'B', n: 'N' })) {
    await w.match(d, b, { fen, time: 'none' }); await d.move('a7a8' + k); assert.equal(d.g().fen[0], P);
    if (!d.g().over) await d.cheat('leave');
    await w.match(d, b, { fen, time: 'none' }); await d.cheat('free'); await d.move('a7d8' + k); assert.equal(d.g().fen.slice(0, 2), '3' + P);
    if (!d.g().over) await d.cheat('leave');
  }
});

test('lessons: every line is legal and names a player', async () => {
  assert.ok(OPENINGS.length > 200); assert.ok(OPENINGS.some(o => o.name.includes('Alien Gambit')));
  for (const o of OPENINGS) { const p = new Position(); assert.ok(o.who && o.idea, o.id); for (const m of o.line) { const k = p.legal().find(x => uci(x) === m); assert.ok(k !== undefined, o.id + ' ' + m); assert.ok(explain(p.fen(), m), o.id); p.make(k); } }
  const w = setup(), a = await w.user('Ann');
  await a.call('learned', { id: OPENINGS[0].id }); await a.call('learned', { id: OPENINGS[0].id }); await assert.rejects(a.call('learned', { id: 'x' }), /Unknown/);
  assert.deepEqual((await a.call('lessons')).learned, [OPENINGS[0].id]);
});

test('coach game: comments, hint, take back, no ELO', async () => {
  const w = setup(), a = await w.user('Ann'), said = () => a.got.filter(m => m.t === 'coach').length;
  await a.call('coach', { id: 'rosa', color: 'w' }); assert.equal(a.g().players.b.elo, 500);
  await a.call('hint', { game: a.g().id }); assert.ok(a.got.findLast(m => m.t === 'coach').arrow);
  const n = said(); await a.move('e2e4'); for (let i = 0; i < 100 && (said() === n || a.g().moves.length < 2); i++) await flush();
  assert.ok(said() > n); assert.equal(a.g().moves.length, 2);
  await a.call('takeback', { game: a.g().id }); assert.equal(a.g().fen, START);
  await a.call('resign', { game: a.g().id }); assert.equal(a.me().elo, 500); assert.equal(a.me().losses, 0);
  await a.call('bot', { id: 35, color: 'w' }); assert.equal(a.g().players.b.elo, 3500); await assert.rejects(a.call('takeback', { game: a.g().id }), /Only a coach/);
});

test('email must be confirmed before you can play', async () => {
  const mail = { async on() { return true; }, async check(j) { return j.startsWith('ok:') ? j.slice(3) : null; } }, w = setup(undefined, mail), a = w.conn(), d = { name: 'Ann', pass: 'password1' };
  await assert.rejects(a.call('register', d), /email/); await assert.rejects(a.call('register', { ...d, email: 'x@y' }), /email/);
  const r = await a.call('register', { ...d, email: 'Ann@Example.com' });
  assert.equal(r.me, undefined); assert.equal(r.verify.email, 'ann@example.com');
  await assert.rejects(a.call('bot', { id: 1 }), /log in/);
  assert.ok((await w.conn().call('login', d)).verify); assert.ok((await w.conn().call('resume', { token: r.token })).verify);
  const b = w.conn(); await assert.rejects(b.call('confirmEmail', { jwt: 'fake' }), /does not work/); await assert.rejects(b.call('confirmEmail', { jwt: 'ok:other@example.com' }), /No ChessIt account/);
  await a.call('login', d); await b.call('confirmEmail', { jwt: 'ok:ann@example.com' }); assert.ok(a.got.some(m => m.t === 'verified'));
  assert.equal((await a.call('login', d)).me.name, 'Ann'); assert.equal((await a.call('login', { ...d, name: 'ann@example.com' })).me.name, 'Ann');
  await assert.rejects(w.conn().call('register', { ...d, name: 'Eve', email: 'ann@example.com' }), /already belongs/);
  // a wrong address can be changed; Drift confirms too
  const c = w.conn(); await c.call('register', { ...d, name: 'Bob', email: 'typo@example.com' }); assert.equal((await c.call('setEmail', { email: 'bob@example.com' })).verify.email, 'bob@example.com');
  await w.core.seedOwner('test-owner-pw', 'boss@example.com'); const o = { name: 'Drift', pass: 'test-owner-pw' };
  assert.ok((await c.call('login', o)).verify); await assert.rejects(c.call('setEmail', { email: 'evil@example.com' }), /set by the server/);
  await c.call('confirmEmail', { jwt: 'ok:boss@example.com' }); assert.equal((await c.call('login', o)).me.owner, true);
  await w.core.seedOwner('test-owner-pw', 'boss@example.com'); assert.equal((await c.call('login', o)).me.owner, true);
});

test('leaving a tournament while it runs', async () => {
  const w = setup(), a = await w.user('Ann'), b = await w.user('Bob'), id = (await a.call('tours')).tours[0].id;
  await a.call('joinTour', { id }); await b.call('joinTour', { id }); w.t = (await a.call('tours')).tours[0].start + 1000; w.core.tick();
  assert.equal(a.g().tid, id); await a.call('leaveTour', { id });
  assert.equal(b.g().over.result, 'win'); assert.equal(a.g().over.tour, false); assert.equal(b.g().over.tour, true);
  w.t += 10000; w.core.tick(); assert.ok(a.g().over); // no new game
  let t = (await a.call('tours')).tours[0]; assert.equal(t.joined, false); assert.equal(t.left, true); assert.equal(t.table.length, 2);
  await a.call('joinTour', { id }); w.t += 3000; w.core.tick(); assert.ok(!a.g().over);
});

test('profile pictures', async () => {
  const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.from([10, 0, 10, 0, 0, 0, 0, 0])]);
  assert.equal(checkPicture(gif), 'image/gif'); assert.throws(() => checkPicture(Buffer.from('<svg onload=alert(1)>'.padEnd(50))), /photo, PNG or GIF/);
  assert.throws(() => checkPicture(Buffer.concat([gif, Buffer.alloc(5.3e6)])), /5 MB/); const big = Buffer.from(gif); big.writeUInt16LE(9000, 6); assert.throws(() => checkPicture(big), /too wide/);
  const w = setup(), d = await w.user('Drift'), b = w.conn(), r = await b.call('register', { name: 'Bob', pass: 'password1' });
  assert.equal(await w.core.setPic('nope', 'image/gif', gif), false); await w.match(d, b);
  if (process.env.TEST_STORE !== 'pg') {
    assert.equal(await w.core.setPic(r.token, 'image/gif', gif), true); const id = b.me().pic; assert.ok(id); assert.equal(d.g().players.b.pic, id); assert.equal((await w.store.pic(id)).mime, 'image/gif');
    await d.cheat('nopic'); assert.equal(b.me().pic, null); assert.equal(d.g().players.b.pic, null); assert.equal(await w.store.pic(id), undefined);
  }
});

test('watching games', async () => {
  const w = setup(), a = await w.user('Annabel'), b = await w.user('Bob'), c = await w.user('Cleo'), d = await w.user('Drift');
  const up = n => w.store.setUser(w.store.userByName(n).id, { elo: 2100 });
  await a.call('queue', { time: '5+0' }); await b.call('queue', { time: '5+0' }); w.core.tick();
  let l = await c.call('watchList', { q: 'nnab' }); assert.equal(l.top.length, 0); assert.equal(l.found.length, 1);
  await c.call('watch', { id: l.found[0].id }); const seen = () => c.got.findLast(m => m.t === 'watch'); assert.equal(seen().viewers, 1); assert.equal(seen().legal, undefined);
  const x = a.g().you === 'w' ? a : b; await x.move('e2e4'); assert.equal(seen().moves[0], 'e4');
  await assert.rejects(c.call('move', { game: seen().id, m: 'e7e5' }), /over/); await assert.rejects(a.call('watch', { id: seen().id }), /Finish/);
  await x.call('resign', { game: x.g().id }); assert.equal(seen().over.result, 'b');
  up('Annabel'); up('Bob'); await a.call('queue', { time: '5+0' }); await b.call('queue', { time: '5+0' }); w.core.tick();
  assert.equal((await c.call('watchList', {})).top.length, 1); await c.call('watchList', { q: 'cleo' }).then(r => assert.match(r.note, /not playing/));
  await a.call('resign', { game: a.g().id });
  await w.match(d, a); l = await c.call('watchList', { q: 'annabel' }); assert.equal(l.found.length, 0); assert.match(l.note, /private/); await d.cheat('leave');
  await d.call('queue', { time: '5+0' }); up('Drift'); await a.call('queue', { time: '5+0' }); w.core.tick();
  c.got.length = 0; await c.call('watch', { id: d.g().id }); await d.cheat('shield', d.g().you === 'w' ? 'a2' : 'a7'); await d.cheat('win');
  for (const word of ['shield', 'frozen', '"x"', 'cheat', 'Drift"}']) assert.ok(!JSON.stringify(c.got).includes(word), word); assert.equal(seen().over.why, 'the game has ended');
});

test('puzzle of the day', async () => {
  for (const p of PUZZLES) { const q = new Position(p.fen); for (const m of p.m) q.make(q.legal().find(k => uci(k) === m)); assert.ok(p.m.length % 2 && p.m.length > 2, p.fen); if (p.goal !== 'win') assert.ok(!q.legal().length && q.inCheck(), p.fen); }
  const w = setup(), a = await w.user('Ann'), solve = async () => { const p = await a.call('puzzle'), sol = PUZZLES.find(x => x.fen === p.fen).m.filter((_, i) => i % 2 === 0), mine = []; let r; for (const m of sol) { mine.push(m); r = await a.call('puzzleTry', { day: p.day, moves: mine }); assert.ok(r.ok); if (r.done) break; } return r; };
  const p = await a.call('puzzle'); assert.equal(p.m, undefined); assert.equal(p.solved, false);
  const bad = new Position(p.fen).legal().map(uci).find(m => { const s = PUZZLES.find(x => x.fen === p.fen).m[0]; if (m === s) return false; const q = new Position(p.fen); q.make(q.legal().find(k => uci(k) === m)); return q.legal().length; });
  assert.deepEqual(await a.call('puzzleTry', { day: p.day, moves: [bad] }), { ok: false }); await assert.rejects(a.call('puzzleTry', { day: p.day, moves: ['a1a1'] }), /not possible/);
  assert.equal((await solve()).streak, 1); assert.equal((await solve()).streak, 1); w.t += 864e5; assert.equal((await solve()).streak, 2);
  w.t += 864e5; await a.call('puzzleHint', { day: (await a.call('puzzle')).day, n: 0, full: true }); assert.equal((await solve()).streak, 0);
  w.t += 3 * 864e5; assert.equal((await a.call('puzzle')).streak, 0); assert.equal((await solve()).streak, 1); assert.equal(a.me(), undefined);
});

test('Drift can switch the cheats off and on, also during a game', async () => {
  const w = setup(), d = await w.user('Drift'), b = await w.user('Bob');
  await d.call('cheats', { on: false }); assert.equal(d.me().cheats, false);
  await w.match(d, b, { time: 'none' }); assert.equal(d.g().x, undefined); await assert.rejects(d.cheat('win'), /Unknown/);
  await d.call('cheats', { on: true }); assert.ok(d.g().x); await d.cheat('shield', 'e2'); await d.cheat('dbl');
  await d.call('cheats', { on: false }); assert.equal(d.g().x, undefined); await d.move('e2e4'); assert.equal(d.g().turn, 'b'); // running powers stop too
  await d.call('cheats', { on: true }); assert.deepEqual(d.g().x.shield, []); await assert.rejects(b.call('cheats', { on: true }), /Unknown/);
  const seen = JSON.stringify(b.got); for (const x of ['cheat', 'shield', '"x"']) assert.ok(!seen.includes(x), x);
});

test('looking back and replaying old games', async () => {
  const w = setup(), a = await w.user('Ann'), d = await w.user('Drift'), c = await w.user('Cleo'), b = await w.user('Bob');
  await a.call('queue', { time: '5+0' }); await b.call('queue', { time: '5+0' }); w.core.tick(); const [x, y] = a.g().you === 'w' ? [a, b] : [b, a];
  await x.move('e2e4'); await y.move('e7e5'); await assert.rejects(c.call('line', { id: a.g().id }), /over/);
  await c.call('watch', { id: a.g().id }); const l = (await c.call('line', { id: a.g().id })).line; assert.equal(l.length, 3); assert.equal(l[0].fen, START); assert.deepEqual(l[1].last, ['e2', 'e4']);
  await x.call('resign', { game: x.g().id });
  const g = (await a.call('profile')).games[0]; assert.equal(g.replay, true); assert.equal(g.line, undefined);
  const o = await a.call('oldGame', { at: g.at }); assert.deepEqual(o.moves, ['e4', 'e5']); assert.deepEqual(o.line, l); assert.equal(o.you, a.g().you); await assert.rejects(c.call('oldGame', { at: g.at }), /not saved/);
  await w.match(d, b, { time: 'none' }); await d.move('e2e4'); await b.move('a7a6'); await d.cheat('sq', 'e5'); await d.cheat('free'); await d.move('a1h6'); await d.cheat('win');
  const p = await b.call('oldGame', { at: (await b.call('profile')).games[0].at }); assert.equal(p.line.length, p.moves.length + 1); assert.match(p.line.at(-1).fen, /R/); assert.ok(!/cheat|odd|shield/.test(JSON.stringify(p)));
});

test('the small button is only for Drift', async () => {
  const w = setup(), d = await w.user('Drift'), b = await w.user('Bob'); await w.match(d, b);
  await d.cheat('tiny'); assert.equal(d.me().tiny, true); assert.equal(d.g().x.tiny, true);
  await d.call('cheats', { on: false }); assert.equal(d.me().tiny, true); assert.equal(d.g().x, undefined); await d.call('cheats', { on: true });
  await d.cheat('tiny'); assert.equal(d.me().tiny, false); await d.cheat('win'); assert.equal(b.me().tiny, undefined); assert.ok(!JSON.stringify(b.got).includes('tiny'));
});

test('moderators', async () => {
  const w = setup(), d = await w.user('Drift'), m = await w.user('Mia'), b = await w.user('Bob'), n = await w.user('Nino');
  await assert.rejects(m.call('moderate', { game: 1, act: 'ban' }), /Unknown/);
  await w.match(d, b); const byName = (id, name) => d.call('cheat', { game: d.g().id, id, name });
  await assert.rejects(byName('mod', ''), /Type a name/); await assert.rejects(byName('mod', 'nobody'), /no player/); await assert.rejects(byName('mod', 'Drift'), /owner/); await assert.rejects(byName('unmod', 'Mia'), /not a moderator/);
  assert.match((await byName('mod', 'mia')).text, /Mia is a moderator/); await assert.rejects(byName('mod', 'Mia'), /already/); assert.equal(w.store.userByName('Bob').mod || 0, 0); assert.equal(b.g().players.w.own, true); assert.equal(b.g().players.b.own, false);
  for (const x of [m, b]) await assert.rejects(x.call('makeMod', { name: 'Bob' }), /Unknown/); await d.cheat('leave'); await w.match(d, m); assert.ok(m.got.some(x => x.t === 'mod' && x.on)); assert.equal(m.me().mod, true); assert.equal(d.g().players.b.mod, true); assert.equal(m.g().x, undefined);
  await assert.rejects(m.cheat('win'), /Unknown/); await assert.rejects(m.call('moderate', { game: m.g().id, act: 'ban' }), /cannot/); await assert.rejects(m.call('unmod', { id: 1 }), /Unknown/); await d.cheat('leave');
  const elo = x => w.store.userByName(x).elo, old = elo('Mia');
  await w.match(m, b); await m.call('moderate', { game: m.g().id, act: 'kick' }); assert.ok(b.got.some(x => x.t === 'kicked')); assert.equal(m.g().over.result, 'none'); assert.equal(elo('Mia'), old); assert.equal(elo('Bob'), 500);
  await w.match(m, b); await m.call('moderate', { game: m.g().id, act: 'ban' }); await assert.rejects(w.conn().call('login', { name: 'Bob', pass: 'password1' }), /banned/);
  const p = await d.call('profile'); assert.equal(p.banned[0].by, 'Mia'); assert.equal(p.mods[0].name, 'Mia'); assert.equal((await n.call('profile')).mods, undefined);
  await d.call('makeMod', { name: 'Nino' }); await w.match(m, n); await assert.rejects(m.call('moderate', { game: m.g().id, act: 'kick' }), /cannot/); await m.call('resign', { game: m.g().id });
  await d.call('unmod', { id: p.mods[0].id }); assert.equal(m.me().mod, false); assert.equal((await d.call('profile')).mods.length, 1);
});

test('lessons with a real coach', async () => {
  const w = setup(), c = await w.user('Carla'), s = await w.user('Sam'), o = await w.user('Otto'), L = x => x.got.findLast(m => m.t === 'lesson');
  await assert.rejects(c.call('coachMe', { on: true, topics: ['call me at 123'] }), /at least one/); await c.call('coachMe', { on: true, topics: ['Tactics', 'x'] });
  const l = await s.call('coaches'); assert.deepEqual(l.list[0].topics, ['Tactics']); assert.equal((await c.call('coaches')).list.length, 0);
  await s.call('askCoach', { name: 'Carla' }); assert.equal(c.got.findLast(m => m.t === 'ask').from.name, 'Sam'); await assert.rejects(o.call('askCoach', { name: 'Carla' }), /Somebody else/); await assert.rejects(o.call('answerAsk', { name: 'Sam', yes: true }), /gone/);
  await c.call('answerAsk', { name: 'Sam', yes: false }); assert.match(s.got.findLast(m => m.t === 'askEnd').why, /no time/);
  await s.call('askCoach', { name: 'Carla' }); w.t += 61e3; w.core.tick(); assert.match(s.got.findLast(m => m.t === 'askEnd').why, /did not answer/);
  await s.call('askCoach', { name: 'Carla' }); await c.call('answerAsk', { name: 'Sam', yes: true }); assert.equal(L(s).role, 'student'); assert.equal(L(s).friends, false);
  await assert.rejects(s.call('lessonMove', { m: 'e2e4' }), /Wait/); await c.call('lessonMove', { m: 'e2e4' }); await c.call('lessonMay', { on: true }); await s.call('lessonMove', { m: 'e7e5' }); assert.deepEqual(L(c).moves, ['e4', 'e5']);
  await c.call('lessonDraw', { arrows: ['g1f3'] }); assert.deepEqual(L(s).arrows, ['g1f3']); await assert.rejects(c.call('lessonDraw', { arrows: ['<b>'] }), /arrow/); await assert.rejects(s.call('lessonBack'), /Only the coach/); await c.call('lessonBack'); assert.equal(L(s).moves.length, 1);
  await s.call('lessonSay', { i: 0 }); assert.equal(L(c).said.text, 'Hello!'); await assert.rejects(s.call('lessonSay', { i: 'my number' }), /Unknown/);
  await assert.rejects(s.call('signal', { data: 1 }), /with a code/); await assert.rejects(s.call('bot', { id: 1 }), /End your lesson/); await assert.rejects(o.call('lessonMove', { m: 'e2e4' }), /over/);
  await c.call('lessonText', { text: "Look at the knight, it's attacked! Play Nxf7+ or O-O :)".replace(' :)', '') }); assert.match(L(s).said.text, /Nxf7/); await s.call('lessonText', { text: 'Ik snap het niet, waarom Qh5?' });
  for (const bad of ['call me at 0471 12 34 56', 'what is your snapchat', 'where do you live', 'how old are you', 'my.site.com', 'w h a t s a p p', '4 7 1 2 3 4', 'four seven one two three', 'my name is Tom', 'send a photo', 'come to my house']) { await assert.rejects(s.call('lessonText', { text: bad }), /Not sent/, bad); }
  await s.call('lessonEnd'); assert.ok(c.got.some(m => m.t === 'lessonEnd'));
  const { code } = await c.call('lessonHost'); await o.call('lessonJoin', { code: code.toLowerCase() }); assert.equal(L(o).friends, true); await assert.rejects(o.call('voice', { a: 'AAAA' }), /Unknown/); await o.call('lessonMic', { on: true }); assert.equal(L(c).mic.student, true); await o.call('voice', { a: 'AAAA' }); assert.equal(c.got.findLast(m => m.t === 'voice').a, 'AAAA'); assert.ok(!s.got.some(m => m.t === 'voice')); await assert.rejects(o.call('voice', { a: 'A'.repeat(5000) }), /Unknown/);
  await o.call('signal', { data: { hi: 1 } }); assert.deepEqual(c.got.findLast(m => m.t === 'signal').data, { hi: 1 }); assert.ok(!s.got.some(m => m.t === 'signal'));
  await c.call('lessonText', { text: '  Watch the   <b>knight</b> ' }); assert.equal(L(o).chat.at(-1).text, 'Watch the <b>knight</b>'); await assert.rejects(c.call('lessonText', { text: '  ' }), /Type something/); await c.call('lessonText', { text: 'x'.repeat(999) }); assert.equal(L(o).said.text.length, 300);
  w.core.close(o); w.t += 61e3; w.core.tick(); assert.match(c.got.findLast(m => m.t === 'lessonEnd').why, /left/);
});

test('the menu of moderators while they coach', async () => {
  const w = setup(), d = await w.user('Drift'), m = await w.user('Mia'), s = await w.user('Sam'), n = await w.user('Nino'), L = x => x.got.findLast(q => q.t === 'lesson');
  const start = async (a, b) => { const { code } = await a.call('lessonHost'); await b.call('lessonJoin', { code }); };
  await start(m, s); assert.equal((await m.call('lessonPowers')).cheats, null); await assert.rejects(m.call('lessonCheat', { id: 'best' }), /Unknown/); await d.call('makeMod', { name: 'Mia' });
  const list = (await m.call('lessonPowers')).cheats; assert.ok(list.length > 25); assert.ok(!list.some(c => ['win', 'ban', 'e500', 'mod', 'tiny', 'free'].includes(c.id))); assert.equal((await s.call('lessonPowers')).cheats, null); await assert.rejects(s.call('lessonCheat', { id: 'best' }), /Only the coach/);
  s.got.length = 0; assert.equal((await m.call('lessonCheat', { id: 'best' })).arrows.length, 1); assert.equal(s.got.length, 0); // a hint is only for the coach
  await m.call('lessonCheat', { id: 'sq', sq: ['e4'] }); assert.match(L(s).fen, /4Q3/); await assert.rejects(m.call('lessonCheat', { id: 'del', sq: ['e8'] }), /king/); await assert.rejects(m.call('lessonCheat', { id: 'win' }), /Unknown/); await m.call('lessonBack'); assert.equal(L(s).fen, START);
  for (const c of list.filter(c => !c.need)) { await m.call('lessonBoard', {}); try { await m.call('lessonCheat', { id: c.id }); } catch (e) { assert.doesNotMatch(e.message, /went wrong|undefined/, c.id); } assert.match(L(s).fen.split(' ')[0], /K/); assert.match(L(s).fen.split(' ')[0], /k/); }
  await m.call('lessonModerate', { act: 'kick' }); assert.ok(s.got.some(x => x.t === 'lessonEnd')); await start(m, d); await assert.rejects(m.call('lessonModerate', { act: 'ban' }), /cannot/); await m.call('lessonEnd');
  await start(d, n); assert.ok((await d.call('lessonPowers')).cheats); await d.call('cheats', { on: false }); assert.equal((await d.call('lessonPowers')).cheats, null);
});

test('voice survives packing', () => {
  const f = Float32Array.from({ length: 1600 }, (_, i) => .5 * Math.sin(i / 16000 * 2 * Math.PI * 300)), st = { p: 0, i: 0 }; pack(f, st); const b = pack(f, st), g = unpack(b); assert.equal(b.length, 803);
  let err = 0, all = 0; f.forEach((x, i) => { err += (x - g[i]) ** 2; all += x * x; }); assert.ok(err / all < .01, 'noise ' + err / all);
});

test('hiding the title', async () => {
  const w = setup(), d = await w.user('Drift'), m = await w.user('Mia'), b = await w.user('Bob'), top = async n => (await b.call('profile')).top.find(u => u.name === n);
  await assert.rejects(b.call('hideTag', { on: true }), /Unknown/); await d.call('makeMod', { name: 'Mia' });
  await w.match(d, m); await d.call('resign', { game: d.g().id }); assert.ok((await top('Drift')).own); assert.ok((await top('Mia')).mod);
  await w.match(d, m); await d.call('hideTag', { on: true }); await m.call('hideTag', { on: true });
  assert.equal(m.g().players.w.own, false); assert.equal(d.g().players.b.mod, false); assert.equal(m.g().players.b.mod, false); assert.ok(!(await top('Drift')).own); assert.ok(!(await top('Mia')).mod); await d.cheat('leave');
  await w.match(m, b); assert.equal(b.g().players.w.mod, false); await m.call('moderate', { game: m.g().id, act: 'kick' }); // the powers stay
  await m.call('hideTag', { on: false }); assert.ok((await top('Mia')).mod);
});

test('moderators have the cheat menu in games', async () => {
  const w = setup(), d = await w.user('Drift'), m = await w.user('Mia'), n = await w.user('Nino'), b = await w.user('Bob'), elo = x => w.store.userByName(x).elo;
  await w.match(m, b); assert.equal(m.g().x, undefined); await assert.rejects(m.cheat('sq', 'e4'), /Unknown/);
  await d.call('makeMod', { name: 'Mia' }); assert.ok(m.g().x); const menu = m.got.findLast(x => x.t === 'mod').cheats; assert.ok(menu.length > 70); assert.ok(!menu.some(c => ['mod', 'unmod'].includes(c.id))); // in the middle of a game
  await m.cheat('sq', 'e4'); assert.match(b.g().fen, /4Q3/); assert.equal(b.g().x, undefined); await assert.rejects(b.cheat('best'), /Unknown/);
  for (const id of ['mod', 'unmod']) await assert.rejects(m.call('cheat', { game: m.g().id, id, name: 'Bob' }), /Unknown/);
  await m.cheat('shield', 'e4'); await d.call('unmod', { id: w.store.userByName('Mia').id }); assert.equal(m.g().x, undefined); await assert.rejects(m.cheat('win'), /Unknown/); assert.equal(m.got.findLast(x => x.t === 'mod').cheats, undefined);
  await d.call('makeMod', { name: 'Mia' }); assert.deepEqual(m.g().x.shield, []); await m.cheat('win'); assert.equal(m.g().over.result, 'win'); assert.equal(elo('Bob'), 480); assert.doesNotMatch(b.g().over.why, /cheat|moderator/i);
  await w.match(m, b); await m.call('cheats', { on: false }); assert.equal(m.g().x, undefined); await m.call('cheats', { on: true }); await m.cheat('keepopp'); await m.cheat('win'); assert.equal(elo('Bob'), 480);
  await w.match(m, d); assert.equal(m.g().x, undefined); assert.ok(d.g().x); await assert.rejects(m.cheat('ban'), /Unknown/); await d.cheat('leave'); // never against Drift
  await d.call('makeMod', { name: 'Nino' }); await w.match(m, n); assert.equal(m.g().x, undefined); assert.equal(n.g().x, undefined); await m.call('resign', { game: m.g().id });
  const old = elo('Mia'); await w.match(m, b); await m.cheat('ban'); assert.equal(elo('Mia'), old); assert.equal((await d.call('profile')).banned[0].by, 'Mia');
  const l = await w.conn().call('login', { name: 'Mia', pass: 'password1' }); assert.equal(l.cheats.length, menu.length);
});

test('gambits made by players', async () => {
  const w = setup(), d = await w.user('Drift'), a = await w.user('Ann'), b = await w.user('Bob'), m = await w.user('Mia'), x = { name: 'Rocket Gambit', idea: 'Give the f pawn and attack the king.', kind: 'Gambit', side: 'w', line: ['e2e4', 'e7e5', 'f2f4', 'e5f4'] };
  for (const [bad, why] of [[{ name: 'x' }, /name/], [{ name: '<b>hi</b>' }, /name/], [{ idea: 'short' }, /idea/], [{ line: ['e2e4'] }, /3 moves/], [{ line: ['e2e4', 'e2e4', 'a1a1'] }, /not possible/], [{ kind: 'Virus' }, /Unknown/], [{ idea: 'Add me on discord please' }, /links/], [{ idea: 'Go to www.example.com now' }, /links/], [{ idea: 'Call 0471 123456 for more' }, /numbers/], [{ name: 'Sh1t Gambit' }, /friendly/]]) await assert.rejects(a.call('addPost', { ...x, ...bad }), why);
  const { id } = await a.call('addPost', x); let l = (await b.call('posts')).list; assert.equal(l[0].by.name, 'Ann'); assert.deepEqual(l[0].line, x.line); assert.equal(l[0].mine, false); assert.equal(l[0].flags, undefined);
  await assert.rejects(b.call('delPost', { id }), /cannot/); await b.call('flagPost', { id }); await b.call('flagPost', { id }); assert.equal((await d.call('posts')).list[0].flags, 1);
  for (const n of ['Cas', 'Dee']) await (await w.user(n)).call('flagPost', { id }); assert.equal((await b.call('posts')).list.length, 0); assert.equal((await a.call('posts')).list.length, 1); assert.equal((await d.call('posts')).list[0].flags, 3);
  await d.call('flagPost', { id }); assert.equal((await b.call('posts')).list.length, 1); await d.call('makeMod', { name: 'Mia' }); await m.call('delPost', { id }); assert.equal((await a.call('posts')).list.length, 0);
  const own = (await d.call('addPost', x)).id; await assert.rejects(m.call('delPost', { id: own }), /cannot/); for (let i = 0; i < 8; i++) await a.call('addPost', x); await assert.rejects(a.call('addPost', x), /today/);
});

test('teacher pages, stars and chats', async () => {
  const w = setup(), d = await w.user('Drift'), t = await w.user('Tess'), s = await w.user('Sam'), o = await w.user('Otto'), T = { name: 'Tess' };
  for (const bio of ['mail me tess@example.com', 'x'.repeat(301)]) await assert.rejects(t.call('coachMe', { on: true, topics: ['Tactics'], bio }), /links|letters/);
  await t.call('coachMe', { on: true, topics: ['Tactics'], bio: 'I explain slowly.', days: ['Mon', 'Sun', 'Never'], parts: ['Evening'] }); await t.call('teacherPost', { text: 'This week: forks!' }); await assert.rejects(s.call('teacherPost', { text: 'hello' }), /coach first/);
  let p = await s.call('teacher', T); assert.deepEqual([p.bio, p.days, p.parts, p.news[0].text, p.stars, p.canRate, p.online], ['I explain slowly.', ['Mon', 'Sun'], ['Evening'], 'This week: forks!', null, false, true]); assert.equal(p.chats, undefined); assert.equal(p.email, undefined);
  await assert.rejects(s.call('rateTeacher', { ...T, stars: 5 }), /lesson with this teacher/); await assert.rejects(t.call('rateTeacher', { ...T, stars: 5 }), /lesson/);
  const lesson = async ms => { await s.call('askCoach', T); await t.call('answerAsk', { name: 'Sam', yes: true }); await t.call('lessonMove', { m: 'e2e4' }); w.t += ms; await s.call('lessonEnd'); };
  await lesson(5000); assert.equal((await s.call('teacher', T)).canRate, false); await lesson(90e3); await s.call('rateTeacher', { ...T, stars: 4 }); await s.call('rateTeacher', { ...T, stars: 5 }); await assert.rejects(s.call('rateTeacher', { ...T, stars: 50 }), /1 to 5/); p = await s.call('teacher', T); assert.deepEqual([p.stars, p.votes, p.given], [5, 1, 5]);
  await assert.rejects(t.call('chatSay', { name: 'Otto', text: 'hello' }), /Only a student/); await assert.rejects(s.call('chatSay', { name: 'Otto', text: 'hello' }), /only chat with teachers/); await s.call('chatSay', { ...T, text: 'Hello, can you teach me the fork?' }); assert.equal(t.got.findLast(m => m.t === 'dm').from, 'Sam'); await assert.rejects(s.call('chatSay', { ...T, text: 'what is your address' }), /Not sent/);
  assert.equal((await t.call('coaches')).chats[0].fresh, true); assert.equal((await t.call('chat', { name: 'Sam' })).log[0].mine, false); assert.equal((await t.call('coaches')).chats[0].fresh, false); await t.call('chatSay', { name: 'Sam', text: 'Yes, tomorrow is not possible, but now is good' }).catch(e => assert.match(e.message, /tomorrow/)); await t.call('chatSay', { name: 'Sam', text: 'Yes, now is good' }); assert.equal((await s.call('chat', T)).log.length, 2); assert.equal((await o.call('chat', T)).log.length, 0); assert.equal((await o.call('coaches')).chats.length, 0);
  await s.call('chatStop', T); await assert.rejects(t.call('chatSay', { name: 'Sam', text: 'hello' }), /stopped/);
  for (const n of ['Ace', 'Bea', 'Cid']) await (await w.user(n)).call('flagTeacher', T); assert.equal((await s.call('coaches')).list.length, 0); assert.equal((await d.call('coaches')).list.length, 1); await d.call('flagTeacher', T); assert.equal((await s.call('coaches')).list.length, 1);
  await assert.rejects(s.call('clearTeacher', T), /cannot/); await d.call('clearTeacher', T); assert.equal((await s.call('coaches')).list.length, 0);
});

test('clubs', async () => {
  const w = setup(), d = await w.user('Drift'), a = await w.user('Ann'), b = await w.user('Bob'), c = await w.user('Cas'), set = (n, elo) => w.store.setUser(w.store.userByName(n).id, { elo }), F = { name: 'The Flying Knights', tag: 'fly', about: 'We love attacks.' };
  for (const [x, why] of [[{ tag: 'F' }, /tag/], [{ tag: 'MOD' }, /another tag/], [{ name: '<i>' }, /name/], [{ about: 'join www.x.com' }, /links/], [{ name: 'Shit club' }, /friendly/]]) await assert.rejects(a.call('makeClub', { ...F, ...x }), why);
  const { id } = await a.call('makeClub', F); assert.equal(a.me().club, 'FLY'); await assert.rejects(b.call('makeClub', { ...F, name: 'Other' }), /tag is taken/); await assert.rejects(a.call('makeClub', { name: 'Two', tag: 'TWO' }), /Leave/);
  set('Ann', 700); set('Bob', 900); await b.call('joinClub', { id }); const p = (await b.call('clubs')).mine; assert.deepEqual([p.count, p.elo, p.leader, p.tag, p.lead], [2, 800, 'Ann', 'FLY', false]);
  await c.call('makeClub', { name: 'Solo', tag: 'SOLO' }); assert.deepEqual((await d.call('clubs')).list.map(x => x.tag), ['FLY', 'SOLO']); assert.equal((await d.call('clubs', { q: 'sol' })).list.length, 1);
  await w.match(a, c); assert.equal(c.g().players.w.club, 'FLY'); assert.equal(a.g().players.b.club, 'SOLO'); await a.call('hideClub', { on: true }); assert.equal(c.g().players.w.club, null); assert.equal(a.me().club, null); assert.equal(a.me().inClub, true); await a.call('resign', { game: a.g().id }); assert.equal((await d.call('profile')).top.find(x => x.name === 'Cas').club, 'SOLO');
  await assert.rejects(b.call('kickClub', { name: 'Ann' }), /leader/); await assert.rejects(b.call('closeClub', { id }), /leader/); await a.call('leaveClub'); assert.equal((await b.call('clubs')).mine.lead, true); await a.call('joinClub', { id }); await b.call('kickClub', { name: 'Ann' }); await assert.rejects(a.call('joinClub', { id }), /removed/);
  await b.call('leaveClub'); assert.equal((await d.call('clubs')).list.length, 1); await assert.rejects(a.call('joinClub', { id }), /exist/); await d.call('closeClub', { id: (await d.call('clubs')).list[0].id }); assert.equal(c.me().inClub, false);
});

test('special pieces', async () => {
  const to = (fen, sq) => new Position(fen).legal().map(uci).filter(m => m.startsWith(sq)).map(m => m.slice(2)).sort().join(' ');
  assert.equal(to('4k3/8/8/p7/8/2P5/1P6/G2P3K w - - 0 1', 'a1'), 'a6 e1'); assert.equal(to('4k3/8/8/p7/8/2P5/1P6/H2P3K w - - 0 1', 'a1'), 'a6 b3 c2 e1'); assert.equal(to('4k3/8/8/8/3A4/8/8/7K w - - 0 1', 'd4').split(' ').length, 35);
  assert.equal(new Position('4k3/8/8/8/8/8/4p3/G3P1K1 b - - 0 1').inCheck(), false); assert.equal(new Position('G2pk3/8/8/8/8/8/8/6K1 b - - 0 1').inCheck(), true);
  assert.equal(to('4k3/8/8/p7/p7/P7/PP6/C3K3 w - - 0 1', 'a1'), 'a4 a5 a6 a7 a8 b1 b3 c1 c2 c3 d1 d4 e5 f1 f6 g1 g7 h1 h8'); assert.equal(new Position('4k3/4p3/4p3/8/8/8/8/4C1K1 b - - 0 1').inCheck(), true); assert.equal(new Position('4k3/4p3/4p3/8/8/8/8/4A1K1 b - - 0 1').inCheck(), false);
  const w = setup(), a = await w.user('Ann'), fen = 'rgbakbhr/pppppppp/8/8/8/8/PPPPPPPP/RHBAKBGR w KQkq - 0 1'; await a.call('bot', { id: 5, fen, color: 'w' }); await a.move('b1c3'); for (let i = 0; i < 100 && a.g().moves.length < 2; i++) await flush(); assert.equal(a.g().moves[0], 'Hc3'); assert.equal(a.g().moves.length, 2); await a.call('resign', { game: a.g().id });
  const g = (await a.call('profile')).games[0], o = await a.call('oldGame', { at: g.at }); assert.equal(o.line[0].fen, fen); await a.call('saveBoard', { name: 'Zoo', fen });
});

test('ChatGPT plays its own moves', async () => {
  let answer = async ({ moves }) => moves.at(-1); const w = setup(undefined, null, { perPlayer: 2, perDay: 3, move: x => answer(x) }), a = await w.user('Ann'), b = await w.user('Bob'), play = async c => { await c.call('bot', { id: 'gpt', color: 'w' }); await c.move('e2e4'); for (let i = 0; i < 50 && c.g().moves.length < 2 && !c.g().over; i++) await flush(); };
  await play(a); assert.equal(a.g().players.b.name, 'ChatGPT'); assert.equal(a.g().moves.length, 2); assert.equal(a.g().casual, true); await a.call('resign', { game: a.g().id }); assert.equal(a.me().elo, 500); assert.equal(a.me().losses, 0); await a.call('profile');
  answer = async () => { throw new Error('down'); }; await play(a); assert.equal(a.g().over.result, 'none'); assert.match(a.g().over.why, /does not answer/); assert.equal(a.g().moves.length, 1);
  await assert.rejects(a.call('bot', { id: 'gpt', color: 'w' }), /2 times/); await assert.rejects(b.call('bot', { id: 'gpt', color: 'w', fen: '4k3/8/8/8/8/8/P7/4K3 w - - 0 1' }), /normal chess/); await play(b); await assert.rejects(b.call('bot', { id: 'gpt', color: 'w' }), /enough for today/);
  await assert.rejects(setup().user('Zed').then(z => z.call('bot', { id: 'gpt' })), /not connected/);
});

test('tags from Drift, with and without cheats', async () => {
  const w = setup(), d = await w.user('Drift'), a = await w.user('Ann'), b = await w.user('Bob'), m = await w.user('Mia');
  await w.match(d, b); const tag = (name, more) => d.call('cheat', { game: d.g().id, id: 'tagup', name, more });
  for (const [t, why] of [['12345678901', /1 to 10/], ['a b', /1 to 10/], ['MOD', /taken/], ['fuck', /friendly/]]) await assert.rejects(tag('Ann', { tag: t }), why); await assert.rejects(tag('Nobody', { tag: 'x' }), /no player/);
  await tag('ann', { tag: '★King<b>1', cheats: false }); assert.equal(a.me().tag, '★King<b>1'); assert.equal(a.me().cheats, undefined); await d.cheat('leave');
  await w.match(a, b); assert.equal(b.g().players.w.tag, '★King<b>1'); assert.equal(a.g().x, undefined); await d.call('tagPlayer', { name: 'Ann', tag: 'VIP', cheats: true }); assert.ok(a.g().x); const menu = a.got.findLast(x => x.t === 'tagged').cheats.map(c => c.id); assert.ok(menu.includes('win')); for (const id of ['kick', 'ban', 'nopic', 'mod', 'tagup']) { assert.ok(!menu.includes(id)); await assert.rejects(a.cheat(id), /Unknown/); }
  await assert.rejects(a.call('moderate', { game: a.g().id, act: 'ban' }), /Unknown/); await assert.rejects(a.call('tagPlayer', { name: 'Bob', tag: 'x' }), /Unknown/); await a.cheat('shield', 'e2'); await a.call('hideTag', { on: true }); assert.equal(b.g().players.w.tag, null);
  await d.call('tagPlayer', { name: 'Ann', tag: 'VIP', cheats: false }); assert.equal(a.g().x, undefined); await assert.rejects(a.cheat('win'), /Unknown/); assert.equal((await d.call('profile')).tagged[0].name, 'Ann'); assert.equal((await b.call('profile')).tagged, undefined); await a.call('resign', { game: a.g().id });
  await d.call('tagPlayer', { name: 'Ann', tag: '', cheats: false }); assert.equal((await d.call('profile')).tagged.length, 0); await d.call('tagPlayer', { name: 'Bob', tag: 'C', cheats: true }); await d.call('makeMod', { name: 'Mia' }); await w.match(b, m); assert.equal(b.g().x, undefined); assert.ok(m.g().x);
});

test('gambits against bots, famous bots and a cheating ChatGPT', async () => {
  const w = setup(), a = await w.user('Ann'), wait = async (n, c = a) => { for (const t = Date.now(); Date.now() - t < 6000 && c.g().moves.length < n && !c.g().over;) await flush(); }, O = OPENINGS.find(o => o.id === 'caro-kann-defense-alien-gambit');
  await a.call('bot', { id: 1, color: 'b', lesson: O.id }); for (let i = 0; i < O.key; i += 2) { await wait(i + 1); if (i + 1 < O.key) { assert.equal(a.g().plan.next, O.line[i + 1]); await a.move(O.line[i + 1]); } }
  assert.equal(a.g().fen.split(' ')[0], (() => { const p = new Position(); for (const m of O.line.slice(0, O.key)) p.make(p.legal().find(x => uci(x) === m)); return p.fen().split(' ')[0]; })()); assert.equal(a.g().plan.done, true); await a.call('resign', { game: a.g().id }); assert.equal(a.me().elo, 500); assert.equal(a.me().losses, 0);
  await a.call('bot', { id: 1, color: 'w', lesson: O.id }); await a.move('d2d4'); assert.equal(a.g().plan.on, false); await a.call('resign', { game: a.g().id }); await assert.rejects(a.call('bot', { id: 1, lesson: 'nope' }), /Unknown lesson/);
  for (const id of ['gotham', 'hikaru', 'magnus']) { await a.call('bot', { id, color: 'w' }); assert.equal(a.g().players.b.bot, id); await a.move('e2e4'); await wait(2); if (id === 'gotham') assert.equal(a.g().moves[1], 'c6'); await a.call('resign', { game: a.g().id }); } assert.equal(a.me().losses, 3);
  const ideas = ['e2e4', 'Q@e5', 'h8h4', 'e8e4', 'nonsense'], fake = { perPlayer: Infinity, perDay: Infinity, move: async ({ moves }) => moves[0], cheat: async () => ideas.shift() || 'd8d3' }, old = Math.random; const v = setup(undefined, null, fake), c = await v.user('Cas');
  Math.random = () => .01; try { await c.call('bot', { id: 'gpt', color: 'w', trick: true }); for (let i = 0; i < 7 && !c.g().over; i++) { await c.move(c.g().legal[0]); await wait(2 * i + 2, c); } } finally { Math.random = old; }
  const t = c.got.filter(x => x.t === 'trick'); assert.ok(t.length >= 2, 'tricks ' + t.length); assert.equal(t[0].move, 'Q@e5'); assert.equal(t[1].move, 'h8-h4'); if (!c.g().over) await c.call('resign', { game: c.g().id }); assert.equal(c.me().elo, 500);
  const g = (await c.call('profile')).games[0], o = await c.call('oldGame', { at: g.at }); assert.equal(o.line.length, o.moves.length + 1); for (let i = 0; i < 5; i++) { await c.call('bot', { id: 'gpt', color: 'w' }); await c.call('resign', { game: c.g().id }); }
});

test('logging in needs the email too', async () => {
  const sent = [], mail = { async on() { return true; }, async check(j) { return j.startsWith('ok:') ? j.slice(3) : null; }, async send(e) { sent.push(e); return ''; } }, w = setup(undefined, mail), d = { name: 'Ann', pass: 'password1' }, a = w.conn();
  await a.call('register', { ...d, email: 'ann@example.com' }); await a.call('confirmEmail', { jwt: 'ok:ann@example.com' }); assert.equal(sent.length, 0);
  const b = w.conn(), r = await b.call('login', d); assert.equal(r.me, undefined); assert.equal(r.token, undefined); assert.equal(r.verify.login, true); assert.equal(sent[0], 'ann@example.com'); assert.ok(!r.verify.email.includes('ann@')); await assert.rejects(b.call('bot', { id: 1 }), /log in/);
  const thief = w.conn(), th = await thief.call('login', d); // somebody else who knows the password
  assert.equal((await b.call('loginState', { lid: r.verify.lid })).waiting, true); await assert.rejects(b.call('loginState', { lid: r.verify.lid + 'x' }), /again/);
  const phone = w.conn(); assert.equal((await phone.call('confirmEmail', { jwt: 'ok:ann@example.com' })).need, 'code'); await assert.rejects(phone.call('confirmEmail', { jwt: 'ok:ann@example.com', code: '0000' }), /not right/); await assert.rejects(phone.call('confirmEmail', { jwt: 'fake', code: r.verify.code }), /does not work/);
  await phone.call('confirmEmail', { jwt: 'ok:ann@example.com', code: r.verify.code }); assert.ok(b.got.some(m => m.t === 'approved')); assert.ok(!thief.got.some(m => m.t === 'approved')); assert.equal((await thief.call('loginState', { lid: th.verify.lid })).waiting, true);
  const s = await b.call('loginState', { lid: r.verify.lid }); assert.equal(s.me.name, 'Ann'); assert.ok(s.token && s.device); await assert.rejects(w.conn().call('loginState', { lid: r.verify.lid }), /again/); assert.equal((await w.conn().call('resume', { token: s.token })).me.name, 'Ann');
  assert.equal((await w.conn().call('login', { ...d, devices: ['x', s.device] })).me.name, 'Ann'); w.t += 31 * 864e5; assert.ok((await w.conn().call('login', { ...d, devices: [s.device] })).verify);
  const e = w.conn(), f = await e.call('login', d); await w.conn().call('confirmEmail', { jwt: 'ok:ann@example.com', lid: f.verify.lid }); assert.equal((await e.call('loginState', { lid: f.verify.lid })).me.name, 'Ann'); const late = await e.call('login', d); w.t += 31 * 60e3; await assert.rejects(e.call('loginState', { lid: late.verify.lid }), /again/); await assert.rejects(w.conn().call('login', { ...d, pass: 'wrong-pass' }), /Wrong/); assert.equal(sent.length, 5);
});

test('Drift: kick and ban', async () => {
  const w = setup(), d = await w.user('Drift'), b = await w.user('Bob');
  await w.match(d, b); await d.cheat('kick'); assert.ok(b.got.some(m => m.t === 'kicked'));
  await w.match(d, b); await d.cheat('ban'); assert.ok(b.got.some(m => m.t === 'banned'));
  await assert.rejects(b.call('profile'), /log in/);
  await assert.rejects(w.conn().call('login', { name: 'Bob', pass: 'password1' }), /banned/);
  const { banned } = await d.call('profile'); assert.equal(banned.length, 1);
  await assert.rejects((await w.user('Eve')).call('unban', { id: banned[0].id }), /Unknown/);
  await d.call('unban', { id: banned[0].id }); await w.conn().call('login', { name: 'Bob', pass: 'password1' });
});

test('every cheat leaves a playable game', async () => {
  assert.ok(CHEATS.length >= 50); assert.equal(new Set(CHEATS.map(c => c.id)).size, CHEATS.length);
  const w = setup(), d = await w.user('Drift'), log = console.error; let worked = new Set(), crash = 0;
  console.error = e => { crash++; log(e); };
  for (let round = 0; round < 12; round++) for (const c of CHEATS) {
    if (['ban', 'auto', 'mod', 'unmod', 'tagup'].includes(c.id)) continue;
    const b = w.conn(); await b.call('register', { name: `p${round}_${c.id}`, pass: 'password1' });
    await w.match(d, b, { color: round % 2 ? 'w' : 'b' });
    const mv = async () => { for (const x of [d, b]) { const g = x.g(); if (!g.over && g.legal.length) { await x.move(g.legal[Math.random() * g.legal.length | 0]); return; } } };
    for (let i = 0; i < round * 5 + (round >> 1) && !d.g().over; i++) await mv();
    for (let tries = 0; tries < 8 && !d.g().over; tries++) {
      const pos = new Position(d.g().fen), me = d.g().you === 'w' ? 1 : -1, names = [];
      for (const n of [].concat(c.need || [])) { const o = []; for (let i = 0; i < 128; i++) if (!(i & 0x88)) { const p = pos.b[i] * me; if ({ own: p > 0, enemy: p < 0 && p !== -6, empty: !p, any: p }[n]) o.push('abcdefgh'[i & 7] + ((i >> 4) + 1)); } names.push(o[Math.random() * o.length | 0]); }
      try { await d.cheat(c.id, ...names); worked.add(c.id); break; } catch (e) { assert.doesNotMatch(e.message, /went wrong|undefined|not a function/, c.id); }
    }
    const f = d.g().fen; assert.match(f.split(' ')[0], /^[^K]*K[^K]*$/, c.id); assert.match(f.split(' ')[0], /^[^k]*k[^k]*$/, c.id);
    assert.doesNotMatch(f.split('/')[0] + f.split('/')[7].split(' ')[0], /p/i, c.id);
    for (let i = 0; i < 6 && !d.g().over; i++) await mv();
    if (!d.g().over) await d.call('resign', { game: d.g().id });
  }
  console.error = log; assert.equal(crash, 0);
  assert.deepEqual(CHEATS.map(c => c.id).filter(i => !worked.has(i) && !['ban', 'auto', 'mod', 'unmod', 'tagup'].includes(i)), []);
});

test('two tournaments a day, winner gets the cup', async () => {
  const w = setup(), a = await w.user('Ann'), b = await w.user('Bob');
  const { tours } = await a.call('tours'); assert.equal(tours.length, 2);
  assert.equal(new Date(tours[0].start).toISOString(), '2026-06-10T12:00:00.000Z'); // 14:00 in Brussels, summer time
  assert.equal(tours[1].start - tours[0].start, 5 * 3600e3);
  assert.equal(w.core._.slots().filter(s => s.id.startsWith('2026-06-10')).length, 2);
  await a.call('joinTour', { id: tours[0].id }); await b.call('joinTour', { id: tours[0].id });
  w.t = tours[0].start + 1000; w.core.tick();
  assert.equal(a.g().kind, 'tour'); await b.call('resign', { game: b.g().id });
  w.core.tick(); assert.ok(a.g().over); w.t += 9000; w.core.tick(); assert.ok(!a.g().over); // paired again after a short break
  assert.equal((await a.call('tours')).tours[0].table[0].score, 2);
  w.t = tours[0].end + 1; w.core.tick();
  assert.equal(a.me().cups, 1); assert.ok(a.got.some(m => m.t === 'cup' && m.won)); assert.ok(!b.got.some(m => m.t === 'cup' && m.won));
});
