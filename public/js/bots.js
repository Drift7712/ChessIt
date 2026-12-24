// The 25 bots, weakest first. `say` describes how they play.
// Portraits: pawns for beginners up to the king for the last bot.
const B = `Oliver|Just learned how the pieces move.
Emma|Likes to bring the queen out early.
Hugo|Often forgets to protect pieces.
Clara|Takes whatever is free.
Victor|Knows the first few opening moves.
Nora|Develops knights before bishops.
Felix|Looks for forks with the knight.
Iris|Castles early and stays safe.
Leon|Attacks as soon as possible.
Alma|Patient, waits for your mistake.
Arthur|Solid pawns, few weak spots.
Vera|Enjoys long diagonals.
Edgar|Rarely leaves a piece undefended.
Sofia|Sees two-move tactics quickly.
Conrad|Trades pieces, then wins the endgame.
Helena|Puts rooks on open files.
Anton|Sharp openings, sharper tactics.
Beatrix|Slowly takes away your good squares.
Roland|Sacrifices when it works.
Isolde|Precise in the endgame.
Casimir|Punishes every small mistake.
Octavia|Calm under attack, deadly after.
Leopold|Plays for a tiny edge and keeps it.
Seraphina|Almost no weaknesses.
The Grandmaster|The last one. Good luck.`;
const SETS = ['staunton', 'steel', 'jade', 'royal', 'club'];
export const LEVELS = ['Beginner', 'Casual', 'Club player', 'Expert', 'Master'];
export const BOTS = B.split('\n').map((l, i) => {
  const [name, say] = l.split('|');
  return { id: i + 1, elo: (i + 1) * 100, name, say, level: LEVELS[i / 5 | 0], set: SETS[i % 5], piece: i === 24 ? 'K' : 'PNBRQ'[i / 5 | 0] };
});
