// Runs the chess engines away from the main thread, so a thinking bot never
// slows down other people's games.
import { Worker } from 'node:worker_threads';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import os from 'node:os';


// Stockfish expects a board that could come from a real game. Anything else
// (nine queens, four rows of pawns) goes to our own engine.
export function normalArmy(fen) {
  const rows = fen.split(' ')[0]; if (/[aghc]/i.test(rows)) return false; // special pieces
  for (const [p, others] of [['P', 'NBRQ'], ['p', 'nbrq']]) {
    const n = c => rows.split(c).length - 1;
    const extra = Math.max(0, n(others[0]) - 2) + Math.max(0, n(others[1]) - 2) + Math.max(0, n(others[2]) - 2) + Math.max(0, n(others[3]) - 1);
    if (n(p) + extra > 8) return false;
  }
  return true;
}

class Own {
  constructor(home) { this.file = pathToFileURL(path.join(home, 'server/worker.js')); this.start(); }
  start() {
    const w = this.w = new Worker(this.file);
    w.on('message', m => this.done?.(m.err && new Error(m.err), m.ok));
    w.on('error', e => { if (this.w === w) { this.start(); this.done?.(e); } });
  }
  run(job) {
    return new Promise((res, rej) => {
      const t = setTimeout(() => { this.w.terminate(); this.start(); this.done(new Error('engine timeout')); }, 15000);
      this.done = (e, v) => { clearTimeout(t); this.done = null; e ? rej(e) : res(v); };
      this.w.postMessage(job);
    });
  }
  close() { return this.w.terminate(); }
}

class Stockfish {
  constructor(home) { this.file = path.join(home, 'vendor/stockfish/stockfish-19-lite-single.js'); }
  run({ fen, elo, ms = 300, lines = 1, avoid = [] }) {
    return new Promise((res, rej) => {
      if (!this.p) {
        this.p = spawn(process.execPath, [this.file], { stdio: ['pipe', 'pipe', 'ignore'] });
        this.p.stdin.on('error', () => {});
        let buf = '';
        this.p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { this.line?.(buf.slice(0, i).trim()); buf = buf.slice(i + 1); } });
        this.p.on('exit', () => { this.p = null; this.fail?.(new Error('stockfish stopped')); });
        this.p.stdin.write('uci\nsetoption name Hash value 16\n');
      }
      const p = this.p, found = [];
      const end = (f, v) => { clearTimeout(t); this.line = this.fail = null; f(v); };
      const t = setTimeout(() => { p.kill(); end(rej, new Error('stockfish timeout')); }, ms + 12000);
      this.fail = e => end(rej, e);
      this.line = l => {
        let m = l.match(/ multipv (\d+) score (cp|mate) (-?\d+).* pv (\S+)/);
        if (m) { found[m[1] - 1] = { uci: m[4], score: m[2] === 'cp' ? +m[3] : +m[3] > 0 ? 30000 - m[3] * 2 : -30000 - m[3] * 2 }; return; }
        m = l.match(/^bestmove (\S+)/);
        if (m) {
          if (m[1] === '(none)') return end(res, []);
          end(res, elo ? [{ uci: m[1] }] : found.length ? found : [{ uci: m[1], score: 0 }]);
        }
      };
      p.stdin.write(`setoption name UCI_LimitStrength value ${!!elo}\n${elo ? `setoption name UCI_Elo value ${elo}\n` : ''}setoption name MultiPV value ${lines}\nposition fen ${fen}\ngo movetime ${ms}\n`);
    });
  }
  close() { this.p?.kill(); }
}

class Pool {
  constructor(Kind, n, home) { this.free = Array.from({ length: n }, () => new Kind(home)); this.all = [...this.free]; this.q = []; }
  async run(job) {
    const w = this.free.pop() || await new Promise(r => this.q.push(r));
    try { return await w.run(job); } finally { const next = this.q.shift(); next ? next(w) : this.free.push(w); }
  }
}

// `home` is the project folder, `max` how many engines of each kind may run.
export function createEngines(home = fileURLToPath(new URL('../', import.meta.url)), max = 4) {
  const n = Math.max(1, Math.min(max, os.availableParallelism() - 1));
  const own = new Pool(Own, n, home), sf = new Pool(Stockfish, n, home);
  return {
    // One move for a bot of this strength. `avoid` lists moves that are not allowed.
    async bot(fen, elo, avoid = []) {
      if (elo >= 1400 && !avoid.length && normalArmy(fen)) {
        try { // Stockfish can hold back up to 3190 ELO. Above that it plays at full
          // strength and gets more time for every 100 ELO.
          const full = elo > 3190, ms = full ? 300 + (elo - 3200) * 4 : 250;
          const r = await sf.run({ fen, elo: full ? 0 : elo, ms: +process.env.BOT_MS || ms }); if (r[0]) return r[0].uci; } catch (e) { console.error('Stockfish failed, using own engine:', e.message); }
      }
      return own.run({ fn: 'bot', fen, elo, avoid });
    },
    async analyse(fen, { lines = 1, ms = 500, avoid = [] } = {}) {
      if (!avoid.length && normalArmy(fen)) { try { const r = await sf.run({ fen, ms, lines }); if (r[0]) return r; } catch { /* fall through */ } }
      return own.run({ fn: 'analyse', fen, opt: { lines, ms, avoid } });
    },
    close() { for (const x of [...own.all, ...sf.all]) x.close(); },
  };
}
