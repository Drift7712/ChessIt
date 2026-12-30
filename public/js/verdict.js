// The story of a game in two or three sentences, from the ratings of the moves.
import { accuracy } from './review.js';
const name = l => (l >= 86 ? 'good' : l >= 68 ? 'fine' : 'bad');
// mine = [{ i, kind, loss, san, best }] of one player in order; result: 'win' | 'loss' | 'draw' | 'none'
export function verdict(mine, theirs, result) {
  const real = mine.filter(m => m.kind !== 'book' && m.kind !== 'forced'), out = [], count = k => mine.filter(m => m.kind === k).length;
  if (mine.length < 4 || !real.length) return [result === 'win' ? 'That was quick! Play a longer game to get a real review.' : 'This game was too short for a real review.'];
  const third = Math.max(1, Math.ceil(mine.length / 3)), part = k => { const l = mine.slice(k * third, k === 2 ? undefined : (k + 1) * third).filter(m => m.kind !== 'forced').map(m => (m.kind === 'book' ? 0 : m.loss)); return l.length ? accuracy(l) : null; };
  const all = accuracy(real.map(m => m.loss)), [a, b, c] = [0, 1, 2].map(k => name(part(k) ?? all)), won = result === 'win', lost = result === 'loss';
  if (a !== 'bad' && b !== 'bad' && c === 'bad') out.push(won ? 'You started strong and got sloppy at the end, but you still won.' : 'You started strong, but it ended badly.');
  else if (a === 'bad' && c === 'good') out.push(won ? 'A shaky start, and then a great comeback!' : 'You started badly, but you fought back well.');
  else if (a !== 'bad' && b === 'bad' && c !== 'bad') out.push(won ? 'Good start and good finish. You only got lost for a while in the middle.' : 'The start was good, but you lost your way in the middle of the game.');
  else if (a === 'bad' && b === 'bad' && c === 'bad') out.push(won ? 'A wild game with many mistakes, but the win is yours!' : 'A hard game for you. Take more time before every move.');
  else if (all >= 90) out.push(won ? 'Excellent from the first move to the last!' : lost ? 'You played really well. Your opponent was just a little better.' : 'Very well played.');
  else if (a === 'bad') out.push(won ? 'The start was weak, but after that you took over.' : 'The start went wrong, and that was hard to repair.');
  else out.push(won ? 'A solid win with a few small slips.' : lost ? 'You kept up well, but a few moves cost you the game.' : 'A solid game with some ups and downs.');
  const star = mine.find(m => m.kind === 'brilliant') || mine.find(m => m.kind === 'great'), worst = real.reduce((x, m) => (m.loss > (x?.loss || 0) ? m : x), null), gift = theirs.reduce((x, m) => (m && m.loss > (x?.loss || 0) ? m : x), null), no = m => Math.ceil(m.i / 2);
  if (star) out.push(star.kind === 'brilliant' ? `Your ${star.san} on move ${no(star)} was brilliant!` : `Your best moment: ${star.san} on move ${no(star)}.`);
  if (worst && worst.loss >= 18) out.push(`${lost ? 'The turning point was' : 'Be careful with moves like'} ${worst.san} on move ${no(worst)}${worst.best ? `. ${worst.best} was better` : ''}.`);
  else if (won && gift && gift.loss >= 18) out.push(`You used the mistake ${gift.san} on move ${no(gift)} well.`);
  if (count('miss') > 1) out.push(`You missed ${count('miss')} chances, so look twice after a mistake of the other player.`);
  else if (count('book') >= 5 && a === 'good') out.push('You know your opening well.');
  return out.slice(0, 3);
}
