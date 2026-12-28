// ChessIt's own chess engine. It plays the weaker bots and every unusual board
// that Stockfish cannot take.
import { Position, SQUARES, mFrom, mTo, mPromo, uci } from './chess.js';

const VAL = [0, 100, 320, 330, 500, 950, 0, 1300, 220, 520, 1600];
const T = {
  1: [0,0,0,0,0,0,0,0, 50,50,50,50,50,50,50,50, 10,10,20,30,30,20,10,10, 5,5,10,25,25,10,5,5, 0,0,0,20,20,0,0,0, 5,-5,-10,0,0,-10,-5,5, 5,10,10,-20,-20,10,10,5, 0,0,0,0,0,0,0,0],
  2: [-50,-40,-30,-30,-30,-30,-40,-50, -40,-20,0,0,0,0,-20,-40, -30,0,10,15,15,10,0,-30, -30,5,15,20,20,15,5,-30, -30,0,15,20,20,15,0,-30, -30,5,10,15,15,10,5,-30, -40,-20,0,5,5,0,-20,-40, -50,-40,-30,-30,-30,-30,-40,-50],
  3: [-20,-10,-10,-10,-10,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,10,10,5,0,-10, -10,5,5,10,10,5,5,-10, -10,0,10,10,10,10,0,-10, -10,10,10,10,10,10,10,-10, -10,5,0,0,0,0,5,-10, -20,-10,-10,-10,-10,-10,-10,-20],
  4: [0,0,0,0,0,0,0,0, 5,10,10,10,10,10,10,5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, -5,0,0,0,0,0,0,-5, 0,0,0,5,5,0,0,0],
  5: [-20,-10,-10,-5,-5,-10,-10,-20, -10,0,0,0,0,0,0,-10, -10,0,5,5,5,5,0,-10, -5,0,5,5,5,5,0,-5, 0,0,5,5,5,5,0,-5, -10,5,5,5,5,5,0,-10, -10,0,5,0,0,0,0,-10, -20,-10,-10,-5,-5,-10,-10,-20],
  6: [-30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -30,-40,-40,-50,-50,-40,-40,-30, -20,-30,-30,-40,-40,-30,-30,-20, -10,-20,-20,-20,-20,-20,-20,-10, 20,20,0,0,0,0,20,20, 20,30,10,0,0,10,30,20],
};
T[7] = T[10] = T[5]; T[8] = T[9] = T[2]; // amazon, camel, kangaroo, rabbit
const KE = [-50,-40,-30,-20,-20,-30,-40,-50, -30,-20,-10,0,0,-10,-20,-30, -30,-10,20,30,30,20,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,30,40,40,30,-10,-30, -30,-10,20,30,30,20,-10,-30, -30,-30,0,0,0,0,-30,-30, -50,-30,-30,-30,-30,-30,-30,-50];
const PASS = [0, 5, 10, 20, 40, 70, 120, 0];

export function evaluate(pos) {
  const b = pos.b;
  let s = 0, phase = 0, wb = 0, bb = 0;
  const wp = [9, 9, 9, 9, 9, 9, 9, 9, 9, 9], bp = [-1, -1, -1, -1, -1, -1, -1, -1, -1, -1]; // rearmost pawns, by file+1
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = b[r * 16 + f]; if (!p) continue;
    if (p === 1) { if (r < wp[f + 1]) wp[f + 1] = r; } else if (p === -1) { if (r > bp[f + 1]) bp[f + 1] = r; }
    else { const a = p < 0 ? -p : p; phase += a === 5 || a === 7 || a === 10 ? 4 : a === 4 ? 2 : a === 6 ? 0 : 1; if (p === 3) wb++; else if (p === -3) bb++; }
  }
  const mg = Math.min(phase, 24) / 24;
  for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
    const p = b[r * 16 + f]; if (!p) continue;
    if (p > 0) {
      const i = (7 - r) * 8 + f;
      s += VAL[p] + (p === 6 ? T[6][i] * mg + KE[i] * (1 - mg) : T[p][i]);
      if (p === 1 && bp[f] <= r && bp[f + 1] <= r && bp[f + 2] <= r) s += PASS[r];
      if (p === 4 && wp[f + 1] === 9) s += bp[f + 1] < 0 ? 20 : 10;
    } else {
      const q = -p, i = r * 8 + f;
      s -= VAL[q] + (q === 6 ? T[6][i] * mg + KE[i] * (1 - mg) : T[q][i]);
      if (q === 1 && wp[f] >= r && wp[f + 1] >= r && wp[f + 2] >= r) s -= PASS[7 - r];
      if (q === 4 && bp[f + 1] < 0) s -= wp[f + 1] === 9 ? 20 : 10;
    }
  }
  if (wb > 1) s += 30; if (bb > 1) s -= 30;
  return Math.round(s) * pos.turn + 10;
}

const MATE = 30000, SIZE = 1 << 18;
class Stop extends Error {}
const tk = new Int32Array(SIZE), tm = new Int32Array(SIZE), ts = new Int16Array(SIZE), td = new Int8Array(SIZE), tf = new Uint8Array(SIZE);

class Search {
  constructor(pos, ms) { this.p = pos; this.end = Date.now() + ms; this.n = 0; this.hist = new Int32Array(128 * 128); this.kill = []; this.rep = []; }
  tick() { if ((++this.n & 1023) === 0 && Date.now() > this.end) throw new Stop(); }
  order(ms, best, ply) {
    const b = this.p.b, k = this.kill[ply] || 0;
    const sc = ms.map(m => m === best ? 1e9 : b[mTo(m)] ? 1e7 + VAL[Math.abs(b[mTo(m)])] * 16 - Math.abs(b[mFrom(m)]) : mPromo(m) === 5 ? 9e6 : m === k ? 8e6 : this.hist[mFrom(m) * 128 + mTo(m)]);
    return ms.map((_, i) => i).sort((x, y) => sc[y] - sc[x]).map(i => ms[i]);
  }
  q(a, b, ply) {
    this.tick();
    const st = evaluate(this.p);
    if (st >= b || ply > 40) return st;
    if (st > a) a = st;
    const p = this.p, us = p.turn;
    for (const m of this.order(p.pseudo(true), 0, 99)) {
      if (!mPromo(m) && st + VAL[Math.abs(p.b[mTo(m)])] + 200 < a) continue;
      p.make(m);
      if (p.attacked(p.king(us), -us)) { p.undo(); continue; }
      const v = -this.q(-b, -a, ply + 1); p.undo();
      if (v > a) { a = v; if (a >= b) break; }
    }
    return a;
  }
  ab(d, a, b, ply, nul = true) {
    this.tick();
    const p = this.p, us = p.turn, chk = p.inCheck();
    if (p.half >= 100 || this.rep.includes(p.h1)) return 0;
    if (chk) d++;
    if (d <= 0) return this.q(a, b, ply);
    if (ply > 60) return evaluate(p);
    const i = p.h1 & (SIZE - 1);
    let best = 0;
    if (tk[i] === p.h2) {
      best = tm[i];
      if (td[i] >= d) { const v = ts[i]; if (Math.abs(v) < MATE - 200) { if (tf[i] === 0) return v; if (tf[i] === 1 && v >= b) return v; if (tf[i] === 2 && v <= a) return v; } }
    }
    if (nul && !chk && d >= 3 && b < MATE - 200 && this.heavy(us) && evaluate(p) >= b) {
      p.makeNull(); let v;
      try { v = -this.ab(d - 3, -b, -b + 1, ply + 1, false); } finally { p.undoNull(); }
      if (v >= b) return b;
    }
    let n = 0, top = -MATE * 2, tmv = 0; const a0 = a;
    this.rep.push(p.h1);
    for (const m of this.order(p.pseudo(), best, ply)) {
      const cap = p.b[mTo(m)];
      p.make(m);
      if (p.attacked(p.king(us), -us)) { p.undo(); continue; }
      n++;
      let v;
      if (n === 1) v = -this.ab(d - 1, -b, -a, ply + 1);
      else {
        const r = d >= 3 && n > 4 && !cap && !chk && !mPromo(m) ? (n > 12 ? 2 : 1) : 0;
        v = -this.ab(d - 1 - r, -a - 1, -a, ply + 1);
        if (v > a && (r || v < b)) v = -this.ab(d - 1, -b, -a, ply + 1);
      }
      p.undo();
      if (v > top) { top = v; tmv = m; }
      if (v > a) a = v;
      if (a >= b) { if (!cap) { this.kill[ply] = m; this.hist[mFrom(m) * 128 + mTo(m)] += d * d; } break; }
    }
    this.rep.pop();
    if (!n) return chk ? -MATE + ply : 0;
    tk[i] = p.h2; tm[i] = tmv; ts[i] = Math.max(-32000, Math.min(32000, top)); td[i] = d; tf[i] = top >= b ? 1 : top <= a0 ? 2 : 0;
    return top;
  }
  heavy(c) { const b = this.p.b; for (const s of SQUARES) { const x = b[s] * c; if (x > 1 && x !== 6) return true; } return false; }
}

// Best `lines` moves: [{m, uci, score}] with the score in centipawns for the mover.
export function analyse(fen, { ms = 500, depth = 30, lines = 1, avoid = [] } = {}) {
  let pos = new Position(fen);
  let moves = pos.legal().map(m => ({ m, uci: uci(m), score: 0 }));
  if (avoid.length) { const f = moves.filter(x => !avoid.includes(x.uci)); if (f.length) moves = f; }
  if (moves.length < 2) return moves;
  const s = new Search(pos, ms);
  s.rep.push(pos.h1);
  let out = moves;
  try {
    for (let d = 1; d <= depth; d++) {
      const cur = [], got = [];
      for (const x of out) {
        // Need the exact score only for moves that may enter the top `lines`.
        const a = got.length >= lines ? got[lines - 1] : -MATE * 2;
        pos.make(x.m);
        const v = -s.ab(d - 1, -MATE * 2, -a, 1);
        pos.undo();
        cur.push({ ...x, score: v }); got.push(v); got.sort((p, q) => q - p);
      }
      out = cur.map((x, i) => [x, i]).sort((p, q) => q[0].score - p[0].score || p[1] - q[1]).map(x => x[0]);
      if (Math.abs(out[0].score) > MATE - 200) break;
    }
  } catch (e) { if (!(e instanceof Stop)) throw e; }
  return out.slice(0, lines);
}

const gauss = () => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random());
//   elo: [chance of a random move, depth, noise in centipawns, chance to look at captures]
// Tuned with test/ladder.mjs so that 1300 lines up with Stockfish set to 1400.
const LEVEL = {
  100: [.42, 1, 240, 0], 200: [.34, 1, 205, 0], 300: [.27, 1, 170, .1], 400: [.23, 1, 155, .25], 500: [.20, 1, 140, .45],
  600: [.18, 1, 130, .65], 700: [.16, 1, 115, .85], 800: [.13, 1, 100, 1], 900: [.10, 2, 100, 1], 1000: [.08, 2, 85, 1],
  1100: [.055, 2, 65, 1], 1200: [.045, 2, 55, 1], 1300: [.035, 2, 45, 1],
};
const pick = a => a[Math.random() * a.length | 0];

export function botMove(fen, elo, avoid = []) {
  const pos = new Position(fen);
  let moves = pos.legal();
  const f = moves.filter(m => !avoid.includes(uci(m))); if (f.length) moves = f;
  if (!moves.length) return null;
  const L = LEVEL[elo];
  if (!L) {
    const depth = 3 + Math.floor((elo - 1400) / 220);
    return analyse(fen, { ms: 150 + (elo - 1400) * 1.4, depth: elo >= 2300 ? 30 : depth, avoid })[0].uci;
  }
  const [rand, depth, noise, sees] = L, quiet = Math.random() < sees;
  if (Math.random() < rand) return uci(pick(moves));
  const s = new Search(pos, 1500);
  let best = null, bv = -Infinity;
  try {
    for (const m of moves) {
      pos.make(m);
      let v;
      if (!pos.legal().length) v = pos.inCheck() ? MATE : 0;
      else v = depth === 1 && !quiet ? -evaluate(pos) : -s.ab(depth - 1, -MATE * 2, MATE * 2, 1);
      pos.undo();
      v += gauss() * noise;
      if (v > bv) { bv = v; best = m; }
    }
  } catch (e) { if (!(e instanceof Stop)) throw e; }
  return uci(best || pick(moves));
}
