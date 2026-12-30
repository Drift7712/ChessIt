// The game itself: accounts, matches, clocks, ELO, tournaments, cheats.
// No Node APIs in here; storage, engines and hashing are passed in.
import { Position, checkFen, START, SQUARES, sqIndex, sqName, uci, mFrom, mTo, mFlag } from '../public/js/chess.js';
import { BOTS, GPT, STARS } from '../public/js/bots.js';
import { coachById } from '../public/js/coaches.js';
import { OPENINGS } from '../public/js/openings.js';
import { explain, pieceOn } from '../public/js/explain.js';
import { PHRASES, TOPICS, DAYS, PARTS } from '../public/js/phrases.js';
import { unsafe, rudeOrPrivate } from './safechat.js';
import { PUZZLES } from './puzzles.js';
import { CHEATS, CHEAT_MENU, MOD_MENU, TAG_MENU } from './cheats.js';

export const TIMES = { '3+2': [3, 2], '5+0': [5, 0], '10+0': [10, 0], none: null };
const TRICKS = .3; // how often ChatGPT cheats, when the player allows it
const OWNER = 'Drift', TOP = 2000; // both players at least this strong: a top game
const LESSONS = new Set(OPENINGS.map(o => o.id));
const TOUR_LEN = 45 * 60e3, GONE_MS = 60e3;
const CODE = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
class Oops extends Error {}
const need = (ok, msg) => { if (!ok) throw new Oops(msg); };
const side = c => (c > 0 ? 'w' : 'b');

export function createCore({ store, engines, hash, verify, token, tour = {}, botDelay = 700, cheatsInTours = true, now = Date.now, mail = null, move = null, gpt = null, digest = x => x, checkPicture = () => { throw new Error('no'); } }) {
  const conns = new Map();   // uid -> Set of connections
  const gone = new Map();    // uid -> time the last connection closed
  const games = new Map();   // id -> game
  const inGame = new Map();  // uid -> game
  const queue = new Map();   // uid -> { time, since }
  const rooms = new Map();   // code -> { uid, fen, time, color }
  const rest = new Map();    // uid -> earliest time for the next tournament game
  let gptDay = { d: '', n: 0 }; // games against ChatGPT today, for everybody together
  const lessons = new Map(); // uid -> lesson, for both people in it
  const asks = new Map();    // student uid -> { coach, at }
  const tables = new Map();  // code -> uid of the coach
  const pendings = new Set(); // connections that wait for the link of a login
  const waiting = new Set(); // connections that must confirm an email first
  const helped = new Set(); // 'player day' that asked for the answer of the puzzle
  let nextId = 1, lastPair = 0, stopped = false;
  const tz = tour.tz || 'Europe/Brussels', hours = tour.hours || [14, 19];

  const online = uid => conns.has(uid);
  const push = (uid, msg) => conns.get(uid)?.forEach(c => c.send(msg));
  const me = u => ({ name: u.name, elo: u.elo, peak: u.peak, streak: u.streak, best: u.best, wins: u.wins, losses: u.losses, draws: u.draws, cups: u.cups, board: u.board, pieces: u.pieces, owner: !!u.owner, cheats: canCheat(u) ? !u.nocheat : undefined, tiny: canCheat(u) ? !!u.tiny : undefined, hasTag: !!u.label, mod: !!u.mod, hideTag: !!u.hidetag, club: clubTag(u), tag: label(u), inClub: !!(u.club && store.club(u.club)), hideClub: !!u.hideclub, pic: u.pic || null, email: u.email || null });

  // Titles next to a name, unless that player hides them.
  const tag = (p, k) => { const u = p.bot ? null : store.user(p.uid); return !!u && !u.hidetag && !!u[k]; }, isMod = p => tag(p, 'mod'), isOwn = p => tag(p, 'owner');
  const clubTag = u => (u && u.club && !u.hideclub && store.club(u.club)?.tag) || null, clubOf = p => (p.bot ? null : clubTag(store.user(p.uid)));
  const label = u => (u && !u.hidetag && u.label) || null, labelOf = p => (p.bot ? null : label(store.user(p.uid))); // a tag that Drift gave
  const withClub = l => l.map(x => { const u = store.userByName(x.name); return { ...x, club: clubTag(u), tag: label(u) }; }); // for lists that only know names

  // ---------- games ----------
  function newGame({ kind, w, b, fen = null, time = 'none', tid = null, plan = null, book = null, trick = false }) {
    const T = TIMES[time], g = {
      id: nextId++, kind, custom: !!fen, casual: !!fen || kind === 'coach' || !!plan || [w, b].some(p => p.bot?.id === 'gpt'), start: fen || START, pos: new Position(fen || START), time, tid,
      p: { w, b }, clock: T ? { w: T[0] * 60e3, b: T[0] * 60e3 } : null, inc: T ? T[1] * 1000 : 0, at: now(),
      moves: [], last: null, line: [], ucis: [], odd: false, plan, book, trick, seen: {}, hist: [], ver: 0, offer: null, over: null,
      x: { extra: 0, free: false, auto: false, noClock: false, shield: new Set(), frozen: {}, lost: [] },
    };
    for (const s of ['w', 'b']) {
      const p = g.p[s];
      if (p.bot) continue;
      const u = store.user(p.uid);
      Object.assign(p, { name: u.name, elo: u.elo, streak: u.streak, pic: u.pic || null });
      conns.get(p.uid)?.forEach(unwatch); inGame.set(p.uid, g); queue.delete(p.uid); dropRooms(p.uid);
    }
    pickCheater(g); games.set(g.id, g);
    changed(g);
    return g;
  }
  const botSide = b => ({ bot: b, name: b.name, elo: b.elo });
  const staff = u => !!u && !!(u.owner || u.mod), canCheat = u => staff(u) || !!u?.cheater, power = u => canCheat(u) && !u.nocheat, menuOf = u => (u.owner ? CHEAT_MENU : u.mod ? MOD_MENU : u.cheater ? TAG_MENU : undefined);
  // Who has the cheat menu in this game (g.owner): Drift, or else a moderator, or else
  // somebody Drift gave cheats. Two of the same kind play a normal game.
  function pickCheater(g) {
    const rank = u => (!canCheat(u) ? 0 : u.owner ? 3 : u.mod ? 2 : 1);
    const [a, b] = ['w', 'b'].map(s => { const u = g.p[s].uid && store.user(g.p[s].uid); return { u, n: rank(u), side: s === 'w' ? 1 : -1 }; });
    const c = a.n === b.n ? null : a.n > b.n ? a : b;
    if (c) { g.owner = c.u.id; g.ownerSide = c.side; }
  }
  const cheatsOn = g => g.owner && power(store.user(g.owner)) && (cheatsInTours || g.kind !== 'tour');

  // Legal moves after shields and frozen pieces. The opponent's screen gets this
  // list, so a shielded piece simply never shows up as something to take.
  function legal(g) {
    const all = g.pos.legal(), { shield, frozen } = g.x;
    if (!g.owner || g.pos.turn === g.ownerSide || (!shield.size && !Object.keys(frozen).length)) return all;
    const ok = all.filter(m => !frozen[mFrom(m)] && !shield.has(mFlag(m) === 1 ? mTo(m) - g.pos.turn * 16 : mTo(m)));
    return ok.length ? ok : all;
  }

  function settle(g) { // charge the running clock up to now
    const t = now();
    if (g.clock && !g.over && !(g.x.noClock && g.pos.turn === g.ownerSide)) g.clock[side(g.pos.turn)] -= t - g.at;
    g.at = t;
  }

  // A book line is followed as long as everybody plays it.
  const inBook = g => !!g.book && !g.odd && g.ucis.length < g.book.length && g.ucis.every((m, i) => m === g.book[i]);
  const planView = (g, mine) => ({ name: g.plan, on: inBook(g), done: !g.odd && g.ucis.length >= g.book.length && g.book.every((m, i) => m === g.ucis[i]), next: mine && inBook(g) ? g.book[g.ucis.length] : null });
  function view(g, uid) {
    const you = g.p.w.uid === uid ? 'w' : 'b', mine = side(g.pos.turn) === you && !g.over;
    const P = p => ({ name: p.name, elo: p.elo, pic: p.pic || null, mod: isMod(p), own: isOwn(p), club: clubOf(p), tag: labelOf(p), bot: p.bot ? p.bot.id : 0, away: !p.bot && !online(p.uid) });
    const v = {
      t: 'game', id: g.id, kind: g.kind, custom: g.custom, casual: g.casual, time: g.time, tid: g.tid, plan: g.plan && planView(g, mine), you, fen: g.pos.fen(), turn: side(g.pos.turn), moves: g.moves, last: g.last, ver: g.ver,
      legal: mine ? legal(g).map(uci) : [], check: g.pos.inCheck() ? sqName(g.pos.king(g.pos.turn)) : null,
      clock: g.clock && { ...g.clock, run: g.over || (uid === g.owner && g.x.noClock && mine) ? null : side(g.pos.turn) },
      players: { w: P(g.p.w), b: P(g.p.b) }, offer: g.offer, over: g.over?.[you] || null, viewers: g.viewers?.size || 0,
    };
    if (uid === g.owner && cheatsOn(g)) { const x = g.x; v.x = { tiny: !!store.user(uid).tiny, keep: store.user(uid).safe || null, free: x.free, auto: x.auto, noClock: x.noClock, extra: x.extra, shield: [...x.shield].map(sqName), frozen: Object.keys(x.frozen).map(s => sqName(+s)) }; }
    return v;
  }
  // ---------- watching ----------
  // What somebody who is only watching sees: the board, never a hidden power.
  const isOpen = g => g.kind !== 'private' && g.kind !== 'coach' && !g.over;
  const row = g => { const P = p => ({ name: p.name, elo: p.elo, bot: p.bot ? p.bot.id : 0, pic: p.pic || null, mod: isMod(p), own: isOwn(p), club: clubOf(p), tag: labelOf(p) }); return { id: g.id, kind: g.kind, time: g.time, custom: g.custom, moves: Math.ceil(g.moves.length / 2), viewers: g.viewers?.size || 0, w: P(g.p.w), b: P(g.p.b) }; };
  const isTop = g => isOpen(g) && !g.p.w.bot && !g.p.b.bot && g.p.w.elo >= TOP && g.p.b.elo >= TOP;
  function watched(g) { const { legal: _, offer, x, casual, tid, ver, plan, ...v } = view(g, g.p.w.uid || g.p.b.uid); return { ...v, t: 'watch', you: 'w', clock: g.clock && { ...g.clock, run: g.over ? null : side(g.pos.turn) }, viewers: g.viewers?.size || 0, over: g.over ? g.end : null }; }
  function unwatch(c) { c.view?.viewers.delete(c); c.view = null; }
  const show = g => { settle(g); if (g.viewers?.size) { const v = watched(g); for (const c of g.viewers) c.send(v); } for (const s of ['w', 'b']) if (g.p[s].uid) push(g.p[s].uid, view(g, g.p[s].uid)); };

  // Called after every change of position: is it over, whose turn, wake the bot.
  function changed(g) {
    g.ver++;
    const p = g.pos, k = p.key(), moves = legal(g);
    // The board after every move, for looking back. A take-back shortens it.
    g.line.length = Math.min(g.line.length, g.moves.length); g.line[g.moves.length] = { fen: p.fen(), last: g.last };
    g.seen[k] = (g.seen[k] || 0) + 1;
    if (!moves.length) return p.inCheck() ? finish(g, -p.turn, 'checkmate') : finish(g, 0, 'stalemate');
    if (p.insufficient()) return finish(g, 0, 'not enough pieces to win');
    if (g.seen[k] >= 3) return finish(g, 0, 'same position three times');
    if (p.half >= 100) return finish(g, 0, '50 moves without progress');
    show(g);
    const cur = g.p[side(p.turn)], auto = g.x.auto && p.turn === g.ownerSide;
    if (cur.bot || auto) engineTurn(g, cur.bot ? cur.elo : 0);
  }

  async function engineTurn(g, elo) {
    const ver = g.ver, fen = g.pos.fen(), t0 = Date.now(), ok = legal(g).map(uci);
    const avoid = g.pos.legal().map(uci).filter(m => !ok.includes(m));
    let mv = null;
    if (elo && inBook(g) && ok.includes(g.book[g.ucis.length])) mv = g.book[g.ucis.length];
    else if (elo === '?') { // ChatGPT: really its own move, or no game at all
      const history = g.moves.join(' ');
      if (g.trick && g.moves.length > 3 && Math.random() < TRICKS) { try { if (trickMove(g, ver, await gpt.cheat({ fen, history }))) return; } catch (e) { console.error('chatgpt cheat:', e.message); } if (stopped || g.over || g.ver !== ver) return; }
      try { mv = await gpt.move({ fen, history, moves: ok }); } catch (e) { console.error('chatgpt:', e.message); if (!stopped && !g.over && g.ver === ver) finish(g, null, 'ChatGPT does not answer right now'); return; }
    } else try { mv = elo ? await engines.bot(fen, elo, avoid) : (await engines.analyse(fen, { lines: 1, ms: 400, avoid }))[0]?.uci; } catch (e) { console.error('engine:', e.message); }
    if (!ok.includes(mv)) mv = ok[Math.random() * ok.length | 0];
    await new Promise(r => setTimeout(r, Math.max(0, botDelay * (0.7 + Math.random() * 0.8) - (Date.now() - t0))));
    if (stopped || g.over || g.ver !== ver || (!elo && !g.x.auto)) return;
    play(g, mv);
  }

  const snapshot = g => g.hist.push({ fen: g.pos.fen(), n: g.moves.length, last: g.last, turn: g.pos.turn, lost: [...g.x.lost], shield: [...g.x.shield], frozen: { ...g.x.frozen } });

  function moved(g, mover) { // shared tail of a normal move and a "move anywhere"
    const x = g.x, p = g.pos;
    if (g.clock) g.clock[side(mover)] += g.inc;
    if (g.offer && g.offer !== side(mover)) g.offer = null;
    if (g.owner && mover !== g.ownerSide) for (const s in x.frozen) if (--x.frozen[s] <= 0) delete x.frozen[s];
    if (x.extra > 0 && mover === g.ownerSide && !p.inCheck()) {
      p.turn = mover; p.ep = -1; p.refresh();
      if (p.legal().length) { x.extra--; g.odd = true; } else { p.turn = -mover; p.refresh(); }
    }
    changed(g);
  }

  function play(g, mv) {
    const all = legal(g), m = all.find(o => uci(o) === mv), p = g.pos, x = g.x;
    need(m !== undefined, 'That move is not possible.');
    settle(g);
    if (g.clock && g.clock[side(p.turn)] <= 0) return finish(g, -p.turn, 'time ran out');
    snapshot(g);
    const f = mFrom(m), t = mTo(m), us = p.turn, taken = mFlag(m) === 1 ? t - us * 16 : t;
    g.moves.push(p.san(m, all)); g.ucis.push(mv);
    if (g.owner) {
      if (p.b[taken] && us !== g.ownerSide) x.lost.push(p.b[taken]);
      x.shield.delete(taken); delete x.frozen[taken]; delete x.frozen[f];
      if (x.shield.delete(f)) x.shield.add(t);
      if (mFlag(m) === 2) { const r = (t & 0x70) + (t & 4 ? 7 : 0); if (x.shield.delete(r)) x.shield.add((t + f) >> 1); }
    }
    g.last = [sqName(f), sqName(t)];
    const before = p.fen();
    p.make(m); p.st.length = 0;
    if (g.kind === 'coach' && g.p[side(us)].uid) review(g, before, mv, g.moves.at(-1));
    moved(g, us);
  }

  // ---------- coaches ----------
  const say = (g, text, arrow) => { const uid = g.p.w.uid || g.p.b.uid; push(uid, { t: 'coach', game: g.id, text, arrow }); };
  // Compares the player's move with the best one and says something useful.
  async function review(g, fen, mv, san) {
    const n = g.moves.length;
    try {
      const after = new Position(fen); after.make(after.legal().find(o => uci(o) === mv));
      if (!after.legal().length) return;
      const [best] = await engines.analyse(fen, { lines: 1, ms: 200 }), [reply] = await engines.analyse(after.fen(), { lines: 1, ms: 200 });
      if (stopped || !best || !reply || g.moves.length < n) return; // a take-back made this old news
      const loss = best.uci === mv ? 0 : best.score + reply.score, better = explain(fen, best.uci), won = best.score > 700 && -reply.score > 400;
      const target = new Position(after.fen()).b[sqIndex(reply.uci.slice(2, 4))] ? ` Now your ${pieceOn(after.fen(), reply.uci.slice(2, 4))} on ${reply.uci.slice(2, 4)} is in danger.` : '';
      if (loss < 25) say(g, `Very good! ${explain(fen, mv)}`);
      else if (loss < 80 || won) say(g, `${san} is fine. Another good idea: ${better}`);
      else if (loss < 200) say(g, `${san} is a bit loose.${target} Stronger was ${better}`);
      else say(g, `Careful, ${san} is a mistake.${target} Better was ${better} You can take your move back.`);
    } catch (e) { console.error('coach:', e.message); }
  }
  // Goes back to just before the last move of `mine`.
  function rewind(g, mine) {
    let h; do { h = g.hist.pop(); } while (h && h.turn !== mine);
    need(h, 'There is no move to take back.');
    settle(g); g.pos.load(h.fen); g.moves.length = g.ucis.length = h.n; g.last = h.last; g.seen = {};
    Object.assign(g.x, { lost: h.lost, shield: new Set(h.shield), frozen: h.frozen });
    changed(g);
  }

  // ChatGPT breaks the rules. Returns false if its idea cannot be put on the board.
  function trickMove(g, ver, mv) {
    if (stopped || g.over || g.ver !== ver) return true;
    const p = g.pos, us = p.turn, drop = /^([QRBN])@([a-h][1-8])$/i.exec(mv), uid = g.p[side(-us)].uid;
    if (drop) {
      const t = sqIndex(drop[2].toLowerCase()), pc = { q: 5, r: 4, b: 3, n: 2 }[drop[1].toLowerCase()]; if (p.b[t]) return false;
      settle(g); snapshot(g); p.b[t] = pc * us; g.odd = true; g.ucis.push(mv); g.moves.push(`${drop[1].toUpperCase()}@${sqName(t)}`); g.last = [sqName(t), sqName(t)]; p.half = 0; p.ep = -1; p.turn = -us; rebuild(g, us); moved(g, us);
    } else {
      const m = mv.toLowerCase(); if (!/^([a-h][1-8]){2}$/.test(m) || legal(g).some(o => uci(o).startsWith(m))) return false; // that would be no cheat
      const f = sqIndex(m.slice(0, 2)), t = sqIndex(m.slice(2, 4)); if (f === t || p.b[f] * us <= 0 || Math.abs(p.b[f]) === 6 || p.b[t] * us > 0 || Math.abs(p.b[t]) === 6) return false; playFree(g, m);
    }
    push(uid, { t: 'trick', move: g.moves.at(-1), drop: !!drop }); return true;
  }
  function playFree(g, mv) {
    const f = sqIndex(mv.slice(0, 2)), t = sqIndex(mv.slice(2, 4)), p = g.pos, us = p.turn;
    need(f !== t && p.b[f] * us > 0 && p.b[t] * us <= 0 && Math.abs(p.b[t]) !== 6, 'Pick your own piece and any square without a king.');
    settle(g); snapshot(g); g.x.free = false;
    const pc = p.b[f], last = t >> 4 === 0 || t >> 4 === 7;
    p.b[t] = Math.abs(pc) === 1 && last ? ({ n: 2, b: 3, r: 4 }[mv[4]] || 5) * us : pc; p.b[f] = 0;
    delete g.x.frozen[t]; if (g.x.shield.delete(f)) g.x.shield.add(t);
    g.odd = true; g.ucis.push(mv); g.moves.push(sqName(f) + '-' + sqName(t)); g.last = [sqName(f), sqName(t)];
    p.half = 0; p.ep = -1; p.turn = -us;
    rebuild(g, us);
    moved(g, us);
  }

  // After the board was edited: make the position playable again.
  function rebuild(g, meSide) {
    const p = g.pos;
    p.refresh(); g.seen = {};
    const flip = () => { p.turn = -p.turn; p.ep = -1; p.refresh(); };
    if (p.inCheck(-p.turn) && !p.inCheck()) flip();
    else if (p.turn !== meSide && !p.inCheck() && !p.legal().length) flip(); // no accidental stalemate
  }

  // A finished game in few letters, to replay it later. Normal games are only
  // their moves; when the board was changed by hand every position is kept.
  const pack = (g, you, elo) => JSON.stringify({ you, elo, ...(g.odd ? { f: g.line.map(x => x.fen), l: g.line.map(x => x.last), m: g.moves } : { s: g.custom ? g.start : undefined, u: g.ucis.join(' ') }) });
  function unpack(text) {
    const o = JSON.parse(text); if (o.f) return { you: o.you, elo: o.elo, moves: o.m, line: o.f.map((fen, i) => ({ fen, last: o.l[i] })) };
    const p = new Position(o.s || START), moves = [], line = [{ fen: p.fen(), last: null }];
    for (const m of o.u.split(' ')) { const all = p.legal(), k = all.find(x => uci(x) === m); moves.push(p.san(k, all)); p.make(k); line.push({ fen: p.fen(), last: [m.slice(0, 2), m.slice(2, 4)] }); }
    return { you: o.you, elo: o.elo, moves, line };
  }
  function finish(g, res, why) {
    if (g.over) return;
    settle(g); games.delete(g.id);
    // Drift can protect the ELO and streak of one player, or of both.
    const safe = cheatsOn(g) ? store.user(g.owner).safe : null, out = {};
    const counts = p => !g.casual && safe !== 'both' && safe !== (p.uid === g.owner ? 'me' : 'opp');
    for (const s of ['w', 'b']) {
      const p = g.p[s], o = g.p[s === 'w' ? 'b' : 'w'];
      if (p.bot) continue;
      const pts = res === null ? null : res === 0 ? 0.5 : side(res) === s ? 1 : 0;
      let delta = 0;
      const u = store.user(p.uid);
      if (pts !== null && u && counts(p)) {
        const K = u.wins + u.losses + u.draws < 20 ? 40 : 24;
        delta = Math.round(K * (pts - 1 / (1 + 10 ** ((o.elo - p.elo) / 400))));
        if (pts === 1) delta = Math.max(1, delta);
        const elo = Math.max(100, u.elo + delta), streak = pts === 1 ? u.streak + 1 : 0;
        delta = elo - u.elo;
        store.setUser(p.uid, { elo, peak: Math.max(u.peak, elo), streak, best: Math.max(u.best, streak), wins: u.wins + (pts === 1), losses: u.losses + (pts === 0), draws: u.draws + (pts === 0.5) });
      }
      if (pts !== null && u) store.addGame(p.uid, { opp: o.name, oppElo: o.elo, kind: g.custom ? 'custom' : g.kind, result: pts === 1 ? 'win' : pts ? 'draw' : 'loss', delta, line: g.moves.length ? pack(g, s, p.elo) : null });
      if (g.tid && pts !== null && u && !store.tour(g.tid).done) store.tourScore(g.tid, p.uid, pts * 2, pts === 1 ? 1 : 0);
      const after = u && store.user(p.uid);
      out[s] = { result: pts === null ? 'none' : pts === 1 ? 'win' : pts ? 'draw' : 'loss', why, delta, elo: after?.elo, streak: after?.streak, counted: pts !== null && counts(p), tour: !!g.tid && g.left !== p.uid };
      rest.set(p.uid, now() + 6000);
      if (inGame.get(p.uid) === g) inGame.delete(p.uid);
    }
    g.over = out; g.x.auto = false;
    g.end = { result: res === null ? 'none' : res === 0 ? 'draw' : side(res), why: g.owner ? 'the game has ended' : why };
    show(g); for (const c of [...g.viewers || []]) unwatch(c);
    for (const s of ['w', 'b']) if (g.p[s].uid) { const u = store.user(g.p[s].uid); if (u) push(u.id, { t: 'me', me: me(u) }); }
  }

  // ---------- cheats ----------
  // Checks the squares that were tapped for a cheat.
  function picked(def, squares, pos, mine) {
    const wants = def.need ? [].concat(def.need) : [];
    need(Array.isArray(squares) && squares.length === wants.length && squares.every(s => /^[a-h][1-8]$/.test(s)), 'Pick the squares first.');
    const sq = squares.map(sqIndex);
    wants.forEach((w, i) => {
      const p = pos.b[sq[i]] * mine;
      need({ own: p > 0, enemy: p < 0, empty: p === 0, any: p !== 0 }[w], { own: 'Tap one of your own pieces.', enemy: 'Tap an enemy piece.', empty: 'Tap an empty square.', any: 'Tap a piece.' }[w]);
      need(!(w === 'enemy' && p === -6), 'Their king cannot be changed.');
    });
    need(new Set(sq).size === sq.length, 'Pick two different squares.');
    return sq;
  }
  async function cheat(u, g, id, squares, name, more = {}) {
    need(canCheat(u) && g.owner === u.id && cheatsOn(g), 'Unknown request.');
    const def = CHEATS.find(c => c.id === id);
    need(def && menuOf(u).some(c => c.id === id), 'Unknown cheat.');
    const mine = g.ownerSide, pos = g.pos;
    const sq = picked(def, squares, pos, mine);
    const oppSide = side(-mine), opp = g.p[oppSide];
    const at = turn => { const q = new Position(pos.fen()); if (q.turn !== turn) { q.turn = turn; q.ep = -1; q.refresh(); } need(!q.inCheck(-turn), 'Not possible while there is a check.'); return q.fen(); };
    const c = {
      g, x: g.x, me: mine, pos, b: pos.b, sq,
      think: (lines, asIs, enemy) => engines.analyse(asIs ? pos.fen() : at(enemy ? -mine : mine), { lines, ms: 400 }),
      spy() { if (opp.bot) return `${opp.name}: bot with ${opp.elo} ELO.`; const o = store.user(opp.uid); return `${o.name}: ${o.elo} ELO (peak ${o.peak}), ${o.wins} wins, ${o.losses} losses, ${o.draws} draws, streak ${o.streak}, ${o.cups} cups.`; },
      async playBest() { need(pos.turn === mine, 'Wait for your turn.'); const v = g.ver, m = (await engines.analyse(pos.fen(), { lines: 1, ms: 500 }))[0]; need(!g.over && g.ver === v, 'The position changed, try again.'); play(g, m.uci); return { done: true }; },
      async puppet(worst) {
        need(pos.turn === -mine, 'Use this while it is their turn.');
        const v = g.ver; let l = legal(g).map(uci), mv = l[Math.random() * l.length | 0];
        if (worst) { const r = await engines.analyse(pos.fen(), { lines: 60, ms: 700 }); const low = r.filter(m => l.includes(m.uci)).sort((a, b) => a.score - b.score)[0]; if (low) mv = low.uci; }
        need(!g.over && g.ver === v, 'The position changed, try again.'); play(g, mv); return { done: true };
      },
      undo() { rewind(g, mine); return { done: true }; },
      async nopic() { need(!opp.bot, 'Bots have no picture.'); await store.delPic(opp.uid); showPic(opp.uid); return { text: `The picture of ${opp.name} is gone.` }; },
      tiny() {
        const on = !store.user(u.id).tiny; store.setUser(u.id, { tiny: on ? 1 : 0 }); push(u.id, { t: 'me', me: me(store.user(u.id)) });
        return { text: on ? 'Look in the top left corner.' : 'The small button is gone.' };
      },
      keep(v) {
        const on = store.user(u.id).safe !== v; store.setUser(u.id, { safe: on ? v : null });
        return { text: !on ? 'Off. ELO and streak count for both of you again.' : { both: 'On. Nobody wins or loses ELO or streak.', opp: 'On. Only your ELO and streak change.', me: 'On. Only their ELO and streak change.' }[v] };
      },
      stats(f) { const o = f(u), n = { ...o }; if (o.elo) n.peak = Math.max(u.peak, o.elo); if (o.streak) n.best = Math.max(u.best, o.streak); store.setUser(u.id, n); const a = store.user(u.id); Object.assign(g.p[side(mine)], { elo: a.elo, streak: a.streak }); push(u.id, { t: 'me', me: me(a) }); return { text: `You now have ${a.elo} ELO and a streak of ${a.streak}.` }; },
      end(r, why) { finish(g, r, why); return { done: true }; },
      async tagUp() { return { text: await tagByName(name, more?.tag, more?.cheats) }; },
      async mod(on) { return { text: await modByName(name, on) }; },
      kick() { if (!opp.bot) push(opp.uid, { t: 'kicked' }); finish(g, u.owner ? mine : null, opp.bot ? 'bot was kicked' : 'player was kicked'); return { done: true }; },
      ban() {
        need(!opp.bot, 'Bots have no account to ban. Use Kick.');
        finish(g, u.owner ? mine : null, 'player was banned'); ban(opp.uid, u.owner ? null : u.name); // a moderator wins nothing with it
        return { done: true, text: u.owner ? `${opp.name} is banned. You can undo it in your profile.` : `${opp.name} is banned. Drift can undo it.` };
      },
    };
    const before = def.board && Int8Array.from(pos.b), bt = pos.turn, bc = pos.castle;
    if (def.board) settle(g); else if (def.group === 'Clock') settle(g);
    let r;
    try { r = await def.run(c); } catch (e) { if (def.board) { pos.b.set(before); pos.turn = bt; pos.castle = bc; pos.refresh(); } throw e instanceof Oops ? e : new Oops(e.message); }
    if (def.board) {
      for (const s of SQUARES) if (before[s] !== pos.b[s]) { delete g.x.frozen[s]; if (pos.b[s] * mine <= 0) g.x.shield.delete(s); }
      pos.half = 0; pos.ep = -1; pos.st.length = 0;
      g.odd = true; rebuild(g, mine); changed(g);
    } else if (!g.over && !r?.done) {
      show(g);
      if (id === 'auto' && g.x.auto && pos.turn === mine) engineTurn(g, 0);
    }
    return { arrows: r?.arrows, marks: r?.marks?.map(sqName), text: r?.text };
  }
  // Tell a player, and whoever they are playing, about a new or removed picture.
  function showPic(uid) { const u = store.user(uid), g = inGame.get(uid); push(uid, { t: 'me', me: me(u) }); if (g && !g.over) { g.p[g.p.w.uid === uid ? 'w' : 'b'].pic = u.pic || null; show(g); } }
  const powersOff = g => Object.assign(g.x, { extra: 0, free: false, auto: false, noClock: false, shield: new Set(), frozen: {} });
  // Changes what a player may do, also in the middle of a game.
  function grant(uid, patch, news) {
    const g = inGame.get(uid), live = g && !g.over; if (live) settle(g);
    store.setUser(uid, patch); const u = store.user(uid);
    if (live && g.owner === uid && !canCheat(u)) powersOff(g);
    if (live && !g.owner) pickCheater(g);
    push(uid, { ...news, cheats: menuOf(u) }); push(uid, { t: 'me', me: me(u) }); if (live) show(g); const l = lessons.get(uid); if (l) showLesson(l);
  }
  const setMod = (uid, on) => grant(uid, { mod: on ? 1 : 0 }, { t: 'mod', on });
  // Drift gives somebody a tag, with or without cheats. An empty tag takes it away.
  async function tagByName(name, tag, cheats) {
    const n = typeof name === 'string' ? name.trim() : '', t = typeof tag === 'string' ? tag.trim() : ''; need(n, 'Type a name.'); await store.refresh?.({ name: n });
    const x = store.userByName(n); need(x, `There is no player called “${n.slice(0, 20)}”.`); need(!x.banned, `${x.name} is banned.`);
    need(!t || /^[\p{L}\p{N}\p{P}\p{S}]{1,10}$/u.test(t), 'A tag has 1 to 10 letters, numbers or symbols, without spaces.'); need(!/^(owner|mod|admin)s?$/i.test(t), 'That tag is taken. Moderators get their own tag.'); const why = t && rudeOrPrivate(t); need(!why, why);
    const c = cheats && !x.owner ? 1 : 0; grant(x.id, { label: t || null, cheater: c }, { t: 'tagged', tag: t || null, on: !!c });
    return `${x.name}: ${t ? `tag ${t}` : 'no tag'}, ${x.owner || x.mod ? 'has cheats already' : c ? 'with cheats' : 'without cheats'}.`;
  }
  const tagList = () => store.tagged().map(x => ({ name: x.name, tag: x.label || null, cheats: !!x.cheater }));
  // ---------- clubs ----------
  const clubById = id => { const c = typeof id === 'string' && store.club(id); need(c, 'This club does not exist any more.'); return c; };
  const clubRow = c => { const m = store.members(c.id); return { id: c.id, name: c.name, tag: c.tag, about: c.about, count: m.length, elo: m.length ? Math.round(m.reduce((s, x) => s + x.elo, 0) / m.length) : 0 }; };
  const clubPage = (u, c) => ({ ...clubRow(c), leader: store.user(c.owner)?.name, lead: c.owner === u.id, mine: u.club === c.id, canClose: c.owner === u.id || staff(u), members: store.members(c.id).sort((a, b) => b.elo - a.elo).slice(0, 100).map(x => ({ ...card(x), online: online(x.id), lead: x.id === c.owner })) });
  // The name of a player looks different now: tell the player, the game and the lesson.
  function refreshName(uid) { const u = store.user(uid), g = inGame.get(uid), l = lessons.get(uid); if (!u) return; push(uid, { t: 'me', me: me(u) }); if (g && !g.over) show(g); if (l) showLesson(l); }
  function setClub(uid, id) { store.setUser(uid, { club: id }); refreshName(uid); }
  function leaveClub(u) { // the strongest member becomes the new leader; an empty club is gone
    const c = u.club && store.club(u.club); if (!c) return; setClub(u.id, null); const m = store.members(c.id).sort((a, b) => b.elo - a.elo);
    if (!m.length) store.delClub(c.id); else if (c.owner === u.id) store.saveClub({ ...c, owner: m[0].id });
  }
  // Only the owner gets here: from the cheat menu or from the profile.
  async function modByName(name, on) {
    const n = typeof name === 'string' ? name.trim() : ''; need(n, 'Type a name.'); await store.refresh?.({ name: n });
    const x = store.userByName(n); need(x, `There is no player called “${n.slice(0, 20)}”.`); need(!x.owner, 'That is you. You are the owner.');
    need(!on || !x.banned, `${x.name} is banned.`); need(!!x.mod !== on, on ? `${x.name} is already a moderator.` : `${x.name} is not a moderator.`);
    setMod(x.id, on); return on ? `${x.name} is a moderator now.` : `${x.name} is not a moderator any more.`;
  }
  function ban(uid, by = null) {
    leaveClub(store.user(uid));
    const les = lessons.get(uid); if (les) endLesson(les, 'The lesson is over.');
    store.delPic(uid).catch(e => console.error('picture:', e.message));
    store.setUser(uid, { banned: 1, mod: 0, cheater: 0, bannedby: by }); store.delSessions(uid);
    queue.delete(uid); dropRooms(uid);
    push(uid, { t: 'banned' }); [...(conns.get(uid) || [])].forEach(c => logout(c));
  }

  // ---------- finding opponents ----------
  const dropRooms = uid => { for (const [k, r] of rooms) if (r.uid === uid) rooms.delete(k); };
  const free = u => { need(!inGame.has(u.id), 'Finish your current game first.'); need(!lessons.has(u.id), 'End your lesson first.'); };
  function pair(a, b, o) { const flip = Math.random() < 0.5; return newGame({ ...o, w: { uid: flip ? a : b }, b: { uid: flip ? b : a } }); }
  function matchQueue() {
    const list = [...queue].filter(([id]) => online(id) && !lessons.has(id)).map(([id, q]) => ({ id, ...q, elo: store.user(id).elo })).sort((a, b) => a.elo - b.elo);
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      if (!queue.has(a.id) || !queue.has(b.id) || a.time !== b.time) continue;
      const wait = Math.max(now() - a.since, now() - b.since); // search wider the longer someone waits
      if (b.elo - a.elo <= 150 + wait / 1000 * 40) pair(a.id, b.id, { kind: 'online', time: a.time });
    }
  }

  // ---------- lessons with a real coach ----------
  const card = u => ({ name: u.name, elo: u.elo, pic: u.pic || null, mod: !u.hidetag && !!u.mod, own: !u.hidetag && !!u.owner, club: clubTag(u), tag: label(u) });
  function showLesson(l) {
    for (const [who, uid] of [['coach', l.coach], ['student', l.student]]) {
      push(uid, { t: 'lesson', id: l.id, role: who, friends: l.friends, coach: card(store.user(l.coach)), student: card(store.user(l.student)), here: online(who === 'coach' ? l.student : l.coach), fen: l.pos.fen(), last: l.last, legal: who === 'coach' || l.may ? l.pos.legal().map(uci) : [], check: l.pos.inCheck() ? sqName(l.pos.king(l.pos.turn)) : null, may: l.may, moves: l.moves, arrows: l.arrows[who === 'coach' ? 'student' : 'coach'], said: l.said, chat: l.chat, mic: l.mic });
    }
  }
  function startLesson(coach, student, friends) {
    for (const id of [coach, student]) { queue.delete(id); dropRooms(id); asks.delete(id); for (const [k, v] of tables) if (v === id) tables.delete(k); }
    const l = { id: nextId++, coach, student, friends, pos: new Position(START), start: START, last: null, moves: [], hist: [], may: false, arrows: { coach: [], student: [] }, said: null, chat: [], mic: { coach: false, student: false }, at: now() };
    lessons.set(coach, l); lessons.set(student, l); showLesson(l);
  }
  // The page of a teacher is kept with the account: teach = { bio, days, parts, news,
  // flags }, stars = { student: 1-5 }, taught = [students], chats = { student: [...] }.
  const obj = (u, k, d = {}) => { try { return u?.[k] ? JSON.parse(u[k]) : d; } catch { return d; } };
  const put = (id, k, v) => store.setUser(id, { [k]: JSON.stringify(v) });
  const starsOf = u => { const v = Object.values(obj(u, 'stars')); return { stars: v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length * 10) / 10 : null, votes: v.length }; };
  const pageOf = x => { const t = obj(x, 'teach'); return { ...card(x), topics: x.coach.split(','), bio: t.bio || '', days: t.days || [], parts: t.parts || [], ...starsOf(x), online: online(x.id), busy: inGame.has(x.id) || lessons.has(x.id) }; };
  const hidden = x => (obj(x, 'teach').flags || []).length > 2;
  const teacher = name => { const x = store.userByName(String(name || '')); need(x?.coach && !x.banned, 'This teacher has stopped.'); return x; };
  const words = (v, min, max, what) => { const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''; need(t.length >= min && t.length <= max, `${what} needs ${min} to ${max} letters.`); const why = t && rudeOrPrivate(t); need(!why, why); return t; };
  // A chat belongs to a teacher and a student; only the student can start it.
  function chatOf(u, name) {
    const x = store.userByName(String(name || '')); need(x && x.id !== u.id && !x.banned, 'This player is not here any more.');
    const mine = obj(u, 'chats'); if (u.coach && mine[x.id]) return { t: u, s: x, all: mine, other: x };
    need(x.coach, u.coach ? 'Only a student can start a chat with a teacher.' : 'You can only chat with teachers.'); return { t: x, s: u, all: obj(x, 'chats'), other: x };
  }
  function endLesson(l, why) {
    if (lessons.get(l.coach) === l && now() - l.at > 60e3 && l.moves.length + l.hist.length) { const c = store.user(l.coach); if (c) put(l.coach, 'taught', [...new Set([...obj(c, 'taught', []), l.student])].slice(-500)); } // may give stars now
    for (const id of [l.coach, l.student]) if (lessons.get(id) === l) { lessons.delete(id); push(id, { t: 'lessonEnd', why }); }
  }
  const lessonOf = u => { const l = lessons.get(u.id); need(l, 'This lesson is over.'); return l; };
  const teach = u => { const l = lessonOf(u); need(l.coach === u.id, 'Only the coach can do that.'); return l; };
  const speak = (l, u, text) => { l.said = { by: u.name, text, n: nextId++ }; l.chat = [...l.chat, { by: u.name, text }].slice(-40); showLesson(l); };
  const keep = l => { l.hist.push({ fen: l.pos.fen(), last: l.last, n: l.moves.length }); if (l.hist.length > 300) l.hist.shift(); };
  // Drift and moderators keep a menu while they coach: hints that only they see,
  // and changes to the lesson board. "Yours" is the side to move. No ELO involved.
  const POWERS = CHEATS.filter(c => ['best', 'top3', 'score', 'plan', 'danger', 'loot'].includes(c.id) || (['Summon', 'Upgrade', 'Sabotage', 'Steal', 'Move'].includes(c.group) && !['revive', 'free'].includes(c.id)));
  const wipe = l => { l.arrows = { coach: [], student: [] }; };

  // ---------- tournaments: two a day ----------
  function zoned(y, m, d, h) {
    const guess = Date.UTC(y, m, d, h), p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(guess).map(x => [x.type, +x.value]));
    return guess - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - guess);
  }
  function slots() {
    const out = [], n = now();
    for (let i = -1; i <= 2; i++) {
      const d = new Date(n + i * 864e5), y = d.getUTCFullYear(), m = d.getUTCMonth(), day = d.getUTCDate();
      hours.forEach((h, k) => { const start = zoned(y, m, day, h); out.push({ id: `${y}-${String(m + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}-${k + 1}`, start, end: start + TOUR_LEN }); });
    }
    return out.sort((a, b) => a.start - b.start);
  }
  const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(now());
  const puzzleOf = d => PUZZLES[Date.parse(d) / 864e5 % PUZZLES.length];
  // Days in a row, still alive if the last one was today or yesterday.
  const alive = (u, d) => (u.pday === d || u.pday === new Date(Date.parse(d) - 864e5).toISOString().slice(0, 10) ? u.pstreak || 0 : 0);
  const met = new Map(); // uid -> last tournament opponent
  function tourTick() {
    const all = slots(), t = now();
    for (const id of store.openTours()) {
      const s = all.find(x => x.id === id);
      if (s && s.end > t) continue;
      const table = store.tourTable(id), top = table[0];
      const ok = top && top.score > 0 && table.filter(r => r.games > 0).length > 1;
      store.endTour(id, ok ? top.name : null);
      for (const g of games.values()) if (g.tid === id) g.tid = null;
      if (ok) { const u = store.user(top.uid); store.setUser(u.id, { cups: u.cups + 1 }); push(u.id, { t: 'me', me: me(store.user(u.id)) }); }
      for (const r of table) if (r.games) push(r.uid, { t: 'cup', won: !!ok && r.uid === top.uid, winner: ok ? top.name : null });
    }
    const cur = all.find(x => x.start <= t && t < x.end);
    if (!cur || t - lastPair < 2000) return;
    lastPair = t;
    const idle = store.tourTable(cur.id).filter(r => !r.out && online(r.uid) && !inGame.has(r.uid) && !lessons.has(r.uid) && (rest.get(r.uid) || 0) < t);
    while (idle.length > 1) {
      const a = idle.shift(), i = Math.max(0, idle.findIndex(b => met.get(a.uid) !== b.uid)), b = idle.splice(i, 1)[0];
      met.set(a.uid, b.uid); met.set(b.uid, a.uid);
      pair(a.uid, b.uid, { kind: 'tour', time: '3+2', tid: cur.id });
    }
  }

  function tick() {
    const t = now();
    for (const g of [...games.values()]) {
      if (g.clock && !(g.x.noClock && g.pos.turn === g.ownerSide) && g.clock[side(g.pos.turn)] - (t - g.at) <= 0) { finish(g, -g.pos.turn, 'time ran out'); continue; }
      const limit = g.kind === 'bot' || g.kind === 'coach' ? 30 * 60e3 : GONE_MS;
      const off = ['w', 'b'].filter(s => g.p[s].uid && gone.has(g.p[s].uid) && t - gone.get(g.p[s].uid) > limit).sort((a, b) => gone.get(g.p[a].uid) - gone.get(g.p[b].uid));
      if (off.length) finish(g, off[0] === 'w' ? -1 : 1, 'player left');
    }
    for (const l of new Set(lessons.values())) if ([l.coach, l.student].some(id => gone.has(id) && t - gone.get(id) > GONE_MS)) endLesson(l, 'The other person left.');
    for (const [uid, at] of gone) if (t - at > GONE_MS) { queue.delete(uid); dropRooms(uid); if (!inGame.has(uid)) gone.delete(uid); }
    for (const [id, a] of asks) if (t - a.at > 60e3) { asks.delete(id); push(id, { t: 'askEnd', why: 'The coach did not answer.' }); push(a.coach, { t: 'askGone' }); }
    for (const [k, id] of tables) if (!online(id)) tables.delete(k);
    matchQueue(); tourTick();
  }

  // ---------- accounts ----------
  function enter(c, u, tok) {
    c.uid = u.id; c.token = tok;
    if (!conns.has(u.id)) conns.set(u.id, new Set());
    conns.get(u.id).add(c); gone.delete(u.id);
    const g = inGame.get(u.id);
    setTimeout(() => { if (g && !g.over) show(g); const l = lessons.get(u.id); if (l) showLesson(l); }, 0);
    return { me: me(u), token: tok, cheats: menuOf(u) };
  }
  function logout(c) {
    unwatch(c);
    const s = conns.get(c.uid);
    if (s) { s.delete(c); if (!s.size) { conns.delete(c.uid); gone.set(c.uid, now()); const g = inGame.get(c.uid); if (g && !g.over) show(g); const l = lessons.get(c.uid); if (l) { l.mic[l.coach === c.uid ? 'coach' : 'student'] = false; showLesson(l); } } }
    c.uid = null; c.token = null;
  }
  function session(u) { const t = token(); store.addSession(t, u.id); return t; }

  // Logging in: the right password is not enough, the link in the email must be opened
  // too. A browser that did this in the last 30 days does not have to again.
  const DAY = 864e5, SOON = 30 * 60e3, hideMail = e => e.replace(/^(.{1,2})[^@]*(.?)@/, '$1•••$2@'), waitingLogins = u => obj(u, 'logins', []).filter(l => now() - l.at < SOON);
  async function askMail(c, u, devices) {
    if (!u.verified || !u.email || !mail?.send || !await mail.on()) return null;
    const known = (Array.isArray(devices) ? devices : []).slice(0, 8).filter(x => typeof x === 'string').map(digest); if (obj(u, 'devs', []).some(d => now() - d.at < 30 * DAY && known.includes(d.h))) return null;
    const lid = `${u.id}.${token()}`, code = String(1000 + parseInt(digest(lid + 'code').replace(/[^0-9]/g, '').slice(0, 8) || '7', 10) % 9000), note = await mail.send(u.email, !!u.here);
    pendings.add(c); put(u.id, 'logins', [...waitingLogins(store.user(u.id)), { h: digest(lid), code, at: now(), ok: 0 }].slice(-5)); c.lid = lid;
    return { verify: { login: true, name: u.name, email: hideMail(u.email), code, lid, note } };
  }
  const byLid = lid => { const u = typeof lid === 'string' ? store.user(+lid.split('.')[0]) : null, l = u && !u.banned && waitingLogins(u).find(x => x.h === digest(lid)); need(l, 'Please log in again.'); return { u, l }; };
  const enterOr = async (c, u, devices, extra) => ({ ...(await askMail(c, u, devices) || await admit(c, u, session(u))), ...extra });

  // An account can only be used once its email address is confirmed.
  async function admit(c, u, tok) {
    if (!u.verified && await mail?.on()) { c.pend = u.id; waiting.add(c); return { verify: { name: u.name, email: u.email || null }, token: tok }; }
    return enter(c, u, tok);
  }
  async function takeEmail(raw, uid) {
    const e = typeof raw === 'string' ? raw.trim().toLowerCase() : '';
    need(e.length <= 100 && /^[^\s@"<>]+@[^\s@"<>]+\.[a-z]{2,}$/.test(e), 'Type a real email address.');
    await store.refresh?.({ email: e });
    const o = store.userByEmail(e);
    if (o && o.id !== uid) { need(!o.verified && !o.owner, 'That email already belongs to an account. Log in instead.'); store.setUser(o.id, { email: null }); }
    return e;
  }

  // Puts the data of the old site (see move.js) into an account here.
  async function moveIn(name, pass, own = null) {
    const o = await move.load(name, pass).catch(e => { throw new Oops(e.message); }); if (!o) return null;
    const m = o.me, have = store.userByName(m.name); need(own || !have, 'That username is taken here.');
    const id = own ? own.id : store.addUser(m.name, await hash(pass)), int = v => Math.max(0, Math.round(+v) || 0), d = o.puzzle, day = d && (d.solved ? d.day : new Date(Date.parse(d.day) - 864e5).toISOString().slice(0, 10));
    const mail1 = m.email && !store.userByEmail(m.email) ? { email: m.email, verified: 1 } : own?.email && own.email === m.email ? { verified: 1 } : {};
    store.setUser(id, { elo: int(m.elo), peak: int(m.peak), streak: int(m.streak), best: int(m.best), wins: int(m.wins), losses: int(m.losses), draws: int(m.draws), cups: int(m.cups), board: String(m.board).slice(0, 40), pieces: String(m.pieces).slice(0, 40), mod: m.mod && !own ? 1 : 0, hidetag: m.hideTag ? 1 : 0, ...(d?.streak ? { pstreak: d.streak, pday: day } : {}), ...mail1, moved: 1 });
    for (const x of o.learned) if (LESSONS.has(x)) store.learn(id, x);
    for (const b of [...o.boards].reverse()) store.addBoard(id, b.name, b.fen);
    for (const g of [...o.games].reverse()) store.addGame(id, g);
    if (o.pic) { try { await store.setPic(id, checkPicture(o.pic), o.pic); } catch (e) { console.error('picture:', e.message); } }
    return store.user(id);
  }

  const open = { // allowed without an account
    async hello() { return { emails: !!await mail?.on() }; },
    async register({ name, pass, email }) {
      need(typeof name === 'string' && /^[A-Za-z0-9_]{3,16}$/.test(name), 'Use 3 to 16 letters, numbers or _ for your username.');
      need(typeof pass === 'string' && pass.length >= 8 && pass.length <= 100, 'Your password needs at least 8 characters.');
      await store.refresh?.({ name });
      const old = store.userByName(name); // a name is free again if nobody confirmed it within a day
      if (old?.email && !old.verified && !old.owner && !(old.wins + old.losses + old.draws) && now() - old.created > 864e5) store.delUser(old.id);
      need(name.toLowerCase() !== OWNER.toLowerCase() && !store.userByName(name), 'That username is taken.');
      need(!move || !await move.taken(name), 'This name is from the old site. Is it yours? Choose “Log in” and use your old password.');
      const e = await mail?.on() ? await takeEmail(email, 0) : null;
      const h = await hash(pass);
      need(!store.userByName(name), 'That username is taken.');
      const id = store.addUser(name, h); if (e) store.setUser(id, { email: e });
      const u = store.user(id);
      return admit(this, u, session(u));
    },
    async login({ name, pass, devices }) {
      need(typeof name === 'string' && typeof pass === 'string' && pass.length <= 100, 'Wrong username or password.');
      const who = name.trim(), byMail = who.includes('@');
      await store.refresh?.(byMail ? { email: who.toLowerCase() } : { name: who });
      const m = byMail ? store.userByEmail(who.toLowerCase()) : null, u = byMail ? (m?.verified ? m : undefined) : store.userByName(who);
      const right = await verify(pass, u?.pass);
      if (!u && move && pass && who) { const n = await moveIn(who, pass); need(n, 'Wrong username or password.'); return enterOr(this, n, devices, { moved: true }); }
      need(right, 'Wrong username or password.'); need(!store.user(u.id).banned, 'This account is banned.');
      let moved; if (u.owner && move && !u.moved) moved = !!await moveIn(u.name, pass, u).catch(e => { console.error('move:', e.message); }); // Drift already exists here
      return enterOr(this, store.user(u.id), devices, { moved });
    },
    // Asked by a browser that waits for the link: is it opened already?
    async loginState({ lid }) {
      await store.refresh?.({ id: typeof lid === 'string' ? +lid.split('.')[0] : 0 }); const { u, l } = byLid(lid); if (!l.ok) { this.lid = lid; pendings.add(this); return { waiting: true, verify: { login: true, name: u.name, email: hideMail(u.email), code: l.code, lid } }; }
      const device = token(); put(u.id, 'logins', waitingLogins(u).filter(x => x !== l && x.h !== l.h)); put(u.id, 'devs', [...obj(u, 'devs', []).filter(d => now() - d.at < 30 * DAY), { h: digest(device), at: now() }].slice(-10));
      return { ...enter(this, store.user(u.id), session(u)), device };
    },
    async resendLogin({ lid }) { const { u } = byLid(lid); return { note: await mail.send(u.email, !!u.here) }; },
    async resume({ token: t }) {
      if (typeof t === 'string') await store.refresh?.({ token: t });
      const uid = typeof t === 'string' && store.session(t), u = uid && store.user(uid);
      need(u && !u.banned, 'Please log in again.');
      return admit(this, u, t);
    },
    async setEmail({ email }) {
      const u = this.pend && store.user(this.pend); need(u && !u.verified, 'Please log in again.');
      need(!u.owner || !u.email, 'The email of Drift is set by the server.');
      const e = await takeEmail(email, u.id); store.setUser(u.id, { email: e });
      return { verify: { name: u.name, email: e } };
    },
    // The link in the email was opened, maybe on another device.
    async confirmEmail({ jwt, lid, code }) {
      need(mail && typeof jwt === 'string', 'This link does not work.');
      const e = await mail.check(jwt); need(e, 'This link does not work any more. Ask for a new email.');
      await store.refresh?.({ email: e });
      const u = store.userByEmail(e); need(u, 'No ChessIt account is waiting for this email.');
      store.setUser(u.id, u.verified ? { here: 1 } : { verified: 1, here: 1 });
      const wait = waitingLogins(u).filter(l => !l.ok);
      if (u.verified && wait.length) { // which login is it? The same browser, or the one that shows this code
        const l = wait.find(x => (lid && x.h === digest(String(lid))) || (code && x.code === String(code).trim())); if (!l) { need(!code, 'That code is not right. Look at the screen where you log in.'); return { need: 'code', name: u.name }; }
        put(u.id, 'logins', waitingLogins(u).map(x => (x.h === l.h ? { ...x, ok: 1 } : x))); for (const c of [...pendings]) if (c.lid && digest(c.lid) === l.h) { pendings.delete(c); c.send({ t: 'approved' }); }
        return { name: u.name, login: true };
      }
      for (const c of [...waiting]) if (c.pend === u.id) { waiting.delete(c); c.send({ t: 'verified' }); }
      return { name: u.name };
    },
  };
  const game = (u, id) => { const g = inGame.get(u.id); need(g && g.id === id && !g.over, 'That game is over.'); return g; };
  const fenOf = f => { if (f == null) return null; const e = checkFen(f); need(!e, e); return new Position(f).fen(); };
  const timeOf = t => { need(Object.hasOwn(TIMES, t), 'Pick a time.'); return t; };
  const authed = {
    logout(u) { store.delSession(this.token); logout(this); return {}; },
    profile: u => ({ me: me(u), games: store.games(u.id).map(({ line, ...g }) => ({ ...g, replay: !!line })), learned: store.learned(u.id).length, top: withClub(store.top()), banned: u.owner ? store.banned() : undefined, mods: u.owner ? store.mods() : undefined, tagged: u.owner ? tagList() : undefined }),
    style(u, { board, pieces }) { need([board, pieces].every(s => /^[a-z0-9-]{1,24}$/.test(s)), 'Unknown style.'); store.setUser(u.id, { board, pieces }); return {}; },
    deleteAccount(u, { pass }) { need(!u.owner, 'The Drift account cannot be deleted.'); free(u); return verify(String(pass || ''), u.pass).then(ok => { need(ok, 'Wrong password.'); free(u); leaveClub(store.user(u.id)); queue.delete(u.id); dropRooms(u.id); push(u.id, { t: 'bye' }); [...conns.get(u.id) || []].forEach(logout); gone.delete(u.id); store.delUser(u.id); return {}; }); },
    async delPic(u) { await store.delPic(u.id); showPic(u.id); return {}; },
    // Drift can switch the cheats off to play fair, and on again, also while a game
    // is going on. The switch is on the profile, and on the small button if wanted.
    cheats(u, { on }) {
      need(canCheat(u), 'Unknown request.'); const g = inGame.get(u.id);
      if (g) settle(g);
      store.setUser(u.id, { nocheat: on ? 0 : 1 });
      if (g) { if (!on) powersOff(g); show(g); }
      push(u.id, { t: 'me', me: me(store.user(u.id)) }); return {};
    },
    // The owner and moderators can hide their title. They keep their powers.
    hideTag(u, { on }) {
      need(u.owner || u.mod || u.label, 'Unknown request.'); store.setUser(u.id, { hidetag: on ? 1 : 0 }); push(u.id, { t: 'me', me: me(store.user(u.id)) });
      const g = inGame.get(u.id), l = lessons.get(u.id); if (g && !g.over) show(g); if (l) showLesson(l); return {};
    },
    async tagPlayer(u, { name, tag, cheats }) { need(u.owner, 'Unknown request.'); return { text: await tagByName(name, tag, cheats), tagged: tagList() }; },
    // ---------- clubs ----------
    clubs(u, { q } = {}) {
      const s = typeof q === 'string' ? q.trim().toLowerCase().slice(0, 30) : '';
      return { mine: u.club && store.club(u.club) ? clubPage(u, store.club(u.club)) : null, list: store.clubs().map(clubRow).filter(c => c.count && (!s || (c.name + ' ' + c.tag).toLowerCase().includes(s))).sort((a, b) => b.count - a.count || b.elo - a.elo || a.name.localeCompare(b.name)).slice(0, 50) };
    },
    club(u, { id }) { return clubPage(u, clubById(id)); },
    makeClub(u, { name, tag: t, about }) {
      need(!u.club || !store.club(u.club), 'Leave your club first.'); const n = typeof name === 'string' ? name.replace(/\s+/g, ' ').trim() : '', g = typeof t === 'string' ? t.trim().toUpperCase() : '';
      need(/^[\p{L}\p{N} '’!?&+-]{3,30}$/u.test(n), 'Give your club a name of 3 to 30 letters.'); need(/^[A-Z0-9]{2,5}$/.test(g), 'The tag needs 2 to 5 letters or numbers.'); need(!['MOD', 'MODS', 'OWNER', 'OWN', 'ADMIN', 'STAFF', 'BOT'].includes(g), 'Pick another tag.');
      for (const x of [n, g]) { const why = rudeOrPrivate(x); need(!why, why); }
      const all = store.clubs(); need(!all.some(c => c.tag === g), 'That tag is taken.'); need(!all.some(c => c.name.toLowerCase() === n.toLowerCase()), 'That name is taken.');
      const c = { id: 'c' + token().replace(/[^A-Za-z0-9]/g, '').slice(0, 12), name: n, tag: g, about: words(about || '', 0, 200, 'The text about your club'), owner: u.id, at: now() };
      store.saveClub(c); setClub(u.id, c.id); return clubPage(store.user(u.id), c);
    },
    editClub(u, { about }) { const c = clubById(u.club); need(c.owner === u.id, 'Only the leader can do that.'); store.saveClub({ ...c, about: words(about || '', 0, 200, 'The text about your club') }); return {}; },
    joinClub(u, { id }) { const c = clubById(id); need(!u.club || !store.club(u.club), 'Leave your club first.'); need(!(c.out || []).includes(u.id), 'You were removed from this club.'); need(store.members(id).length < 100, 'This club is full.'); setClub(u.id, id); return {}; },
    leaveClub(u) { leaveClub(u); return {}; },
    kickClub(u, { name }) {
      const c = clubById(u.club), x = store.userByName(String(name || '')); need(c.owner === u.id, 'Only the leader can do that.'); need(x && x.club === c.id && x.id !== u.id, 'This player is not in your club.');
      store.saveClub({ ...c, out: [...(c.out || []), x.id].slice(-200) }); setClub(x.id, null); return {};
    },
    closeClub(u, { id }) { const c = clubById(id); need(c.owner === u.id || staff(u), 'Only the leader can do that.'); const m = store.members(id); store.delClub(id); for (const x of m) refreshName(x.id); return {}; },
    hideClub(u, { on }) { store.setUser(u.id, { hideclub: on ? 1 : 0 }); refreshName(u.id); return {}; },
    async makeMod(u, { name }) { need(u.owner, 'Unknown request.'); return { text: await modByName(name, true), mods: store.mods() }; },
    unmod(u, { id }) { need(u.owner, 'Unknown request.'); if (store.user(+id)) setMod(+id, false); return { mods: store.mods() }; },
    // Moderators can act on the player in front of them, but not on Drift or on
    // each other. The game is called off, so nobody can win points with it.
    moderate(u, { game: id, act }) {
      need(u.mod && !u.owner, 'Unknown request.'); need(['nopic', 'kick', 'ban'].includes(act), 'Unknown request.');
      const g = game(u, id), p = g.p[g.p.w.uid === u.id ? 'b' : 'w']; need(!p.bot, 'This only works on real players.');
      const x = store.user(p.uid); need(!x.owner && !x.mod, 'You cannot do this to this player.');
      if (act === 'nopic') return store.delPic(p.uid).then(() => { showPic(p.uid); return { text: 'The picture is gone.' }; });
      if (act === 'kick') push(p.uid, { t: 'kicked' });
      finish(g, null, act === 'kick' ? 'player was kicked' : 'player was banned'); if (act === 'ban') ban(p.uid, u.name);
      return { text: act === 'kick' ? `${p.name} was kicked.` : `${p.name} is banned. Drift can undo it.` };
    },
    unban(u, { id }) { need(u.owner, 'Unknown request.'); store.setUser(+id, { banned: 0 }); return { banned: store.banned() }; },

    // `lesson`: a gambit to practise. The bot plays its moves for sure, and ELO is safe.
    bot(u, { id, fen, color, time = 'none', lesson, trick }) {
      free(u); const b = id === 'gpt' ? GPT : [...BOTS, ...STARS].find(x => x.id === id); need(b, 'Pick a bot.');
      let plan = null, book = null; const white = color === 'w' || (color !== 'b' && Math.random() < 0.5);
      if (lesson !== undefined) {
        const o = OPENINGS.find(x => x.id === lesson), p = !o && store.posts().find(x => x.id === lesson); need(o || p, 'Unknown lesson.'); need(b !== GPT && !fen, 'Pick a bot.');
        plan = (o || p).name; book = o ? o.line.slice(0, o.key) : p.line.split(' ');
      } else if (!fen && b[white ? 'b' : 'w']) { const l = OPENINGS.filter(o => b[white ? 'b' : 'w'].includes(o.id)); if (l.length) { const o = l[Math.random() * l.length | 0]; book = o.line.slice(0, o.key); } }
      if (b === GPT) {
        need(gpt, 'ChatGPT is not connected on this site.'); need(!fen, 'ChatGPT only plays normal chess.'); const d = today(), n = u.gptday === d ? u.gptn : 0;
        need(u.owner || n < gpt.perPlayer, `You played ChatGPT ${gpt.perPlayer} times today. Come back tomorrow!`); if (gptDay.d !== d) gptDay = { d, n: 0 }; need(gptDay.n < gpt.perDay, 'ChatGPT has played enough for today. Come back tomorrow!');
        gptDay.n++; store.setUser(u.id, { gptday: d, gptn: n + 1 });
      }
      const y = { uid: u.id }, B = botSide(b);
      newGame({ kind: 'bot', w: white ? y : B, b: white ? B : y, fen: fenOf(fen), time: timeOf(time), plan, book, trick: b === GPT && !!trick }); return {};
    },
    // A practice game with a coach, who plays at about your own level.
    coach(u, { id, color }) {
      free(u); const c = coachById(id); need(c, 'Pick a coach.');
      const elo = Math.max(100, Math.min(BOTS.length * 100, Math.round(u.elo / 100) * 100)), white = color !== 'b', y = { uid: u.id }, B = botSide({ id: c.id, name: c.name, elo });
      const g = newGame({ kind: 'coach', w: white ? y : B, b: white ? B : y });
      say(g, `${c.say} Play your move and I will tell you what I think.`); return {};
    },
    async hint(u, { game: id }) {
      const g = game(u, id); need(g.kind === 'coach', 'Only a coach gives hints.');
      need(g.p[side(g.pos.turn)].uid === u.id, 'Wait for your turn.');
      const fen = g.pos.fen(), [m] = await engines.analyse(fen, { lines: 1, ms: 400 });
      if (m && !g.over && g.pos.fen() === fen) say(g, `Try this: ${explain(fen, m.uci)}`, m.uci);
      return {};
    },
    takeback(u, { game: id }) { const g = game(u, id); need(g.kind === 'coach', 'Only a coach lets you take moves back.'); rewind(g, g.p.w.uid === u.id ? 1 : -1); say(g, 'Good, try something else.'); return {}; },
    // Live games: the top ones, and the ones of a player you search for.
    watchList(u, { q } = {}) {
      const all = [...games.values()], s = typeof q === 'string' ? q.trim().toLowerCase().slice(0, 16) : '', has = g => [g.p.w, g.p.b].some(p => !p.bot && p.name.toLowerCase().includes(s));
      const r = { top: all.filter(isTop).map(row), live: all.filter(g => isOpen(g) && !g.p.w.bot && !g.p.b.bot && !isTop(g)).slice(0, 20).map(row) };
      if (s.length > 1) {
        r.found = all.filter(g => isOpen(g) && has(g)).slice(0, 20).map(row);
        if (!r.found.length) { const x = store.userByName(s), g = x && inGame.get(x.id); r.note = !x || x.banned ? 'No game found. Check the name.' : g ? `${x.name} is playing a private game.` : `${x.name} is not playing right now.`; }
      }
      return r;
    },
    watch(u, { id }) {
      free(u); const g = games.get(id); need(g && isOpen(g), 'That game is over.');
      unwatch(this); g.viewers ||= new Set(); need(g.viewers.size < 200, 'Too many people are watching this game.');
      g.viewers.add(this); this.view = g; show(g); return {};
    },
    // All positions so far, for somebody who came in later or loaded the page again.
    line(u, { id }) { const g = games.get(id); need(g && (g.p.w.uid === u.id || g.p.b.uid === u.id || this.view === g), 'That game is over.'); return { line: g.line }; },
    oldGame(u, { at }) { const g = store.games(u.id).find(x => x.at === at); need(g?.line, 'This game was not saved.'); const { line, ...r } = g; return { ...r, ...unpack(line) }; },
    unwatch() { const g = this.view; unwatch(this); if (g && !g.over) show(g); return {}; },

    puzzle(u) { const d = today(), p = puzzleOf(d); return { day: d, fen: p.fen, last: p.last, goal: p.goal, elo: p.elo, len: (p.m.length + 1) / 2, solved: u.pday === d, streak: alive(u, d) }; },
    // `moves` are the player's own moves so far. The answer stays on the server.
    puzzleTry(u, { day, moves }) {
      const d = today(); need(day === d, 'There is a new puzzle. Open it again.');
      const p = puzzleOf(d), n = Array.isArray(moves) ? moves.length : 0; need(n > 0 && n <= (p.m.length + 1) / 2, 'That move is not possible.');
      for (let i = 0; i < n - 1; i++) need(moves[i] === p.m[i * 2], 'That move is not possible.');
      const q = new Position(p.fen); for (const x of p.m.slice(0, (n - 1) * 2)) q.make(q.legal().find(k => uci(k) === x));
      const k = q.legal().find(x => uci(x) === moves[n - 1]); need(k !== undefined, 'That move is not possible.');
      q.make(k); const mate = !q.legal().length && q.inCheck(); // any checkmate is right
      if (!mate && moves[n - 1] !== p.m[(n - 1) * 2]) return { ok: false };
      if (!mate && n * 2 - 1 < p.m.length) return { ok: true, reply: p.m[n * 2 - 1] };
      const own = !helped.has(u.id + d);
      if (u.pday !== d) store.setUser(u.id, own ? { pday: d, pstreak: alive(u, d) + 1 } : { pday: d, pstreak: 0 });
      return { ok: true, done: true, own, streak: alive(store.user(u.id), d) };
    },
    puzzleHint(u, { day, n, full }) {
      const d = today(); need(day === d, 'There is a new puzzle. Open it again.'); const m = puzzleOf(d).m[n * 2]; need(m, 'No hint.');
      if (!full) return { from: m.slice(0, 2) };
      helped.add(u.id + d); return { m };
    },
    // Somebody offers to coach. Only fixed topics, no free text.
    coachMe(u, { on, topics, bio, days, parts }) {
      const t = Array.isArray(topics) ? TOPICS.filter(x => topics.includes(x)) : []; need(!on || t.length, 'Pick at least one thing you can teach.');
      if (on) { const old = obj(u, 'teach'), pick = (v, l) => (Array.isArray(v) ? l.filter(x => v.includes(x)) : null); put(u.id, 'teach', { ...old, bio: bio === undefined ? old.bio || '' : words(bio, 0, 300, 'The text about you'), days: pick(days, DAYS) || old.days || [], parts: pick(parts, PARTS) || old.parts || [] }); }
      store.setUser(u.id, { coach: on ? t.join(',') : null }); return { coach: on ? t : null };
    },
    coaches(u) {
      const list = store.teachers().filter(x => x.id !== u.id && (!hidden(x) || staff(u))).map(pageOf).sort((a, b) => b.online - a.online || (b.stars || 0) - (a.stars || 0) || b.elo - a.elo).slice(0, 100);
      const chats = [...Object.entries(obj(u, 'chats')).map(([id, c]) => ({ x: store.user(+id), c })), ...store.teachers().filter(x => x.id !== u.id).map(x => ({ x, c: obj(x, 'chats')[u.id] }))].filter(({ x, c }) => x && !x.banned && c?.log.length)
        .map(({ x, c }) => ({ ...card(x), online: online(x.id), last: c.log.at(-1).text, at: c.log.at(-1).at, fresh: c.log.at(-1).by !== u.id && c.log.at(-1).at > ((c.seen || {})[u.id] || 0) })).sort((a, b) => b.at - a.at);
      return { mine: u.coach ? u.coach.split(',') : null, asked: asks.has(u.id) ? store.user(asks.get(u.id).coach)?.name : null, page: { ...obj(u, 'teach'), flags: undefined, ...starsOf(u) }, chats, list };
    },
    teacher(u, { name }) {
      const x = teacher(name), t = obj(x, 'teach'); need(!hidden(x) || staff(u) || x.id === u.id, 'This page is being checked.');
      return { ...pageOf(x), news: t.news || [], me: x.id === u.id, given: obj(x, 'stars')[u.id] || 0, canRate: obj(x, 'taught', []).includes(u.id), flags: staff(u) ? (t.flags || []).length : undefined, flagged: (t.flags || []).includes(u.id) };
    },
    teacherPost(u, { text }) { // what a teacher does: short news on the own page
      need(u.coach, 'Become a coach first.'); const t = obj(u, 'teach'), n = words(text, 3, 240, 'A post'); need((t.news || []).filter(x => now() - x.at < 864e5).length < 10, 'That is enough for today.');
      put(u.id, 'teach', { ...t, news: [{ id: nextId++, at: now(), text: n }, ...(t.news || [])].slice(0, 20) }); return {};
    },
    teacherUnpost(u, { name, at }) { const x = teacher(name), t = obj(x, 'teach'); need(x.id === u.id || (staff(u) && (u.owner || !staff(x))), 'You cannot remove this.'); put(x.id, 'teach', { ...t, news: (t.news || []).filter(n => n.at !== at) }); return {}; },
    rateTeacher(u, { name, stars }) {
      const x = teacher(name); need(x.id !== u.id && obj(x, 'taught', []).includes(u.id), 'Take a lesson with this teacher first.'); need([1, 2, 3, 4, 5].includes(stars), 'Give 1 to 5 stars.');
      put(x.id, 'stars', { ...obj(x, 'stars'), [u.id]: stars }); return starsOf(store.user(x.id));
    },
    flagTeacher(u, { name }) { const x = teacher(name), t = obj(x, 'teach'); need(x.id !== u.id, 'That is you.'); put(x.id, 'teach', { ...t, flags: staff(u) ? [] : [...new Set([...(t.flags || []), u.id])] }); return {}; },
    clearTeacher(u, { name }) { const x = teacher(name); need(staff(u) && (u.owner || !staff(x)), 'You cannot remove this one.'); store.setUser(x.id, { coach: null, teach: null }); return {}; },
    chat(u, { name }) {
      const { t, s, all, other } = chatOf(u, name), c = all[s.id] || { log: [] }; if (c.log.length) { c.seen = { ...c.seen, [u.id]: now() }; put(t.id, 'chats', { ...all, [s.id]: c }); }
      return { with: { ...card(other), online: online(other.id) }, closed: !!c.closed, log: c.log.map(m => ({ mine: m.by === u.id, text: m.text, at: m.at })) };
    },
    // The same safe chat as in a lesson, because these two do not have to know each other.
    chatSay(u, { name, text }) {
      const { t, s, all, other } = chatOf(u, name), m = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 300) : ''; need(m, 'Type something first.');
      const bad = unsafe(m); need(!bad.length, `Not sent. Try it without: ${bad.slice(0, 4).join(', ').slice(0, 60)}`);
      const c = all[s.id] || { log: [] }; need(!c.closed, 'This chat was stopped.'); need(c.log.filter(x => x.by === u.id && now() - x.at < 60e3).length < 12, 'Not so fast. Wait a moment.');
      c.log = [...c.log, { by: u.id, text: m, at: now() }].slice(-60); c.seen = { ...c.seen, [u.id]: now() };
      const keep = Object.entries({ ...all, [s.id]: c }).sort((a, b) => b[1].log.at(-1).at - a[1].log.at(-1).at).slice(0, 60); put(t.id, 'chats', Object.fromEntries(keep));
      push(other.id, { t: 'dm', from: u.name }); return {};
    },
    chatStop(u, { name }) { const { t, s, all } = chatOf(u, name); need(all[s.id], 'There is no chat yet.'); put(t.id, 'chats', { ...all, [s.id]: { ...all[s.id], closed: u.id } }); return {}; },
    askCoach(u, { name }) {
      free(u); const c = store.userByName(String(name || '')); need(c?.coach && !c.banned && online(c.id) && c.id !== u.id, 'This coach is not online any more.');
      need(!inGame.has(c.id) && !lessons.has(c.id), 'This coach is busy. Try again later.'); need(!asks.has(u.id), 'You already asked a coach. Wait for the answer.');
      need(![...asks.values()].some(a => a.coach === c.id), 'Somebody else just asked this coach. Try again in a minute.');
      asks.set(u.id, { coach: c.id, at: now() }); push(c.id, { t: 'ask', from: card(u) }); return {};
    },
    unask(u) { const a = asks.get(u.id); if (a) { asks.delete(u.id); push(a.coach, { t: 'askGone' }); } return {}; },
    answerAsk(u, { name, yes }) {
      const s = store.userByName(String(name || '')), a = s && asks.get(s.id); need(a?.coach === u.id, 'This question is gone.');
      if (!yes) { asks.delete(s.id); push(s.id, { t: 'askEnd', why: `${u.name} has no time now.` }); return {}; }
      free(u); need(online(s.id) && !inGame.has(s.id) && !lessons.has(s.id), 'This player is not there any more.'); startLesson(u.id, s.id, false); return {};
    },
    // A lesson with somebody you know: the coach shares a secret code. Only these
    // lessons can use the microphone and the screen.
    lessonHost(u) {
      free(u); for (const [k, v] of tables) if (v === u.id) tables.delete(k);
      let code; do { code = Array.from({ length: 6 }, () => CODE[Math.random() * CODE.length | 0]).join(''); } while (tables.has(code)); tables.set(code, u.id); return { code };
    },
    lessonUnhost(u) { for (const [k, v] of tables) if (v === u.id) tables.delete(k); return {}; },
    lessonJoin(u, { code }) {
      free(u); const id = tables.get(String(code || '').toUpperCase().trim()); need(id && online(id) && !inGame.has(id) && !lessons.has(id), 'No lesson with that code. Check it with your coach.');
      need(id !== u.id, 'That is your own code. Send it to your student.'); startLesson(id, u.id, true); return {};
    },
    lessonMove(u, { m }) {
      const l = lessonOf(u); need(l.coach === u.id || l.may, 'The coach is showing something. Wait for your turn.');
      const all = l.pos.legal(), k = all.find(x => uci(x) === m); need(k !== undefined, 'That move is not possible.');
      keep(l); l.moves.push(l.pos.san(k, all)); l.pos.make(k); l.pos.st.length = 0; l.last = [m.slice(0, 2), m.slice(2, 4)]; wipe(l); showLesson(l); return {};
    },
    lessonBack(u) { const l = teach(u), h = l.hist.pop(); need(h, 'There is no move to take back.'); l.pos.load(h.fen); l.last = h.last; l.moves.length = h.n; wipe(l); showLesson(l); return {}; },
    lessonBoard(u, { fen }) { const l = teach(u); l.pos.load(fen ? fenOf(String(fen)) : START); l.last = null; l.moves = []; l.hist = []; wipe(l); showLesson(l); return {}; },
    lessonPowers(u) { const l = lessons.get(u.id); return { cheats: l?.coach === u.id && staff(u) && power(u) ? POWERS.map(({ run, board: b, ...x }) => x) : null }; },
    async lessonCheat(u, { id, sq }) {
      const l = teach(u), def = POWERS.find(c => c.id === id), pos = l.pos, mine = pos.turn; need(staff(u) && power(u) && def, 'Unknown request.');
      const at = t => { const q = new Position(pos.fen()); if (q.turn !== t) { q.turn = t; q.ep = -1; q.refresh(); } need(!q.inCheck(-t), 'Not possible while there is a check.'); return q.fen(); };
      const c = { me: mine, pos, b: pos.b, sq: picked(def, sq || [], pos, mine), g: {}, x: {}, think: (lines, asIs, enemy) => engines.analyse(asIs ? pos.fen() : at(enemy ? -mine : mine), { lines, ms: 400 }) };
      const before = pos.fen(); let r;
      try { r = await def.run(c); } catch (e) { pos.load(before); throw e instanceof Oops ? e : new Oops(e.message); }
      if (def.board) { const now2 = pos.b.slice(), turn = pos.turn, castle = pos.castle; pos.load(before); keep(l); pos.b.set(now2); pos.turn = turn; pos.castle = castle; pos.half = 0; pos.ep = -1; rebuild({ pos }, mine); l.last = null; wipe(l); showLesson(l); }
      return { arrows: r?.arrows, marks: r?.marks?.map(sqName), text: r?.text };
    },
    lessonModerate(u, { act }) {
      const l = teach(u); need(staff(u) && power(u) && ['nopic', 'kick', 'ban'].includes(act), 'Unknown request.');
      const x = store.user(l.student); need(!x.owner && !x.mod, 'You cannot do this to this player.');
      if (act === 'nopic') return store.delPic(x.id).then(() => { showPic(x.id); showLesson(l); return { text: 'The picture is gone.' }; });
      endLesson(l, 'The lesson is over.'); if (act === 'ban') ban(x.id, u.name); return { text: act === 'ban' ? `${x.name} is banned.` : `${x.name} was kicked.` };
    },
    lessonMay(u, { on }) { const l = teach(u); l.may = !!on; showLesson(l); return {}; },
    lessonDraw(u, { arrows }) {
      const l = lessonOf(u); need(Array.isArray(arrows) && arrows.length <= 30 && arrows.every(a => /^([a-h][1-8]){2}$/.test(a)), 'That is not an arrow.');
      l.arrows[l.coach === u.id ? 'coach' : 'student'] = arrows; showLesson(l); return {};
    },
    lessonSay(u, { i }) { const l = lessonOf(u); need(PHRASES[i], 'Unknown request.'); speak(l, u, PHRASES[i]); return {}; },
    // Free typing with somebody you know. With somebody you do not know every word
    // must be on the safe list (safechat.js).
    lessonText(u, { text }) {
      const l = lessonOf(u), t = typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 300) : ''; need(t, 'Type something first.');
      if (!l.friends) { const bad = unsafe(t); need(!bad.length, `Not sent. Try it without: ${bad.slice(0, 4).join(', ').slice(0, 60)}`); }
      speak(l, u, t); return {};
    },
    lessonEnd(u) { endLesson(lessonOf(u), `${u.name} ended the lesson.`); return {}; },
    lessonMic(u, { on }) { const l = lessonOf(u); need(l.friends, 'The microphone only works in a lesson with a code.'); l.mic[l.coach === u.id ? 'coach' : 'student'] = !!on; showLesson(l); return {}; },
    // A tenth of a second of sound for the other person. It is passed on, never kept.
    voice(u, { a }) { const l = lessonOf(u); need(l.friends && l.mic[l.coach === u.id ? 'coach' : 'student'] && typeof a === 'string' && a.length < 1600, 'Unknown request.'); push(l.coach === u.id ? l.student : l.coach, { t: 'voice', a }); return {}; },
    signal(u, { data }) { const l = lessonOf(u); need(l.friends, 'Microphone and screen only work in a lesson with a code.'); push(l.coach === u.id ? l.student : l.coach, { t: 'signal', data }); return {}; },
    // Gambits and tricks made by players. Three reports hide one until a moderator looks.
    posts(u) {
      return { list: store.posts().map(p => ({ p, a: store.user(p.uid) })).filter(({ p, a }) => a && !a.banned && ((p.flags || []).length < 3 || p.uid === u.id || staff(u))).sort((x, y) => y.p.at - x.p.at).slice(0, 300)
        .map(({ p, a }) => ({ id: p.id, name: p.name, idea: p.idea, kind: p.kind, side: p.side, line: p.line.split(' '), by: card(a), mine: p.uid === u.id, flags: staff(u) ? (p.flags || []).length : undefined, flagged: (p.flags || []).includes(u.id) })) };
    },
    addPost(u, { name, idea, kind, side, line }) {
      const str = v => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : ''), n = str(name), i = str(idea);
      need(/^[\p{L}\p{N} '’!?&+-]{3,40}$/u.test(n), 'Give it a name of 3 to 40 letters.'); need(i.length >= 10 && i.length <= 240, 'Tell the idea in 10 to 240 letters.');
      for (const t of [n, i]) { const why = rudeOrPrivate(t); need(!why, why); }
      need(['Gambit', 'Attack', 'Defence', 'Trick'].includes(kind) && ['w', 'b'].includes(side), 'Unknown request.');
      need(Array.isArray(line) && line.length >= 3 && line.length <= 60, 'Play at least 3 moves on the board first.');
      const p = new Position(START); for (const m of line) { const k = p.legal().find(x => uci(x) === m); need(k !== undefined, 'One of the moves is not possible.'); p.make(k); }
      const mine = store.posts().filter(x => x.uid === u.id); need(mine.length < 30, 'You have 30 already. Remove an old one first.'); need(mine.filter(x => now() - x.at < 864e5).length < 8, 'That is enough for today. Post more tomorrow.');
      const id = 'p' + token().replace(/[^A-Za-z0-9]/g, '').slice(0, 12); store.savePost(u.id, { id, name: n, idea: i, kind, side, line: line.join(' '), at: now(), flags: [] }); return { id };
    },
    delPost(u, { id }) {
      const p = store.posts().find(x => x.id === id), a = p && store.user(p.uid); need(p, 'This one is gone already.'); need(p.uid === u.id || (staff(u) && (u.owner || !staff(a))), 'You cannot remove this one.');
      store.delPost(p.uid, id); return {};
    },
    flagPost(u, { id }) { // a normal player reports it, a moderator says it is fine
      const p = store.posts().find(x => x.id === id); need(p && p.uid !== u.id, 'This one is gone already.');
      store.savePost(p.uid, { ...p, flags: staff(u) ? [] : [...new Set([...(p.flags || []), u.id])] }); return {};
    },
    lessons: u => ({ learned: store.learned(u.id) }),
    learned(u, { id }) { need(LESSONS.has(id), 'Unknown lesson.'); store.learn(u.id, id); return {}; },
    queue(u, { time }) { free(u); need(TIMES[time], 'Pick a time.'); dropRooms(u.id); queue.set(u.id, { time, since: now() }); return {}; },
    leaveQueue(u) { queue.delete(u.id); return {}; },
    host(u, { fen, time, color }) {
      free(u); queue.delete(u.id); dropRooms(u.id);
      let code; do { code = Array.from({ length: 6 }, () => CODE[Math.random() * CODE.length | 0]).join(''); } while (rooms.has(code));
      rooms.set(code, { uid: u.id, fen: fenOf(fen), time: timeOf(time), color }); return { code };
    },
    unhost(u) { dropRooms(u.id); return {}; },
    join(u, { code }) {
      free(u); const r = rooms.get(String(code || '').toUpperCase().trim());
      need(r && online(r.uid) && !inGame.has(r.uid), 'No match with that code. Check it with your friend.');
      need(r.uid !== u.id, 'That is your own code. Send it to a friend.');
      const hostWhite = r.color === 'w' || (r.color !== 'b' && Math.random() < 0.5);
      newGame({ kind: 'private', w: { uid: hostWhite ? r.uid : u.id }, b: { uid: hostWhite ? u.id : r.uid }, fen: r.fen, time: r.time }); return {};
    },

    move(u, { game: id, m }) {
      const g = game(u, id); need(g.p[side(g.pos.turn)].uid === u.id, 'It is not your turn.');
      need(typeof m === 'string' && /^[a-h][1-8][a-h][1-8][nbrq]?$/.test(m), 'That move is not possible.');
      if (g.x.free && u.id === g.owner && !legal(g).some(o => uci(o) === m)) playFree(g, m);
      else { if (u.id === g.owner) g.x.free = false; play(g, m); }
      return {};
    },
    resign(u, { game: id }) { const g = game(u, id); finish(g, g.p.w.uid === u.id ? -1 : 1, 'resignation'); return {}; },
    draw(u, { game: id }) {
      const g = game(u, id), s = g.p.w.uid === u.id ? 'w' : 'b', o = g.p[s === 'w' ? 'b' : 'w'];
      need(!o.bot, 'Bots do not accept draws.');
      if (g.offer && g.offer !== s) finish(g, 0, 'both players agreed'); else { g.offer = s; show(g); }
      return {};
    },
    cheat: (u, { game: id, id: ch, sq, name, more }) => cheat(u, game(u, id), ch, sq || [], name, more),

    boards: u => ({ boards: store.boards(u.id) }),
    saveBoard(u, { name, fen }) {
      need(store.boards(u.id).length < 40, 'You have 40 boards. Delete one first.');
      store.addBoard(u.id, String(name || '').trim().slice(0, 30) || 'My board', fenOf(String(fen))); return { boards: store.boards(u.id) };
    },
    delBoard(u, { id }) { store.delBoard(u.id, +id); return { boards: store.boards(u.id) }; },

    tours(u) {
      const t = now(), up = slots().filter(s => s.end > t).slice(0, 2);
      return { now: t, tours: up.map(s => { store.tour(s.id); const tb = store.tourTable(s.id); return { ...s, live: s.start <= t, joined: tb.some(r => r.uid === u.id && !r.out), left: tb.some(r => r.uid === u.id && r.out), table: withClub(tb.slice(0, 50).map(({ uid, out, ...r }) => r)), count: tb.length }; }), past: store.lastTours() };
    },
    joinTour(u, { id }) { need(slots().some(s => s.id === id && s.end > now()), 'That tournament is over.'); store.tour(id); store.joinTour(id, u.id); return {}; },
    // Works at any moment. A tournament game that is still going counts as a loss.
    leaveTour(u, { id }) {
      const g = inGame.get(u.id);
      if (g?.tid && g.tid === id) { g.left = u.id; finish(g, g.p.w.uid === u.id ? -1 : 1, 'player left the tournament'); }
      store.leaveTour(String(id), u.id); return {};
    },
  };

  return {
    // Handle one message on a connection. `c` needs send(obj).
    async handle(c, msg) {
      const re = msg?.id;
      try {
        const f = msg.t;
        let r;
        if (Object.hasOwn(open, f)) { if (c.uid) logout(c); if (f !== 'setEmail') { waiting.delete(c); } r = await open[f].call(c, msg.d || {}); } else {
          need(Object.hasOwn(authed, f), 'Unknown request.');
          const u = c.uid && store.user(c.uid); need(u, 'Please log in again.');
          r = await authed[f].call(c, u, msg.d || {});
        }
        if (c.closed && c.uid) logout(c);
        c.send({ re, ok: r || {} });
      } catch (e) {
        if (!(e instanceof Oops)) console.error(e);
        c.send({ re, err: e instanceof Oops ? e.message : 'Something went wrong. Try again.' });
      }
    },
    // A picture arrives over plain HTTP, with the login token of the player.
    async setPic(tok, mime, data) {
      if (tok) await store.refresh?.({ token: tok });
      const uid = tok && store.session(tok), u = uid && store.user(uid);
      if (!u || u.banned || (!u.verified && await mail?.on())) return false;
      await store.setPic(u.id, mime, data); showPic(u.id); return true;
    },
    close(c) { c.closed = true; waiting.delete(c); pendings.delete(c); if (c.uid) logout(c); },
    tick, stop() { stopped = true; },
    async seedOwner(pass, email) {
      const u = store.userByName(OWNER);
      if (!pass) return !!u;
      if (!u) store.addUser(OWNER, await hash(pass), 1);
      else if (!await verify(pass, u.pass)) { store.setUser(u.id, { pass: await hash(pass), owner: 1 }); store.delSessions(u.id); }
      const o = store.userByName(OWNER), e = email?.trim().toLowerCase();
      if (e && o.email !== e) store.setUser(o.id, { email: e, verified: 0 });
      return true;
    },
    _: { games, inGame, slots },
  };
}
