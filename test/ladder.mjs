// Plays neighbouring bots against each other to check that each is stronger.
// Run: node test/ladder.mjs [games per pair] [step in ELO] [highest ELO]
import { createEngines } from '../server/engines.js';
import { Position, uci } from '../public/js/chess.js';
const E = createEngines(), G = +process.argv[2] || 20, STEP = +process.argv[3] || 200;
const play = async (w, b) => {
  const p = new Position(), seen = {};
  for (let i = 0; i < 300; i++) {
    const l = p.legal(); if (!l.length) return p.inCheck() ? -p.turn : 0;
    if (p.half >= 100 || p.insufficient() || (seen[p.key()] = (seen[p.key()] || 0) + 1) > 2) return 0;
    const u = i < 2 ? uci(l[Math.random() * l.length | 0]) : await E.bot(p.fen(), p.turn > 0 ? w : b);
    p.make(l.find(m => uci(m) === u));
  }
  return 0;
};
const pairs = []; for (let e = 100; e + STEP <= (+process.argv[4] || 2500); e += STEP) pairs.push([e, e + STEP]);
await Promise.all(pairs.map(async ([a, b]) => {
  let s = 0;
  await Promise.all(Array.from({ length: G }, async (_, i) => { const r = i % 2 ? await play(a, b) * -1 : await play(b, a); s += (r + 1) / 2; }));
  console.log(`${b} vs ${a}: ${(100 * s / G).toFixed(0)}%`);
}));
E.close(); process.exit();
