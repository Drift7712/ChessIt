// Drift's cheat menu. This file never leaves the server: the list is sent only
// to the owner account, and the server checks the owner again on every use.
//
// need: 'own' | 'enemy' | 'empty' | 'any' = the owner taps that kind of square
//       (an array means two taps). Every `run` gets a context `c`:
//   c.g game, c.me +1/-1, c.b board, c.sq picked squares, c.pos position
import { SQUARES } from '../public/js/chess.js';

const rand = a => a[Math.random() * a.length | 0];
const each = (c, f) => { let n = 0; for (const s of SQUARES) { const p = c.b[s] * c.me; if (p && f(p, s)) n++; } if (!n) throw new Error('Nothing on the board for that cheat.'); };
const list = (c, f) => SQUARES.filter(s => f(c.b[s] * c.me, s));
const edge = s => s >> 4 === 0 || s >> 4 === 7;
const place = (c, s, p) => { if (Math.abs(p) === 1 && edge(s)) throw new Error('Pawns cannot stand on the first or last row.'); c.b[s] = p; };
const spawn = p => c => place(c, c.sq[0], p * c.me);
const turnAll = (from, to) => c => each(c, (p, s) => p === from && !(to === 1 && edge(s)) && (c.b[s] = to * c.me, true));
const wipe = t => c => each(c, (p, s) => p === -t && (c.b[s] = 0, true));
const need = (a, msg) => { if (!a.length) throw new Error(msg); return a; };
const clock = f => c => { if (!c.g.clock) throw new Error('This game has no clock.'); f(c, c.me > 0 ? 'w' : 'b', c.me > 0 ? 'b' : 'w'); };
const cap = v => Math.max(1000, Math.min(v, 5999000));

const C = (group, id, name, info, run, x = {}) => ({ group, id, name, info, run, ...x });
const board = { board: true };
export const CHEATS = [
  C('Menu', 'tiny', 'Small button', 'A tiny button in the top left corner that turns the cheats off and on (on/off)', c => c.tiny()),

  C('See', 'best', 'Best move', 'Shows the strongest move', async c => ({ arrows: (await c.think(1)).map(m => m.uci), text: 'Best move shown on the board.' })),
  C('See', 'top3', 'Top 3 moves', 'Shows three strong moves', async c => ({ arrows: (await c.think(3)).map(m => m.uci), text: 'Top 3 moves shown on the board.' })),
  C('See', 'score', 'Who is winning', 'Exact score of the position', async c => {
    const m = (await c.think(1, true))[0]; if (!m) return { text: 'No moves left.' };
    const v = m.score * c.pos.turn * c.me;
    return { text: Math.abs(v) > 29000 ? (v > 0 ? 'You have a forced checkmate.' : 'They have a forced checkmate.') : `${v >= 0 ? 'You are ahead' : 'You are behind'} by ${Math.abs(v / 100).toFixed(1)} pawns.` };
  }),
  C('See', 'plan', 'Read their mind', 'Shows what they want to play', async c => ({ arrows: (await c.think(1, false, true)).map(m => m.uci), text: 'That is the move they would like to play.' })),
  C('See', 'danger', 'Danger scan', 'Marks your pieces under attack', c => { const m = list(c, (p, s) => p > 0 && c.pos.attacked(s, -c.me)); return { marks: m, text: m.length ? `${m.length} of your pieces can be attacked.` : 'All your pieces are safe.' }; }),
  C('See', 'loot', 'Free loot', 'Marks undefended enemy pieces', c => { const m = list(c, (p, s) => p < 0 && p !== -6 && !c.pos.attacked(s, -c.me)); return { marks: m, text: m.length ? `${m.length} enemy pieces have no defender.` : 'Every enemy piece is defended.' }; }),
  C('See', 'spy', 'Player spy', 'Shows their full record', c => ({ text: c.spy() })),

  C('Autoplay', 'play1', 'Play best move', 'Plays one perfect move for you', c => c.playBest()),
  C('Autoplay', 'auto', 'Autopilot on/off', 'The engine plays all your moves', c => { c.x.auto = !c.x.auto; return { text: `Autopilot is ${c.x.auto ? 'on' : 'off'}.` }; }),

  C('Clock', 'm1', '+1 minute', 'More time for you', clock((c, a) => { c.g.clock[a] = cap(c.g.clock[a] + 60000); })),
  C('Clock', 'm5', '+5 minutes', 'A lot more time for you', clock((c, a) => { c.g.clock[a] = cap(c.g.clock[a] + 300000); })),
  C('Clock', 't30', 'Steal 30 seconds', 'From their clock to yours', clock((c, a, b) => { const n = Math.min(30000, c.g.clock[b] - 1000); if (n > 0) { c.g.clock[b] -= n; c.g.clock[a] += n; } })),
  C('Clock', 'half', 'Halve their time', 'Cuts their clock in two', clock((c, a, b) => { c.g.clock[b] = cap(c.g.clock[b] / 2); })),
  C('Clock', 'ten', 'Ten seconds left', 'Their clock drops to 0:10', clock((c, a, b) => { c.g.clock[b] = Math.min(c.g.clock[b], 10000); })),
  C('Clock', 'swapt', 'Swap clocks', 'You get their time, they get yours', clock((c, a, b) => { [c.g.clock[a], c.g.clock[b]] = [c.g.clock[b], c.g.clock[a]]; })),
  C('Clock', 'stop', 'Freeze my clock', 'Your time stops running (on/off)', clock(c => { c.x.noClock = !c.x.noClock; return { text: '' }; })),

  C('Summon', 'sp', 'Summon pawn', 'Tap an empty square', spawn(1), { need: 'empty', ...board }),
  C('Summon', 'sn', 'Summon knight', 'Tap an empty square', spawn(2), { need: 'empty', ...board }),
  C('Summon', 'sb', 'Summon bishop', 'Tap an empty square', spawn(3), { need: 'empty', ...board }),
  C('Summon', 'sr', 'Summon rook', 'Tap an empty square', spawn(4), { need: 'empty', ...board }),
  C('Summon', 'sq', 'Summon queen', 'Tap an empty square', spawn(5), { need: 'empty', ...board }),
  C('Summon', 'srand', 'Mystery drop', 'A random piece on a random square', c => { c.b[rand(need(list(c, (p, s) => !p && !edge(s)), 'The board is full.'))] = rand([1, 2, 3, 4, 5]) * c.me; }, board),
  C('Summon', 'wall', 'Pawn wall', 'Fills your pawn row', c => { const r = c.me > 0 ? 1 : 6, e = list(c, (p, s) => !p && s >> 4 === r); need(e, 'Your pawn row is already full.').forEach(s => { c.b[s] = c.me; }); }, board),
  C('Summon', 'back', 'Refill back row', 'New pieces on empty home squares', c => { const r = c.me > 0 ? 0 : 7, k = [4, 2, 3, 5, 5, 3, 2, 4]; need(list(c, (p, s) => !p && s >> 4 === r), 'Your back row is full.').forEach(s => { c.b[s] = k[s & 7] * c.me; }); }, board),
  C('Summon', 'revive', 'Revive', 'Brings back your last lost piece', c => { const p = c.x.lost.pop(); if (!p) throw new Error('You have not lost a piece yet.'); const home = c.me > 0 ? s => s >> 4 < 3 : s => s >> 4 > 4; c.b[rand(need(list(c, (q, s) => !q && home(s) && !edge(s)), 'No room to bring it back.'))] = p; }, board),

  C('Upgrade', 'up', 'Level up', 'Tap your piece: it gets one rank better', c => { const p = Math.abs(c.b[c.sq[0]]); if (p > 4) throw new Error('That piece is already the best.'); c.b[c.sq[0]] = (p + 1) * c.me; }, { need: 'own', ...board }),
  C('Upgrade', 'mkq', 'Make a queen', 'Tap your piece: it becomes a queen', c => { if (Math.abs(c.b[c.sq[0]]) === 6) throw new Error('Your king has to stay a king.'); c.b[c.sq[0]] = 5 * c.me; }, { need: 'own', ...board }),
  C('Upgrade', 'pq', 'Pawns to queens', 'All your pawns', turnAll(1, 5), board),
  C('Upgrade', 'pn', 'Pawns to knights', 'All your pawns', turnAll(1, 2), board),
  C('Upgrade', 'nq', 'Knights to queens', 'All your knights', turnAll(2, 5), board),
  C('Upgrade', 'br', 'Bishops to rooks', 'All your bishops', turnAll(3, 4), board),
  C('Upgrade', 'rq', 'Rooks to queens', 'All your rooks', turnAll(4, 5), board),

  C('Sabotage', 'del', 'Delete a piece', 'Tap any enemy piece', c => { c.b[c.sq[0]] = 0; }, { need: 'enemy', ...board }),
  C('Sabotage', 'delr', 'Lightning strike', 'Removes a random enemy piece', c => { c.b[rand(need(list(c, p => p < 0 && p !== -6), 'Only their king is left.'))] = 0; }, board),
  C('Sabotage', 'xq', 'Delete their queens', '', wipe(5), board),
  C('Sabotage', 'xr', 'Delete their rooks', '', wipe(4), board),
  C('Sabotage', 'xb', 'Delete their bishops', '', wipe(3), board),
  C('Sabotage', 'xn', 'Delete their knights', '', wipe(2), board),
  C('Sabotage', 'xp', 'Delete their pawns', '', wipe(1), board),
  C('Sabotage', 'xall', 'Lonely king', 'Only their king stays', c => each(c, (p, s) => p < 0 && p !== -6 && (c.b[s] = 0, true)), board),
  C('Sabotage', 'down', 'Shrink', 'Tap an enemy piece: it gets one rank worse', c => { const s = c.sq[0], p = Math.abs(c.b[s]); if (p === 1 || (p === 2 && edge(s))) c.b[s] = 0; else c.b[s] = -(p - 1) * c.me; }, { need: 'enemy', ...board }),
  C('Sabotage', 'qp', 'Queens to pawns', 'Their queens become pawns', c => each(c, (p, s) => p === -5 && (c.b[s] = edge(s) ? -2 * c.me : -c.me, true)), board),
  C('Sabotage', 'nocas', 'No castling', 'They can never castle this game', c => { c.pos.castle &= c.me > 0 ? 3 : 12; }, board),

  C('Steal', 'steal', 'Mind control', 'Tap an enemy piece: it joins you', c => { c.b[c.sq[0]] *= -1; }, { need: 'enemy', ...board }),
  C('Steal', 'stealq', 'Steal their queen', 'She works for you now', c => { c.b[rand(need(list(c, p => p === -5), 'They have no queen.'))] *= -1; }, board),
  C('Steal', 'stealr', 'Pickpocket', 'Steals a random piece', c => { c.b[rand(need(list(c, p => p < 0 && p !== -6), 'Only their king is left.'))] *= -1; }, board),
  C('Steal', 'swapall', 'Switch armies', 'You take over their whole position', c => { for (const s of SQUARES) if (c.b[s]) c.b[s] *= -1; const f = SQUARES.map(s => c.b[s]); SQUARES.forEach((s, i) => { c.b[s] = f[(7 - (i >> 3)) * 8 + (i & 7)]; }); c.pos.castle = ((c.pos.castle & 3) << 2) | (c.pos.castle >> 2); }, board),

  C('Move', 'tp', 'Teleport', 'Tap your piece, then an empty square', c => { place(c, c.sq[1], c.b[c.sq[0]]); c.b[c.sq[0]] = 0; }, { need: ['own', 'empty'], ...board }),
  C('Move', 'tpe', 'Shove', 'Tap an enemy piece, then an empty square', c => { place(c, c.sq[1], c.b[c.sq[0]]); c.b[c.sq[0]] = 0; }, { need: ['enemy', 'empty'], ...board }),
  C('Move', 'swap2', 'Swap two pieces', 'Tap any two pieces', c => { const [a, b] = c.sq, x = c.b[a], y = c.b[b]; if ((Math.abs(x) === 1 && edge(b)) || (Math.abs(y) === 1 && edge(a))) throw new Error('Pawns cannot stand on the first or last row.'); c.b[a] = y; c.b[b] = x; }, { need: ['any', 'any'], ...board }),
  C('Move', 'march', 'March', 'All your pawns step forward', c => { const o = [...SQUARES]; if (c.me > 0) o.reverse(); let n = 0; for (const s of o) { const t = s + 16 * c.me; if (c.b[s] === c.me && !c.b[t]) { c.b[s] = 0; c.b[t] = edge(t) ? 5 * c.me : c.me; n++; } } if (!n) throw new Error('Your pawns are blocked.'); }, board),
  C('Move', 'free', 'Move anywhere', 'Your next move ignores the rules', c => { c.x.free = true; return { text: 'Your next move can go to any square.' }; }),

  C('Turns', 'dbl', 'Double move', 'You move twice in a row', c => { c.x.extra += 1; return { text: 'You get one extra move.' }; }),
  C('Turns', 'tri', 'Triple move', 'You move three times in a row', c => { c.x.extra += 2; return { text: 'You get two extra moves.' }; }),
  C('Turns', 'skip', 'Skip their turn', 'It is your move again', c => { if (c.pos.turn === c.me) throw new Error('It is already your turn.'); c.pos.turn = c.me; }, board),
  C('Turns', 'randm', 'Puppet', 'Makes them play a random move', c => c.puppet()),
  C('Turns', 'worst', 'Brain freeze', 'Makes them play their worst move', c => c.puppet(true)),
  C('Turns', 'undo', 'Take back', 'Goes back to before your last move', c => c.undo()),
  C('Turns', 'frz', 'Freeze a piece', 'Tap an enemy piece: stuck for 3 turns', c => { c.x.frozen[c.sq[0]] = 3; return { text: 'That piece cannot move for 3 turns.' }; }, { need: 'enemy' }),
  C('Turns', 'frzp', 'Freeze all pawns', 'Their pawns are stuck for 3 turns', c => each(c, (p, s) => p === -1 && (c.x.frozen[s] = 3))),
  C('Turns', 'shield', 'Shield', 'Tap your piece: it cannot be taken', c => { c.x.shield.add(c.sq[0]); return { text: 'That piece is safe for the rest of the game.' }; }, { need: 'own' }),
  C('Turns', 'shieldall', 'Shield everything', 'None of your pieces can be taken', c => { list(c, p => p > 0).forEach(s => c.x.shield.add(s)); return { text: 'Your whole army is shielded.' }; }),

  // Switches: they stay on, also in the next games, until they are tapped again.
  C('Stats', 'keepboth', 'No effect on both', 'ELO and streak stay the same for both (on/off)', c => c.keep('both')),
  C('Stats', 'keepopp', 'No effect on opponent', 'Only your ELO and streak change (on/off)', c => c.keep('opp')),
  C('Stats', 'keepme', 'No effect on you', 'Only their ELO and streak change (on/off)', c => c.keep('me')),
  C('Stats', 'e50', '+50 ELO', 'Only changes your own ELO', c => c.stats(u => ({ elo: u.elo + 50 }))),
  C('Stats', 'e500', '+500 ELO', 'Only changes your own ELO', c => c.stats(u => ({ elo: u.elo + 500 }))),
  C('Stats', 's5', '+5 streak', 'Only changes your own streak', c => c.stats(u => ({ streak: u.streak + 5 }))),

  C('End game', 'win', 'Win now', 'You win this game', c => c.end(c.me, 'the game has ended')),
  C('End game', 'draw', 'Force a draw', 'The game ends in a draw', c => c.end(0, 'the game has ended')),
  C('End game', 'leave', 'Vanish', 'Ends the game, nothing is counted', c => c.end(null, 'the game has ended')),
  C('Players', 'mod', 'Make moderator', 'Type any name: that player gets the MOD title and can kick and ban', c => c.mod(true), { ask: 'Who should be a moderator?' }),
  C('Players', 'tagup', 'Tag someone', 'Give any player a tag of up to 10 signs, with or without cheats', c => c.tagUp(), { ask: 'Who gets a tag?', form: 'tag' }),
  C('Players', 'unmod', 'Remove moderator', 'Type the name of a moderator to take it away', c => c.mod(false), { ask: 'Who should not be a moderator any more?' }),

  C('End game', 'nopic', 'Remove their picture', 'Deletes a profile picture that is not okay', c => c.nopic(), { sure: true }),
  C('End game', 'kick', 'Kick player', 'Throws them out and you win', c => c.kick(), { sure: true }),
  C('End game', 'ban', 'Ban player', 'Kicks them and blocks their account', c => c.ban(), { sure: true }),
];
export const CHEAT_MENU = CHEATS.map(({ run, board: b, ...x }) => x);
// Moderators get everything, but only the owner decides who is a moderator.
// Somebody with cheats but without the MOD title gets no kick, ban or picture cheat.
export const TAG_MENU = CHEAT_MENU.filter(c => c.group !== 'Players' && !['nopic', 'kick', 'ban'].includes(c.id));
export const MOD_MENU = CHEAT_MENU.filter(c => c.group !== 'Players');
