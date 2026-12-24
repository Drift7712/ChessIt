import { analyse, botMove } from '../public/js/engine.js';
onmessage = ({ data: j }) => postMessage({ id: j.id, ok: j.fn === 'bot' ? botMove(j.fen, j.elo, j.avoid) : analyse(j.fen, j.opt) });
