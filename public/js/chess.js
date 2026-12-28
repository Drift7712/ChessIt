// Chess rules, shared by server and browser. Works on any board that has one
// king per side, including editor boards with extra pieces.
// Pieces are signed ints: white > 0, black < 0. Squares are 0x88.
export const PAWN = 1, KNIGHT = 2, BISHOP = 3, ROOK = 4, QUEEN = 5, KING = 6;
// Special pieces, only on editor boards. Amazon: queen and knight in one. Kangaroo:
// hops in any queen direction over the first piece and lands right behind it.
// Rabbit (h, a hare): kangaroo and knight in one. Camel: an amazon that jumps
// over everything, so nothing can block it.
export const AMAZON = 7, KANGAROO = 8, RABBIT = 9, CAMEL = 10;
export const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const LET = '.pnbrqkaghc';
export const sqName = s => 'abcdefgh'[s & 7] + ((s >> 4) + 1);
export const sqIndex = n => 'abcdefgh'.indexOf(n[0]) + (n.charCodeAt(1) - 49) * 16;
export const SQUARES = [];
for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) SQUARES.push(r * 16 + f);
export const pieceChar = p => (p > 0 ? LET[p].toUpperCase() : LET[-p]);
export const charPiece = c => { const i = LET.indexOf(c.toLowerCase()); return c === c.toLowerCase() ? -i : i; };

const N_D = [33, 31, 18, 14, -33, -31, -18, -14], K_D = [1, -1, 16, -16, 17, 15, -17, -15];
const B_D = [17, 15, -17, -15], R_D = [1, -1, 16, -16];

// Zobrist keys, from a fixed seed so they are the same everywhere.
let seed = 20240607;
const rnd32 = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return seed | 0; };
const Z = new Int32Array(21 * 128 * 2).map(rnd32), ZC = new Int32Array(32).map(rnd32), ZE = new Int32Array(256).map(rnd32);
const ZT = [rnd32(), rnd32()];

export const mFrom = m => m & 127, mTo = m => (m >> 7) & 127, mPromo = m => (m >> 14) & 7, mFlag = m => (m >> 17) & 7;
const EP = 1, CASTLE = 2, DOUBLE = 3;
const mk = (f, t, p = 0, fl = 0) => f | (t << 7) | (p << 14) | (fl << 17);
export const uci = m => sqName(mFrom(m)) + sqName(mTo(m)) + (mPromo(m) ? LET[mPromo(m)] : '');

export class Position {
  constructor(fen = START) { this.b = new Int8Array(128); this.load(fen); }

  load(fen) {
    const [rows, t, c, e, h, n] = fen.trim().split(/\s+/);
    this.b.fill(0);
    rows.split('/').forEach((row, i) => {
      let f = 0;
      for (const ch of row) { if (ch >= '1' && ch <= '8') f += +ch; else this.b[(7 - i) * 16 + f++] = charPiece(ch); }
    });
    this.turn = t === 'b' ? -1 : 1;
    this.castle = 0;
    for (const ch of c || '') this.castle |= { K: 1, Q: 2, k: 4, q: 8 }[ch] || 0;
    this.ep = e && e !== '-' ? sqIndex(e) : -1;
    this.half = +h || 0; this.full = +n || 1; this.st = [];
    this.refresh();
    return this;
  }

  // Recompute everything derived from the board. Call after editing `b` by hand.
  refresh() {
    const b = this.b;
    this.kw = this.kb = -1; this.fairy = false;
    for (const s of SQUARES) { if (b[s] > 6 || b[s] < -6) this.fairy = true; if (b[s] === 6) this.kw = s; else if (b[s] === -6) this.kb = s; }
    if (b[4] !== 6) this.castle &= ~3;
    if (b[7] !== 4) this.castle &= ~1;
    if (b[0] !== 4) this.castle &= ~2;
    if (b[116] !== -6) this.castle &= ~12;
    if (b[119] !== -4) this.castle &= ~4;
    if (b[112] !== -4) this.castle &= ~8;
    if (this.ep >= 0 && !this.epUsable(this.ep)) this.ep = -1;
    this.h1 = this.h2 = 0;
    for (const s of SQUARES) if (b[s]) this.x(b[s], s);
    this.h1 ^= ZC[this.castle]; this.h2 ^= ZC[this.castle + 16];
    if (this.ep >= 0) { this.h1 ^= ZE[this.ep]; this.h2 ^= ZE[this.ep + 128]; }
    if (this.turn < 0) { this.h1 ^= ZT[0]; this.h2 ^= ZT[1]; }
  }
  x(p, s) { const i = ((p + 10) * 128 + s) * 2; this.h1 ^= Z[i]; this.h2 ^= Z[i + 1]; }

  // ep is recorded only when a pawn of the side to move can really take there.
  epUsable(ep) {
    const d = this.turn * 16, p = this.turn, b = this.b;
    if ((ep & 0x88) || b[ep] || b[ep - d] !== -p) return false;
    return (!((ep - d - 1) & 0x88) && b[ep - d - 1] === p) || (!((ep - d + 1) & 0x88) && b[ep - d + 1] === p);
  }

  board() {
    let out = '';
    for (let r = 7; r >= 0; r--) {
      let e = 0;
      for (let f = 0; f < 8; f++) {
        const p = this.b[r * 16 + f];
        if (!p) { e++; continue; }
        if (e) { out += e; e = 0; }
        out += pieceChar(p);
      }
      if (e) out += e;
      if (r) out += '/';
    }
    return out;
  }
  key() {
    let c = ''; if (this.castle & 1) c += 'K'; if (this.castle & 2) c += 'Q'; if (this.castle & 4) c += 'k'; if (this.castle & 8) c += 'q';
    return `${this.board()} ${this.turn > 0 ? 'w' : 'b'} ${c || '-'} ${this.ep >= 0 ? sqName(this.ep) : '-'}`;
  }
  fen() { return `${this.key()} ${this.half} ${this.full}`; }

  attacked(s, by) {
    const b = this.b;
    let t = s - by * 16 - 1; if (!(t & 0x88) && b[t] === by) return true;
    t += 2; if (!(t & 0x88) && b[t] === by) return true;
    for (let i = 0; i < 8; i++) {
      t = s + N_D[i]; if (!(t & 0x88) && b[t] === 2 * by) return true;
      const d = K_D[i], slide = (i < 4 ? 4 : 3) * by;
      t = s + d; if (t & 0x88) continue;
      if (b[t] === 6 * by) return true;
      while (!(t & 0x88)) {
        const p = b[t];
        if (p) { if (p === slide || p === 5 * by) return true; break; }
        t += d;
      }
    }
    return this.fairy && this.attackedBySpecial(s, by);
  }
  // The same for amazons, kangaroos, rabbits and camels, asked only when there are any.
  attackedBySpecial(s, by) {
    const b = this.b;
    for (let i = 0; i < 8; i++) {
      let t = s + N_D[i]; if (!(t & 0x88) && (b[t] === 7 * by || b[t] === 9 * by || b[t] === 10 * by)) return true;
      const d = K_D[i]; for (t = s + d; !(t & 0x88); t += d) if (b[t] === 10 * by) return true;
      t = s + d; if (t & 0x88) continue;
      const over = b[t]; // a kangaroo needs a piece right next to the square
      if (over) t += d;
      while (!(t & 0x88) && !b[t]) t += d;
      if (over === 7 * by) return true; if (t & 0x88) continue;
      if (over ? b[t] === 8 * by || b[t] === 9 * by : b[t] === 7 * by) return true;
    }
    return false;
  }
  king(c) { return c > 0 ? this.kw : this.kb; }
  inCheck(c = this.turn) { return this.attacked(this.king(c), -c); }

  pseudo(caps = false) {
    const out = [], b = this.b, us = this.turn;
    for (let r = 0; r < 128; r += 16) for (let s = r; s < r + 8; s++) {
      const p = b[s] * us;
      if (p <= 0) continue;
      if (p === 1) {
        const d = us * 16, last = us > 0 ? 7 : 0, home = us > 0 ? 1 : 6;
        let t = s + d;
        if (!(t & 0x88) && !b[t]) {
          if (t >> 4 === last) { for (let k = 5; k >= 2; k--) if (!caps || k === 5) out.push(mk(s, t, k)); }
          else if (!caps) { out.push(mk(s, t)); if (s >> 4 === home && !b[t + d]) out.push(mk(s, t + d, 0, DOUBLE)); }
        }
        for (const e of [d - 1, d + 1]) {
          t = s + e; if (t & 0x88) continue;
          const q = b[t] * us;
          if (q < 0 && q !== -6) { if (t >> 4 === last) for (let k = 5; k >= 2; k--) out.push(mk(s, t, k)); else out.push(mk(s, t)); }
          else if (t === this.ep && !q) out.push(mk(s, t, 0, EP));
        }
        continue;
      }
      if (p > 6) {
        const go = t => { if (t & 0x88) return; const q = b[t] * us; if (q ? q < 0 && q !== -6 : !caps) out.push(mk(s, t)); };
        if (p !== 8) for (const d of N_D) go(s + d);
        for (const d of K_D) {
          let t = s + d; if (p === 10) { for (; !(t & 0x88); t += d) go(t); continue; }
          while (!(t & 0x88) && !b[t]) { if (p === 7) go(t); t += d; }
          if (!(t & 0x88)) go(p === 7 ? t : t + d);
        }
        continue;
      }
      const D = p === 2 ? N_D : p === 3 ? B_D : p === 4 ? R_D : K_D, slide = p >= 3 && p <= 5;
      for (let i = 0; i < D.length; i++) {
        let t = s + D[i];
        while (!(t & 0x88)) {
          const q = b[t] * us;
          if (!q) { if (!caps) out.push(mk(s, t)); } else { if (q < 0 && q !== -6) out.push(mk(s, t)); break; }
          if (!slide) break;
          t += D[i];
        }
      }
      if (p === 6 && !caps && this.castle) {
        const base = us > 0 ? 0 : 112, kc = us > 0 ? 1 : 4, qc = us > 0 ? 2 : 8;
        if (this.castle & (kc | qc) && !this.attacked(s, -us)) {
          if (this.castle & kc && !b[base + 5] && !b[base + 6] && !this.attacked(base + 5, -us)) out.push(mk(s, base + 6, 0, CASTLE));
          if (this.castle & qc && !b[base + 3] && !b[base + 2] && !b[base + 1] && !this.attacked(base + 3, -us)) out.push(mk(s, base + 2, 0, CASTLE));
        }
      }
    }
    return out;
  }

  put(s, p) { if (this.b[s]) this.x(this.b[s], s); this.b[s] = p; if (p) { this.x(p, s); if (p === 6) this.kw = s; else if (p === -6) this.kb = s; } }

  make(m) {
    const b = this.b, f = mFrom(m), t = mTo(m), fl = mFlag(m), us = this.turn, p = b[f];
    this.st.push(m, b[t], this.castle, this.ep, this.half, this.h1, this.h2);
    if (this.ep >= 0) { this.h1 ^= ZE[this.ep]; this.h2 ^= ZE[this.ep + 128]; }
    this.half = p === us || b[t] ? 0 : this.half + 1;
    const pr = mPromo(m);
    this.put(f, 0); this.put(t, pr ? pr * us : p);
    if (fl === EP) this.put(t - us * 16, 0);
    else if (fl === CASTLE) { const k = t & 4; const base = t & 0x70; this.put(base + (k ? 7 : 0), 0); this.put(base + (k ? 5 : 3), 4 * us); }
    if (this.castle) {
      let c = this.castle;
      for (const s of [f, t]) { if (s === 4) c &= ~3; else if (s === 7) c &= ~1; else if (s === 0) c &= ~2; else if (s === 116) c &= ~12; else if (s === 119) c &= ~4; else if (s === 112) c &= ~8; }
      if (c !== this.castle) { this.h1 ^= ZC[this.castle] ^ ZC[c]; this.h2 ^= ZC[this.castle + 16] ^ ZC[c + 16]; this.castle = c; }
    }
    this.turn = -us; this.h1 ^= ZT[0]; this.h2 ^= ZT[1];
    this.ep = -1;
    if (fl === DOUBLE && this.epUsable(t - us * 16)) { this.ep = t - us * 16; this.h1 ^= ZE[this.ep]; this.h2 ^= ZE[this.ep + 128]; }
    if (us < 0) this.full++;
  }
  undo() {
    const s = this.st, b = this.b;
    this.h2 = s.pop(); this.h1 = s.pop(); this.half = s.pop(); this.ep = s.pop(); this.castle = s.pop();
    const cap = s.pop(), m = s.pop(), f = mFrom(m), t = mTo(m), fl = mFlag(m), us = -this.turn;
    this.turn = us;
    const p = mPromo(m) ? us : b[t];
    b[f] = p; b[t] = cap;
    if (p === 6) this.kw = f; else if (p === -6) this.kb = f;
    if (fl === EP) b[t - us * 16] = -us;
    else if (fl === CASTLE) { const k = t & 4, base = t & 0x70; b[base + (k ? 5 : 3)] = 0; b[base + (k ? 7 : 0)] = 4 * us; }
    if (us < 0) this.full--;
  }
  makeNull() { this.st.push(this.ep, this.h1, this.h2); if (this.ep >= 0) { this.h1 ^= ZE[this.ep]; this.h2 ^= ZE[this.ep + 128]; } this.ep = -1; this.turn = -this.turn; this.h1 ^= ZT[0]; this.h2 ^= ZT[1]; }
  undoNull() { this.h2 = this.st.pop(); this.h1 = this.st.pop(); this.ep = this.st.pop(); this.turn = -this.turn; }

  legal() {
    const us = this.turn;
    return this.pseudo().filter(m => { this.make(m); const ok = !this.attacked(this.king(us), -us); this.undo(); return ok; });
  }

  san(m, legal = this.legal()) {
    const f = mFrom(m), t = mTo(m), p = Math.abs(this.b[f]);
    let s;
    if (mFlag(m) === CASTLE) s = t & 4 ? 'O-O' : 'O-O-O';
    else {
      const cap = this.b[t] || mFlag(m) === EP;
      if (p === 1) s = (cap ? sqName(f)[0] + 'x' : '') + sqName(t) + (mPromo(m) ? '=' + LET[mPromo(m)].toUpperCase() : '');
      else {
        const same = legal.filter(o => o !== m && mTo(o) === t && mFrom(o) !== f && Math.abs(this.b[mFrom(o)]) === p).map(mFrom);
        let d = '';
        if (same.length) d = !same.some(o => (o & 7) === (f & 7)) ? sqName(f)[0] : !same.some(o => o >> 4 === f >> 4) ? sqName(f)[1] : sqName(f);
        s = LET[p].toUpperCase() + d + (cap ? 'x' : '') + sqName(t);
      }
    }
    this.make(m);
    if (this.inCheck()) s += this.legal().length ? '+' : '#';
    this.undo();
    return s;
  }

  insufficient() {
    let minor = 0;
    for (const s of SQUARES) { const p = Math.abs(this.b[s]); if (p === 1 || p === 4 || p === 5 || p > 6) return false; if (p === 2 || p === 3) minor++; }
    return minor <= 1;
  }
}

// Is this FEN playable? Returns an error string, or '' when it is fine.
export function checkFen(fen) {
  if (typeof fen !== 'string' || fen.length > 120) return 'That board is not valid.';
  const rows = fen.split(' ')[0].split('/');
  if (rows.length !== 8 || !rows.every(r => /^[pnbrqkaghcPNBRQKAGHC1-8]+$/.test(r) && [...r].reduce((n, c) => n + (+c || 1), 0) === 8)) return 'That board is not valid.';
  const all = rows.join('');
  if (all.split('K').length !== 2) return 'White needs exactly one king.';
  if (all.split('k').length !== 2) return 'Black needs exactly one king.';
  if (/p/i.test(rows[0] + rows[7])) return 'Pawns cannot stand on the first or last row.';
  const p = new Position(fen);
  if (p.inCheck(-p.turn)) return `${p.turn > 0 ? 'Black' : 'White'} is in check, so ${p.turn > 0 ? 'Black' : 'White'} has to move first.`;
  if (!p.legal().length) return `${p.turn > 0 ? 'White' : 'Black'} has no moves, so the game would already be over.`;
  if (p.insufficient()) return 'Add more pieces. Nobody can win with this board.';
  return '';
}
