// Makes server/puzzles.js from Lichess puzzles (CC0, public domain).
// Input: a JSON list of { fen, m: [moves], r: rating, mate }, where the first
// move is the opponent's. Every puzzle is played through and its first answer is
// checked with Stockfish. Run: node tools/pack-puzzles.mjs <file.json> [how many]
import fs from 'node:fs';
import { Position, uci } from '../public/js/chess.js';
import { createEngines } from '../server/engines.js';
const all = JSON.parse(fs.readFileSync(process.argv[2])), want = +process.argv[3] || 730, E = createEngines();
let s = 77; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
for (let i = all.length - 1; i > 0; i--) { const j = rnd() * (i + 1) | 0; [all[i], all[j]] = [all[j], all[i]]; }
const out = []; let next = 0, bad = 0;
await Promise.all([0, 1, 2, 3].map(async () => {
  while (out.length < want && next < all.length) {
    const n = next++, z = all[n], p = new Position(z.fen), go = m => { const k = p.legal().find(x => uci(x) === m); if (k === undefined) return false; p.make(k); p.st.length = 0; return true; };
    if (!go(z.m[0])) { bad++; continue; }
    const fen = p.fen(), m = z.m.slice(1); if (!m.every(go)) { bad++; continue; }
    const mated = !p.legal().length && p.inCheck(); if (mated !== z.mate || m.length % 2 === 0) { bad++; continue; }
    const [best] = await E.analyse(fen, { lines: 1, ms: 130 }); if (best.uci !== m[0]) { bad++; continue; }
    out.push([n, [fen, z.m[0], m.join(' '), mated ? `mate${(m.length + 1) / 2}` : 'win', z.r]]);
  }
}));
const list = out.sort((a, b) => a[0] - b[0]).slice(0, want).map(x => x[1]);
fs.writeFileSync(new URL('../server/puzzles.js', import.meta.url), `// Puzzle of the day, one for every day. From the Lichess puzzle database (CC0),
// packed by tools/pack-puzzles.mjs. This file stays on the server, so nobody can
// look up the answer in the browser.
// [position, the move just played, the answer, 'mate2'.. or 'win', difficulty]
export const PUZZLES = [\n${list.map(p => JSON.stringify(p)).join(',\n')}\n].map(([fen, last, m, goal, elo]) => ({ fen, last, m: m.split(' '), goal, elo }));\n`);
console.log(list.length, 'puzzles,', bad, 'left out'); process.exit();
