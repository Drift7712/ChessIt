// The board on screen: draws a position, handles taps, drags and arrow keys.
import { pieceImage } from './pieces.js';
import { boardById, boardVars, texture, textureSize } from './boards.js';
import { startFx } from './fx.js';

const F = 'abcdefgh';
const parse = fen => { const m = {}; fen.split(' ')[0].split('/').forEach((row, i) => { let f = 0; for (const c of row) { if (+c) f += +c; else m[F[f++] + (8 - i)] = c; } }); return m; };
const NAME = { p: 'pawn', n: 'knight', b: 'bishop', r: 'rook', q: 'queen', k: 'king', a: 'amazon', g: 'kangaroo', h: 'rabbit', c: 'camel' };
export const pieceName = c => (c === c.toUpperCase() ? 'white ' : 'black ') + NAME[c.toLowerCase()];

export class Board {
  // on: { move(from,to,promo), pre(from,to,promo) or pre(null), pick(square), drop(from,to) }
  constructor(el, on = {}) {
    this.el = el; this.on = on; this.map = {}; this.els = new Map(); this.sel = null; this.own = []; // own = the player's own arrows, like 'e2e4' (or 'e4e4' for a ring)
    this.s = { legal: [], flip: false }; this.cur = 'e2';
    el.classList.add('bd');
    el.innerHTML = `<div class="sq" aria-hidden="true">${'<i></i>'.repeat(64)}</div><div class="tx"></div><div class="hl"></div><div class="co" aria-hidden="true"></div><div class="pc"></div><div class="bg"></div><svg class="ar" viewBox="0 0 80 80"></svg><canvas class="fx"></canvas><div class="pr" hidden></div>`;
    [this.hl, this.co, this.pc, this.ar, this.fx, this.pr] = ['.hl', '.co', '.pc', '.ar', '.fx', '.pr'].map(q => el.querySelector(q));
    el.tabIndex = 0; el.setAttribute('role', 'application'); el.setAttribute('aria-label', 'Chess board. Arrow keys move, Enter picks a square.');
    el.addEventListener('pointerdown', e => this.down(e)); el.addEventListener('pointermove', e => this.drag(e));
    el.addEventListener('pointerup', e => this.up(e)); el.addEventListener('pointercancel', () => this.cancel());
    // Reached with the Tab key? Then the arrow keys move a cursor over the board.
    el.addEventListener('pointerdown', () => { this.byKey = false; this.byMouse = true; setTimeout(() => { this.byMouse = false; }, 0); }, true);
    el.addEventListener('focus', () => { this.byKey = !this.byMouse; });
    el.addEventListener('keydown', e => this.key(e)); el.addEventListener('contextmenu', e => e.preventDefault());
  }
  xy(sq) { let x = F.indexOf(sq[0]), y = 8 - sq[1]; return this.s.flip ? [7 - x, 7 - y] : [x, y]; }
  at(e) { const r = this.el.getBoundingClientRect(); let x = Math.floor((e.clientX - r.left) / r.width * 8), y = Math.floor((e.clientY - r.top) / r.height * 8); if (x < 0 || y < 0 || x > 7 || y > 7) return null; if (this.s.flip) { x = 7 - x; y = 7 - y; } return F[x] + (8 - y); }

  style(board, pieces, motion) {
    const b = boardById(board), k = [board, pieces, motion].join();
    if (k === this.sk) return; this.sk = k; this.pieces = pieces; this.motion = motion;
    this.el.style.cssText = boardVars(b);
    const tx = this.el.querySelector('.tx'); tx.style.backgroundImage = texture(b); tx.style.backgroundSize = textureSize(b);
    this.stop?.(); this.stop = motion && b.fx ? startFx(this.fx, b.fx) : null; this.fx.hidden = !this.stop;
    for (const o of this.els.values()) o.el.style.backgroundImage = `url("${pieceImage(pieces, o.c, motion)}")`;
  }
  destroy() { this.stop?.(); }

  // Show a position. Keys: fen, flip, legal, last, check, arrows, marks, shield, frozen, free, picked
  set(s) {
    const flipped = s.flip !== this.s.flip, moved = s.fen !== this.s.fen;
    this.s = { legal: [], ...s };
    if (moved || flipped) { this.pr.hidden = true; this.place(parse(s.fen), flipped); this.coords(); if (moved && s.side && s.fen.split(' ')[1] !== s.side) this.own = []; /* my move is played, so my notes are done */ if (this.sel && !this.mine(this.sel)) this.sel = null; }
    this.marks();
  }
  place(map, instant) {
    const old = this.els, next = new Map(), add = [];
    for (const [sq, c] of Object.entries(map)) { const o = old.get(sq); if (o && o.c === c) { next.set(sq, o); old.delete(sq); } else add.push([sq, c]); }
    for (const [sq, c] of add) {
      let best = null, bd = 99; // slide the nearest leftover piece of the same kind
      for (const [q, o] of old) if (o.c === c) { const d = Math.abs(q.charCodeAt(0) - sq.charCodeAt(0)) + Math.abs(q[1] - sq[1]); if (d < bd) { bd = d; best = q; } }
      if (best) { next.set(sq, old.get(best)); old.delete(best); continue; }
      const el = document.createElement('b'); el.style.backgroundImage = `url("${pieceImage(this.pieces, c, this.motion)}")`;
      this.pc.append(el); next.set(sq, { el, c });
    }
    for (const o of old.values()) o.el.remove();
    this.els = next; this.map = map;
    this.pc.classList.toggle('now', instant || !!this.noAnim); this.noAnim = false;
    for (const [sq, o] of next) this.put(o.el, sq);
  }
  put(el, sq) { const [x, y] = this.xy(sq); el.style.transform = `translate(${x * 100}%,${y * 100}%)`; el.style.zIndex = ''; }
  coords() { const f = this.s.flip; this.co.innerHTML = [...F].map((c, i) => `<u style="left:${(f ? 7 - i : i) * 12.5}%" class="f ${(f ? 7 - i : i) % 2 ? 'd' : ''}">${c}</u><u style="top:${(f ? i : 7 - i) * 12.5}%" class="r ${(f ? i : 7 - i) % 2 ? 'd' : ''}">${i + 1}</u>`).join(''); }
  targets(from) { return this.s.pre ? this.premoves(from) : this.s.free ? [...F].flatMap(f => [1, 2, 3, 4, 5, 6, 7, 8].map(r => f + r)).filter(q => q !== from && !(this.map[q] && (this.map[q].toLowerCase() === 'k' || this.mine(q)))) : [...new Set(this.s.legal.filter(m => m.startsWith(from)).map(m => m.slice(2, 4)))]; }
  // Where a piece could go next turn: only its way of moving counts, because the
  // board can still change before then.
  premoves(from) {
    const c = this.map[from], w = c === c.toUpperCase(), x = F.indexOf(from[0]), y = +from[1], out = [], add = (a, b) => { if (a >= 0 && a < 8 && b > 0 && b < 9) { out.push(F[a] + b); return true; } return false; };
    const ray = ds => ds.forEach(([a, b]) => { for (let i = 1; add(x + a * i, y + b * i); i++); }), R = [[1, 0], [-1, 0], [0, 1], [0, -1]], B = [[1, 1], [1, -1], [-1, 1], [-1, -1]], N = [[1, 2], [2, 1], [-1, 2], [-2, 1], [1, -2], [2, -1], [-1, -2], [-2, -1]];
    switch (c.toLowerCase()) {
      case 'p': { const d = w ? 1 : -1; add(x, y + d); if (y === (w ? 2 : 7)) add(x, y + 2 * d); add(x - 1, y + d); add(x + 1, y + d); break; }
      case 'n': N.forEach(([a, b]) => add(x + a, y + b)); break;
      case 'a': case 'c': N.forEach(([a, b]) => add(x + a, y + b)); ray([...R, ...B]); break;
      case 'g': case 'h': if (c.toLowerCase() === 'h') N.forEach(([a, b]) => add(x + a, y + b)); [...R, ...B].forEach(([a, b]) => { for (let i = 2; add(x + a * i, y + b * i); i++); }); break;
      case 'b': ray(B); break; case 'r': ray(R); break; case 'q': ray([...R, ...B]); break;
      default: [...R, ...B].forEach(([a, b]) => add(x + a, y + b)); if (from === (w ? 'e1' : 'e8')) { add(6, y); add(2, y); }
    }
    return out;
  }
  mine(sq) { const c = this.map[sq]; return !!c && (c === c.toUpperCase()) === (this.s.side === 'w'); }
  marks() {
    const g = this.s.badge, z = this.el.querySelector('.bg'); // the sign for a brilliant move, a mistake...
    if (g) { const [x, y] = this.xy(g.sq); z.innerHTML = `<i style="left:${Math.min(x * 12.5 + 8, 93.5)}%;top:${Math.max(y * 12.5 - 3.5, .5)}%;background:${g.colour}">${g.sign}</i>`; } else z.innerHTML = '';
    const s = this.s, h = [], add = (sq, c) => { const [x, y] = this.xy(sq); h.push(`<i class="${c}" style="left:${x * 12.5}%;top:${y * 12.5}%"></i>`); };
    s.last?.forEach(q => add(q, 'la')); if (s.check) add(s.check, 'ck');
    s.marks?.forEach(q => add(q, 'mk')); s.shield?.forEach(q => add(q, 'sh')); s.frozen?.forEach(q => add(q, 'fz')); s.picked?.forEach(q => add(q, 'se'));
    s.premove?.forEach(q => add(q, 'pm'));
    if (this.kb) add(this.cur, 'cu');
    if (this.sel) { add(this.sel, 'se'); if (s.legal.length || s.free || s.pre) this.targets(this.sel).forEach(q => add(q, this.map[q] ? 'tk' : 'to')); }
    this.hl.innerHTML = h.join('');
    const mine = this.line ? [...this.own, this.line.from + (this.line.to || this.line.from)] : this.own;
    this.ar.innerHTML = [...(s.arrows || []).map((m, i) => [m, i]), ...mine.map(m => [m, -1])].map(([m, i]) => {
      if (i < 0 && m.slice(0, 2) === m.slice(2)) { const [x, y] = this.xy(m); return `<circle class="me" cx="${x * 10 + 5}" cy="${y * 10 + 5}" r="4.3"/>`; }
      const [a, b] = [this.xy(m.slice(0, 2)), this.xy(m.slice(2, 4))].map(p => p.map(v => v * 10 + 5)), d = Math.hypot(b[0] - a[0], b[1] - a[1]), ux = (b[0] - a[0]) / d, uy = (b[1] - a[1]) / d, ex = b[0] - ux * 3.4, ey = b[1] - uy * 3.4;
      return `<g ${i < 0 ? 'class="me" opacity=".85"' : `opacity="${.9 - i * .25}"`}><path d="M${a[0]} ${a[1]}L${ex} ${ey}" stroke-width="${i < 0 ? 1.7 : 1.9 - i * .35}"/><path class="h" d="M${b[0]} ${b[1]}L${ex - uy * 2.5} ${ey + ux * 2.5}L${ex + uy * 2.5} ${ey - ux * 2.5}z"/></g>`;
    }).join('');
  }
  tryMove(from, to) {
    const pawn = this.map[from]?.toLowerCase() === 'p' && (to[1] === '8' || to[1] === '1');
    if (this.s.pre) { if (!this.targets(from).includes(to)) return false; this.sel = null; if (pawn) this.choose(from, to); else this.on.pre(from, to, ''); return true; }
    if (this.s.free && this.targets(from).includes(to)) { this.sel = null; if (pawn) this.choose(from, to); else this.on.move(from, to, ''); return true; }
    const ms = this.s.legal.filter(m => m.startsWith(from + to));
    if (!ms.length) return false;
    this.sel = null;
    if (ms.length === 1) this.on.move(from, to, ms[0][4] || ''); else this.choose(from, to);
    return true;
  }
  // A pawn reached the last row: let the player pick the new piece.
  choose(from, to) {
    const w = this.s.side === 'w'; let armed = false;
    this.pr.hidden = false;
    this.pr.innerHTML = `<p>Choose your new piece</p>${['q', 'r', 'b', 'n'].map(p => `<button data-p="${p}"><span style='background-image:url("${pieceImage(this.pieces, w ? p.toUpperCase() : p, false)}")'></span>${NAME[p][0].toUpperCase() + NAME[p].slice(1)}</button>`).join('')}`;
    // On touch screens the tap that moved the pawn also sends a click here, so
    // only count a click that began on the chooser (or came from the keyboard).
    this.pr.onpointerdown = () => { armed = true; };
    this.pr.onclick = e => { const p = e.target.closest('button')?.dataset.p; if (!p || (!armed && e.detail)) return; this.pr.hidden = true; (this.s.pre && !this.s.active ? this.on.pre : this.on.move)(from, to, p); };
    if (this.kb) this.pr.querySelector('button').focus();
  }
  tap(sq) {
    if (this.s.pick) { this.on.pick?.(sq); return; }
    if (this.sel && this.sel !== sq && !(this.s.pre && this.mine(sq)) && this.tryMove(this.sel, sq)) { this.marks(); return; }
    this.sel = this.sel !== sq && this.mine(sq) && (this.s.active || this.s.pre) ? sq : null; this.marks();
  }
  down(e) {
    if (e.target.closest('.pr')) return;
    if ((e.button === 2 || this.pen) && !this.s.edit) { // draw an arrow: right mouse button, or the arrow button on a phone
      this.cancel(); const from = this.at(e); if (from) { this.line = { from, to: from }; this.marks(); try { this.el.setPointerCapture(e.pointerId); } catch { /* fine */ } }
      return;
    }
    if (e.button > 0) return;
    this.kb = false;
    if (!this.pr.hidden) { this.pr.hidden = true; this.reset(); return; } // tapping beside the chooser takes the move back
    const sq = this.at(e); if (!sq) return;
    if (this.s.pick && !(this.s.edit && this.map[sq] && this.s.hand)) { this.on.pick?.(sq); return; }
    if (this.s.premove) this.on.pre(null); // touching the board cancels a premove
    if (this.own.length && !this.sel && !this.mine(sq)) { this.own = []; this.on.draw?.([]); } // a click beside your pieces wipes the arrows
    const can = this.s.edit ? this.map[sq] : (this.s.active || this.s.pre) && this.mine(sq);
    if (!can) { this.tap(sq); return; }
    this.was = this.sel === sq; if (!this.s.edit) this.sel = sq; this.marks();
    const o = this.els.get(sq); if (o) { this.drg = { sq, el: o.el, x: e.clientX, y: e.clientY, on: false }; try { this.el.setPointerCapture(e.pointerId); } catch { /* fine */ } }
  }
  drag(e) {
    if (this.line) { const to = this.at(e); if (to && to !== this.line.to) { this.line.to = to; this.marks(); } return; }
    const d = this.drg; if (!d) return;
    if (!d.on && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
    d.on = true; const r = this.el.getBoundingClientRect(), q = r.width / 8;
    d.el.classList.add('dr'); d.el.style.zIndex = 9;
    d.el.style.transform = `translate(${e.clientX - r.left - q / 2}px,${e.clientY - r.top - q / 2 - (e.pointerType === 'touch' ? q * .5 : 0)}px) scale(1.25)`;
  }
  up(e) {
    if (this.line) {
      const m = this.line.from + this.line.to; this.line = null;
      if (this.at(e)) { this.own = this.own.includes(m) ? this.own.filter(x => x !== m) : [...this.own, m]; this.on.draw?.(this.own); } // the same arrow again removes it
      this.marks(); if (this.pen) { this.pen = false; this.on.penDone?.(); } return;
    }
    const d = this.drg; this.drg = null; if (!d) return;
    d.el.classList.remove('dr');
    const sq = this.at(e);
    if (!d.on) { if (this.s.edit) this.on.pick?.(d.sq); else if (this.was) { this.sel = null; this.marks(); } return; }
    if (this.s.edit) { this.put(d.el, d.sq); this.on.drop?.(d.sq, sq); return; }
    this.noAnim = true;
    if (!sq || sq === d.sq || !this.tryMove(d.sq, sq)) { this.put(d.el, d.sq); this.noAnim = false; } else { if (this.s.pre) this.noAnim = false; this.put(d.el, this.pr.hidden && !this.s.pre ? sq : d.sq); }
    this.marks();
  }
  cancel() { this.line = null; const d = this.drg; this.drg = null; if (d) { d.el.classList.remove('dr'); this.put(d.el, d.sq); } }
  // The server refused a move: put every piece back.
  reset() { this.sel = null; for (const [sq, o] of this.els) this.put(o.el, sq); this.marks(); }
  key(e) {
    const D = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
    if (D && !this.byKey) return; // mouse players use the arrow keys to look back
    if (D) { const k = this.s.flip ? -1 : 1, x = F.indexOf(this.cur[0]) + D[0] * k, y = +this.cur[1] + D[1] * k; if (x >= 0 && x < 8 && y > 0 && y < 9) this.cur = F[x] + y; this.kb = true; this.marks(); } else if (e.key === 'Enter' || e.key === ' ') { if (e.target !== this.el) return; this.kb = true; this.tap(this.cur); } else if (e.key === 'Escape') { this.pr.hidden = true; if (this.s.premove) this.on.pre(null); this.reset(); } else return;
    e.preventDefault();
    this.el.setAttribute('aria-label', `${this.cur}, ${this.map[this.cur] ? pieceName(this.map[this.cur]) : 'empty'}${this.sel ? `. Picked ${this.sel}` : ''}`);
  }
}
