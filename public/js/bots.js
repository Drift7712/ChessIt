// The 35 bots, weakest first. `say` describes how they play.
// Portraits: pawns for beginners up to kings for the strongest.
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
The Grandmaster|Knows every opening you know.
Maximilian|Turns a tiny plus into a win.
Valentina|Calculates ten moves deep.
Sebastian|Defends positions that look lost.
Anastasia|Attacks without taking risks.
Alexander|Stronger than almost every human.
Cassandra|Sees your plan before you do.
Ulysses|Stronger than any human ever was.
Athena|Never forgets, never gets tired.
Prometheus|Finds moves nobody understands.
The Oracle|The very last one. Nobody beats it. Yet.`;
const SETS = ['staunton', 'steel', 'jade', 'royal', 'club'], TOP = ['gold', 'crystal', 'samurai', 'cyborg', 'demonic'];
export const LEVELS = ['Beginner', 'Casual', 'Club player', 'Expert', 'Master', 'Legend', 'Machine'];
// The real thing: OpenAI's model, asked for every move. No ELO, because nobody knows it.
export const GPT = { id: 'gpt', elo: '?', name: 'ChatGPT', say: 'A real AI from OpenAI. It thinks in words, so it plays strange moves sometimes.', set: 'cyborg', piece: 'q' };
export const BOTS = B.split('\n').map((l, i) => {
  const [name, say] = l.split('|');
  return { id: i + 1, elo: (i + 1) * 100, name, say, level: LEVELS[i / 5 | 0], set: (i < 30 ? SETS : TOP)[i % 5], piece: 'PNBRQKK'[i / 5 | 0] };
});
