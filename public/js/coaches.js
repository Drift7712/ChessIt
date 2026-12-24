// The coaches. Each one teaches a group of lessons from openings.js.
export const COACHES = [
  { id: 'rosa', name: 'Coach Rosa', set: 'royal', piece: 'P', group: 'wg', topic: 'Gambits for White', say: 'Give a pawn, get an attack. I will show you when it works.' },
  { id: 'viggo', name: 'Coach Viggo', set: 'steel', piece: 'n', group: 'bg', topic: 'Gambits for Black', say: 'Black can attack too. Surprise them early.' },
  { id: 'amir', name: 'Coach Amir', set: 'jade', piece: 'q', group: 'at', topic: 'Attacks', say: 'Every piece points at the king. Then we strike.' },
  { id: 'ingrid', name: 'Coach Ingrid', set: 'staunton', piece: 'K', group: 'wo', topic: 'Openings for White', say: 'A good start makes the whole game easier.' },
  { id: 'bernard', name: 'Coach Bernard', set: 'club', piece: 'R', group: 'bd', topic: 'Defences for Black', say: 'Stand firm first. Your chance will come.' },
  { id: 'lucia', name: 'Coach Lucia', set: 'gold', piece: 'B', group: 'tr', topic: 'Traps and famous games', say: 'Learn these and you will never fall for them.' },
];
export const coachById = id => COACHES.find(c => c.id === id);
