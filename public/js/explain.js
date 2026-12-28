// Puts a move into words. Used in lessons and by the coaches during a game.
import { Position, uci, mFrom, mTo, mPromo, mFlag, sqName } from './chess.js';
const NAME = ['', 'pawn', 'knight', 'bishop', 'rook', 'queen', 'king', 'amazon', 'kangaroo', 'rabbit', 'camel'], VAL = [0, 1, 3, 3, 5, 9, 0, 12, 2, 5, 15];
const CENTRE = new Set(['d4', 'e4', 'd5', 'e5']);
export const pieceOn = (fen, sq) => { const p = new Position(fen), i = 'abcdefgh'.indexOf(sq[0]) + (sq[1] - 1) * 16; return NAME[Math.abs(p.b[i])]; };

export function explain(fen, mv) {
  const p = new Position(fen), all = p.legal(), m = all.find(x => uci(x) === mv);
  if (m === undefined) return '';
  const us = p.turn, f = mFrom(m), t = mTo(m), pc = Math.abs(p.b[f]), cap = mFlag(m) === 1 ? 1 : Math.abs(p.b[t]), san = p.san(m, all), to = sqName(t), why = [];
  if (san.endsWith('#')) return `${san} is checkmate!`;
  if (mFlag(m) === 2) why.push('castles, so the king is safer and the rook joins in');
  else if (cap) why.push(`the ${NAME[pc]} takes the ${NAME[cap]} on ${to}`);
  if (mPromo(m)) why.push(`the pawn becomes a ${NAME[mPromo(m)]}`);
  p.make(m);
  if (san.endsWith('+')) why.push('gives check');
  // What does the moved piece attack now?
  const q = new Position(p.fen()); q.turn = us; q.ep = -1; q.refresh();
  const hit = q.pseudo(true).filter(x => mFrom(x) === t && q.b[mTo(x)]).map(x => ({ v: Math.abs(q.b[mTo(x)]), s: mTo(x) }))
    .filter(x => VAL[x.v] > VAL[pc] || !q.attacked(x.s, -us)).sort((a, b) => VAL[b.v] - VAL[a.v]);
  if (hit.length > 1) why.push(`attacks the ${NAME[hit[0].v]} on ${sqName(hit[0].s)} and the ${NAME[hit[1].v]} on ${sqName(hit[1].s)} at once`);
  else if (hit.length) why.push(`attacks the ${NAME[hit[0].v]} on ${sqName(hit[0].s)}`);
  if (!why.length) {
    const home = us > 0 ? 0 : 7;
    if (pc === 1) why.push(CENTRE.has(to) ? 'takes space in the centre' : 'cd'.includes(to[0]) || 'ef'.includes(to[0]) ? 'supports the centre' : 'gains space on the side');
    else if ((pc === 2 || pc === 3) && f >> 4 === home) why.push(`brings the ${NAME[pc]} into the game`);
    else why.push(`moves the ${NAME[pc]} to a new square`);
  }
  return `${san}: ${why.length > 1 ? `${why.slice(0, -1).join(', ')} and ${why.at(-1)}` : why[0]}.`;
}
