import { parentPort } from 'node:worker_threads';
import { analyse, botMove } from '../public/js/engine.js';
parentPort.on('message', j => {
  try { parentPort.postMessage({ ok: j.fn === 'bot' ? botMove(j.fen, j.elo, j.avoid) : analyse(j.fen, j.opt) }); }
  catch (e) { parentPort.postMessage({ err: String(e.message || e) }); }
});
