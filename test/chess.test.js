import test from 'node:test';
import assert from 'node:assert/strict';
import { Position, checkFen, START } from '../public/js/chess.js';
const perft = (p, d) => { const l = p.legal(); if (d === 1) return l.length; let n = 0; for (const m of l) { p.make(m); n += perft(p, d - 1); p.undo(); } return n; };
// Published perft counts: if these match, move generation is right.
for (const [fen, d, n] of [
  [START, 4, 197281],
  ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', 3, 97862],
  ['8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', 5, 674624],
  ['r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', 4, 422333],
  ['rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', 4, 2103487],
]) test(`perft ${fen}`, () => { const p = new Position(fen), k = p.fen(), h = [p.h1, p.h2]; assert.equal(perft(p, d), n); assert.equal(p.fen(), k); assert.deepEqual([p.h1, p.h2], h); });
test('hash stays in step with the board', () => {
  const p = new Position();
  for (let i = 0; i < 300; i++) { const l = p.legal(); if (!l.length) break; p.make(l[(i * 7919) % l.length]); const q = new Position(p.fen()); assert.equal(q.key(), p.key()); assert.deepEqual([q.h1, q.h2], [p.h1, p.h2]); }
});
test('editor boards', () => {
  assert.equal(checkFen(START), '');
  assert.equal(checkFen('qqqqkqqq/pppppppp/8/8/PPPPPPPP/PPPPPPPP/PPPPPPPP/RNBQKBNR w KQ - 0 1'), '');
  assert.match(checkFen('8/8/8/8/8/8/8/K7 w - - 0 1'), /Black needs/);
  assert.match(checkFen('P3k3/8/8/8/8/8/8/K7 w - - 0 1'), /Pawns/);
  assert.match(checkFen('4k3/8/8/8/8/8/4R3/4K3 w - - 0 1'), /check/);
  assert.notEqual(checkFen('<img>'), '');
});
