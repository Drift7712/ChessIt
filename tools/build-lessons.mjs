// Builds public/js/openings.js from tools/lessons.txt and the Lichess openings
// list (CC0). Short lines are carried on with Stockfish so there is something to
// practise. Run: node tools/build-lessons.mjs <folder with a.tsv ... e.tsv>
import fs from 'node:fs';
import { Position, uci } from '../public/js/chess.js';
import { createEngines } from '../server/engines.js';
const dir = process.argv[2], book = new Map(), all = [];
for (const f of 'abcde') for (const l of fs.readFileSync(`${dir}/${f}.tsv`, 'utf8').split('\n').slice(1)) {
  const [eco, name, pgn] = l.split('\t'); if (!pgn) continue;
  const m = pgn.trim().split(/\s+/).filter(x => !/^\d+\.+$/.test(x)); all.push({ eco, name, m });
  if (!book.has(name) || book.get(name).m.length > m.length) book.set(name, { eco, m });
}
const strip = s => s.replace(/[+#]/g, ''), bad = [], out = []; let g = '';
for (const l of fs.readFileSync(new URL('./lessons.txt', import.meta.url), 'utf8').split('\n')) {
  if (!l || l[0] === '#') continue; if (l[0] === '[') { g = l.slice(1, 3); continue; }
  let [name, side, who, idea, moves] = l.split('|'); const own = name[0] === '~'; if (own) name = name.slice(1);
  const b = own || moves ? { eco: book.get(name)?.eco || '', m: moves.split(' ') } : book.get(name);
  if (!b) { bad.push(name); continue; }
  const p = new Position(), u = [];
  for (const s of b.m) { const L = p.legal(), k = L.find(m => strip(p.san(m, L)) === strip(s)); if (k === undefined || (moves && p.san(k, L) !== s)) { bad.push(`${name}: ${s}`); break; } u.push(uci(k)); p.make(k); }
  const named = who[0] === '=';
  out.push({ id: name.normalize('NFD').replace(/[^\w\s-]/g, '').toLowerCase().trim().replace(/\s+/g, '-').slice(0, 70), g, name, side, who: named ? who.slice(1) : who, named, idea, eco: b.eco, key: u.length, u, own });
}
if (bad.length) { console.log('NOT FOUND:\n' + bad.join('\n')); if (!process.argv.includes('--force')) process.exit(1); }
const E = createEngines(), MIN = 10;
await Promise.all(out.map(async o => {
  if (o.own) return;
  while (o.u.length < MIN || (o.u.length % 2 === 1) !== (o.side === 'w')) {
    const p = new Position(); for (const m of o.u) p.make(p.legal().find(x => uci(x) === m));
    if (!p.legal().length) break;
    o.u.push((await E.analyse(p.fen(), { ms: 110 }))[0].uci);
  }
}));
E.close();
const rows = out.map(o => JSON.stringify([o.id, o.g, o.name, o.side, o.who, +o.named, o.idea, o.eco, o.key, o.u.join(' ')]));
fs.writeFileSync(new URL('../public/js/openings.js', import.meta.url), `// Made by tools/build-lessons.mjs. Opening names and moves: Lichess openings list (CC0).
// key = how many half-moves belong to the opening; the rest is a good way to go on.
export const OPENINGS = [
${rows.join(',\n')}
].map(([id, group, name, side, who, named, idea, eco, key, line]) => ({ id, group, name, side, who, named: !!named, idea, eco, key, line: line.split(' ') }));
`);
console.log(out.length, 'lessons', new Set(out.map(o => o.id)).size, 'ids'); process.exit();
