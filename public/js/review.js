// Rates moves: brilliant, best, mistake... Stockfish does the work, in a worker
// inside the player's own browser.
import { Position, START, uci, mFrom, mTo, mFlag } from './chess.js';
import { OPENINGS } from './openings.js';

// kind: [sign, name, colour, sentence]
export const KINDS = {
  brilliant: ['!!', 'Brilliant', '#17b3a6', 'is a brilliant move!'], great: ['!', 'Great', '#4d8fd9', 'is a great move!'], best: ['★', 'Best', '#6fbf45', 'is the best move'],
  excellent: ['✓', 'Excellent', '#7fb069', 'is an excellent move'], good: ['·', 'Good', '#8fa58a', 'is a good move'], book: ['B', 'Book', '#b3895c', 'is a known opening move'], forced: ['→', 'Forced', '#8b978f', 'was the only move'],
  inaccuracy: ['?!', 'Inaccuracy', '#e2b23c', 'is not the best'], mistake: ['?', 'Mistake', '#e5862b', 'is a mistake'], miss: ['✕', 'Miss', '#e0655c', 'misses a chance'], blunder: ['??', 'Blunder', '#cf3226', 'is a blunder'],
};
const VAL = [0, 1, 3, 3, 5, 9, 0, 12, 2, 5, 15];

// Stockfish needs a board that could come from a real game.
export function normalArmy(fen) {
  if (/[aghc]/i.test(fen.split(' ')[0])) return false; // special pieces
  const rows = fen.split(' ')[0], n = c => rows.split(c).length - 1;
  return [['P', 'NBRQ'], ['p', 'nbrq']].every(([p, o]) => n(p) + Math.max(0, n(o[0]) - 2) + Math.max(0, n(o[1]) - 2) + Math.max(0, n(o[2]) - 2) + Math.max(0, n(o[3]) - 1) <= 8);
}

let worker = null, job = null, chain = Promise.resolve(), broken = false; const cache = new Map();
function engine() {
  if (worker) return;
  worker = new Worker(new URL('../engine/stockfish-19-lite-single.js', import.meta.url));
  worker.onmessage = e => { for (const l of String(e.data).split('\n')) job?.line(l); };
  worker.onerror = () => { broken = true; job?.fail(); };
  worker.postMessage('uci'); worker.postMessage('setoption name MultiPV value 2');
}
// { best, cp, second } for the side to move. Mate counts as a very high number.
export function evaluate(fen) {
  if (cache.has(fen)) return cache.get(fen);
  const p = new Position(fen), all = p.legal();
  const r = !all.length ? Promise.resolve({ best: null, cp: p.inCheck() ? -10000 : 0, second: null }) : chain = chain.catch(() => {}).then(() => new Promise((ok, no) => {
    if (broken || !normalArmy(fen)) { no(new Error('no rating')); return; }
    engine(); const got = [], t = setTimeout(() => { worker.terminate(); worker = null; job = null; no(new Error('slow')); }, 12000);
    job = {
      fail() { clearTimeout(t); job = null; no(new Error('engine')); },
      line(l) {
        const m = l.match(/ multipv (\d) score (cp|mate) (-?\d+).* pv (\S+)/); if (m) got[m[1] - 1] = { m: m[4], cp: m[2] === 'cp' ? +m[3] : (+m[3] > 0 ? 10000 : -10000) - +m[3] * 10 };
        if (l.startsWith('bestmove')) { clearTimeout(t); job = null; got[0] ? ok({ best: got[0].m, cp: got[0].cp, second: got[1]?.cp ?? null }) : no(new Error('empty')); }
      },
    };
    worker.postMessage('position fen ' + fen); worker.postMessage('go depth 13 movetime 900');
  }));
  cache.set(fen, r); r.catch(() => cache.delete(fen)); if (cache.size > 900) cache.delete(cache.keys().next().value);
  return r;
}

// Chance to win, 0 to 100, from a score (the formula Lichess publishes).
export const chance = cp => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * Math.max(-1500, Math.min(1500, cp)))) - 1);
export const accuracy = l => l.length ? Math.max(0, Math.min(100, l.reduce((s, x) => s + Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * x) - 3.1669)), 0) / l.length)) : null;

// What the side to move wins by taking on this square, if both take back wisely.
function wins(p, sq) {
  const l = p.legal().filter(m => mTo(m) === sq && p.b[sq]); if (!l.length) return 0;
  const m = l.sort((a, b) => VAL[Math.abs(p.b[mFrom(a)])] - VAL[Math.abs(p.b[mFrom(b)])])[0], v = VAL[Math.abs(p.b[sq])];
  p.make(m); const r = Math.max(0, v - wins(p, sq)); p.undo(); return r;
}
// Did this move offer real material (two points or more)?
function sacrifice(p, m) {
  const us = p.turn, took = mFlag(m) === 1 ? 1 : VAL[Math.abs(p.b[mTo(m)])]; p.make(m); let most = 0;
  for (let s = 0; s < 128; s++) if (!(s & 0x88) && p.b[s] * us > 1 && p.b[s] * us < 6) most = Math.max(most, wins(p, s));
  p.undo(); return most - took >= 2;
}
// The move between two positions, or null when the board changed in another way.
export function moveBetween(a, b) {
  if (!a || !b?.last) return null; const p = new Position(a.fen), want = b.fen.split(' ').slice(0, 2).join(' '), from = b.last.join('');
  for (const m of p.legal()) if (uci(m).startsWith(from)) { p.make(m); const same = p.fen().split(' ').slice(0, 2).join(' ') === want; p.undo(); if (same) return m; }
  return null;
}
const inBook = (line, i) => {
  if (line[0]?.fen !== START) return false; const u = []; for (let k = 1; k <= i; k++) { const m = moveBetween(line[k - 1], line[k]); if (m === null) return false; u.push(uci(m)); }
  return OPENINGS.some(o => o.group !== 'tr' && o.key >= i && u.every((x, k) => o.line[k] === x));
};
// Rates move number i (1 = the first). `prevLoss` is what the opponent gave away just before.
export async function rate(line, i, prevLoss = 0) {
  const m = moveBetween(line[i - 1], line[i]); if (m === null) return null;
  const p = new Position(line[i - 1].fen), all = p.legal(), a = await evaluate(line[i - 1].fen), b = await evaluate(line[i].fen);
  const isBest = a.best === uci(m), top = chance(a.cp), now = isBest ? top : Math.min(top, chance(-b.cp)), loss = Math.max(0, top - now);
  let kind;
  if (inBook(line, i)) kind = 'book';
  else if (all.length === 1) kind = 'forced';
  else if (b.best === null && b.cp < 0) kind = 'best'; // checkmate
  else if (isBest || loss < 1) {
    const other = a.second === null ? 0 : chance(a.second), took = p.b[mTo(m)], back = took && line[i - 1].last?.[1] === line[i].last[1];
    kind = now >= 50 && other < 96 && sacrifice(p, m) ? 'brilliant' : isBest && !back && now >= 45 && top - other >= 15 ? 'great' : isBest ? 'best' : 'excellent';
  } else if (loss < 2.5) kind = 'excellent';
  else if (loss < 6) kind = 'good';
  else if (prevLoss >= 12 && loss >= 10 && now >= 40) kind = 'miss';
  else kind = loss < 11 ? 'inaccuracy' : loss < 21 ? 'mistake' : 'blunder';
  return { kind, loss, best: isBest ? null : a.best };
}
