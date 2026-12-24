// Board animations, drawn on one canvas above the board. Always see-through
// enough that the pieces stay readable.
const R = Math.random;
const drift = (n, make, step, draw) => ({ n, make, step, draw });
const glyph = (list, up = false, n = 9, size = .055) => drift(n,
  (w, h) => ({ x: R() * w, y: R() * h, v: (.03 + R() * .05) * h * (up ? -1 : 1), s: size * w * (.7 + R() * .6), a: R() * 6, r: (R() - .5) * 1.2, g: list[R() * list.length | 0] }),
  (p, dt, w, h) => { p.y += p.v * dt; p.a += dt; if (p.y > h + p.s) p.y = -p.s; if (p.y < -p.s) p.y = h + p.s; },
  (c, p) => { c.save(); c.globalAlpha = .5; c.translate(p.x + Math.sin(p.a) * p.s * .5, p.y); c.rotate(Math.sin(p.a * .8) * p.r); c.font = `${p.s}px sans-serif`; c.fillText(p.g, -p.s / 2, p.s / 3); c.restore(); });
const dots = ({ n, cols, size, vy, vx = 0, a = .7, tw = 0, line = 0 }) => drift(n,
  (w, h) => ({ x: R() * w, y: R() * h, s: size * w * (.4 + R()), v: .5 + R(), t: R() * 6, c: cols[R() * cols.length | 0] }),
  (p, dt, w, h) => { p.t += dt; p.y += vy * h * p.v * dt; p.x += (vx * p.v + Math.sin(p.t) * .015) * w * dt; if (p.y > h + 5) { p.y = -5; p.x = R() * w; } if (p.y < -5) { p.y = h + 5; p.x = R() * w; } if (p.x > w + 5) p.x = -5; if (p.x < -5) p.x = w + 5; },
  (c, p) => { c.globalAlpha = a * (tw ? .35 + .65 * Math.abs(Math.sin(p.t * tw)) : 1); c.fillStyle = c.strokeStyle = p.c; if (line) { c.lineWidth = 1; c.beginPath(); c.moveTo(p.x, p.y); c.lineTo(p.x + 1, p.y + p.s * line); c.stroke(); } else { c.beginPath(); c.arc(p.x, p.y, p.s, 0, 7); c.fill(); } });
const flames = (hue1, hue2) => drift(60,
  (w, h, first) => ({ x: R() * w, y: first ? h * (1 - R() * .35) : h, l: first ? R() : 1, s: w * (.03 + R() * .045), v: h * (.12 + R() * .2), k: R() * 6 }),
  (p, dt, w, h, make) => { p.y -= p.v * dt; p.l -= dt * .75; p.k += dt * 5; p.x += Math.sin(p.k) * w * .03 * dt; if (p.l <= 0) Object.assign(p, make(w, h)); },
  (c, p) => { const r = p.s * (.4 + p.l), g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r); g.addColorStop(0, `hsla(${hue2},100%,65%,${p.l * .6})`); g.addColorStop(1, `hsla(${hue1},100%,45%,0)`); c.globalCompositeOperation = 'lighter'; c.fillStyle = g; c.beginPath(); c.ellipse(p.x, p.y, r * .7, r * 1.4, 0, 0, 7); c.fill(); });
const whole = f => ({ n: 0, scene: f });

const FX = {
  flames: [flames(8, 38), dots({ n: 16, cols: ['#ffb02e', '#ff5a1a'], size: .004, vy: -.16, tw: 3 })],
  blueflames: [flames(215, 190), dots({ n: 14, cols: ['#c5f3ff'], size: .004, vy: -.12, tw: 2 })],
  embers: [dots({ n: 34, cols: ['#ffb02e', '#ff5a1a', '#ff8a3a'], size: .006, vy: -.1, tw: 3 }), flames(8, 28)],
  rays: [whole((c, t, w, h) => {
    c.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) { const x = w * (i / 5) + Math.sin(t * .3 + i * 2) * w * .06, a = .1 + .08 * Math.sin(t * .7 + i * 1.7), g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, `rgba(255,236,160,${a * 2})`); g.addColorStop(1, 'rgba(255,236,160,0)'); c.fillStyle = g; c.beginPath(); c.moveTo(x, 0); c.lineTo(x + w * .07, 0); c.lineTo(x + w * .2 - w * .1, h); c.lineTo(x - w * .16, h); c.fill(); }
  }), dots({ n: 22, cols: ['#ffffff', '#ffd95a'], size: .006, vy: .02, tw: 1.4, a: .9 }), glyph(['🪶'], false, 4, .05)],
  lightning: [dots({ n: 40, cols: ['#cfe0ff'], size: .02, vy: .9, a: .35, line: 1.6 }), whole((c, t, w, h, m) => {
    if (t > (m.next || 1)) { m.next = t + 2.5 + R() * 4; m.at = t; m.pts = [[w * R(), 0]]; for (let i = 1; i < 10; i++) m.pts.push([m.pts[i - 1][0] + (R() - .5) * w * .16, h * i / 9]); }
    const k = 1 - (t - m.at) / .45; if (!(k > 0)) return;
    c.fillStyle = `rgba(220,232,255,${k * .16})`; c.fillRect(0, 0, w, h);
    c.strokeStyle = `rgba(240,246,255,${k})`; c.lineWidth = w * .008; c.lineJoin = 'round'; c.beginPath(); m.pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.stroke();
  })],
  stars: [dots({ n: 60, cols: ['#fff', '#bcd4ff', '#ffe2b8'], size: .0035, vy: .008, tw: 1.2 }), whole((c, t, w, h, m) => { if (t > (m.next || 1)) { m.next = t + 3 + R() * 4; m.at = t; m.x = R() * w * .6; m.y = R() * h * .4; } const k = (t - m.at) / .8; if (!(k < 1)) return; const x = m.x + k * w * .4, y = m.y + k * h * .25, g = c.createLinearGradient(x - w * .15, y - h * .09, x, y); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, `rgba(255,255,255,${1 - k})`); c.strokeStyle = g; c.lineWidth = 2; c.beginPath(); c.moveTo(x - w * .15, y - h * .09); c.lineTo(x, y); c.stroke(); })],
  aurora: [whole((c, t, w, h) => { c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 3; i++) { const g = c.createLinearGradient(0, 0, 0, h * .8); g.addColorStop(0, 'transparent'); g.addColorStop(.5, ['rgba(60,255,170,.2)', 'rgba(90,170,255,.18)', 'rgba(210,90,255,.16)'][i]); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.beginPath(); c.moveTo(0, h); for (let x = 0; x <= w; x += w / 24) c.lineTo(x, h * (.1 + i * .12) + Math.sin(x / w * 6 + t * .6 + i * 2) * h * .09); c.lineTo(w, h); c.fill(); } }), dots({ n: 24, cols: ['#fff'], size: .003, vy: 0, tw: 1 })],
  matrix: [drift(22, (w, h) => ({ x: (R() * 24 | 0) * w / 24, y: R() * h, v: h * (.12 + R() * .25), s: w / 26 }), (p, dt, w, h) => { p.y += p.v * dt; if (p.y > h * 1.3) { p.y = 0; p.x = (R() * 24 | 0) * w / 24; } }, (c, p) => { c.font = `${p.s}px monospace`; for (let i = 0; i < 8; i++) { c.fillStyle = `rgba(90,255,140,${(i ? .5 : .9) * (1 - i / 8)})`; c.fillText('♔♕♖♗♘♙01'[(p.y / p.s + i * 3 | 0) % 8], p.x, p.y - i * p.s); } })],
  bubbles: [drift(26, (w, h) => ({ x: R() * w, y: R() * h, s: w * (.005 + R() * .016), t: R() * 6 }), (p, dt, w, h) => { p.t += dt * 2; p.y -= h * .09 * dt * (1 + p.s / w * 40); p.x += Math.sin(p.t) * w * .02 * dt; if (p.y < -9) { p.y = h + 9; p.x = R() * w; } }, (c, p) => { c.strokeStyle = 'rgba(220,250,255,.65)'; c.fillStyle = 'rgba(220,250,255,.12)'; c.lineWidth = 1.2; c.beginPath(); c.arc(p.x, p.y, p.s, 0, 7); c.fill(); c.stroke(); })],
  waves: [whole((c, t, w, h) => { for (let i = 0; i < 5; i++) { c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = w * .008; c.beginPath(); for (let x = 0; x <= w; x += w / 30) { const y = h * (.1 + i * .2) + Math.sin(x / w * 12 + t * 1.3 + i) * h * .018; x ? c.lineTo(x, y) : c.moveTo(x, y); } c.stroke(); } })],
  smoke: [drift(14, (w, h) => ({ x: R() * w, y: R() * h, s: w * (.12 + R() * .14), t: R() * 6, v: (R() - .5) * .06 }), (p, dt, w) => { p.t += dt * .5; p.x += p.v * w * dt; if (p.x < -p.s) p.x = w + p.s; if (p.x > w + p.s) p.x = -p.s; }, (c, p) => { const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.s); g.addColorStop(0, `rgba(130,100,180,${.12 + .08 * Math.sin(p.t)})`); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(p.x - p.s, p.y - p.s, p.s * 2, p.s * 2); })],
  disco: [whole((c, t, w, h) => { c.globalCompositeOperation = 'lighter'; for (let i = 0; i < 10; i++) { const x = w / 2 + Math.cos(t * .7 + i * .63 * 2) * w * .42 * Math.sin(i + t * .2), y = h / 2 + Math.sin(t * .9 + i * 1.3) * h * .42, r = w * .12, g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, `hsla(${(i * 36 + t * 50) % 360},100%,65%,.38)`); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); } })],
  fireworks: [whole((c, t, w, h, m) => { m.l ||= []; if (t > (m.next || 0)) { m.next = t + .7 + R(); m.l.push({ t, x: w * (.1 + R() * .8), y: h * (.1 + R() * .6), c: R() * 360 }); } m.l = m.l.filter(f => t - f.t < 1.3); for (const f of m.l) { const k = (t - f.t) / 1.3; c.fillStyle = `hsla(${f.c},100%,70%,${1 - k})`; for (let i = 0; i < 18; i++) { const a = i * Math.PI / 9, r = w * .15 * Math.sqrt(k); c.beginPath(); c.arc(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r + k * k * h * .05, w * .005, 0, 7); c.fill(); } } })],
  confetti: [drift(36, (w, h) => ({ x: R() * w, y: R() * h, t: R() * 6, v: .05 + R() * .08, c: `hsl(${R() * 360},90%,60%)` }), (p, dt, w, h) => { p.t += dt * 3; p.y += p.v * h * dt; if (p.y > h) { p.y = -5; p.x = R() * w; } }, (c, p, w) => { c.save(); c.translate(p.x, p.y); c.rotate(p.t); c.scale(1, Math.sin(p.t * 1.4)); c.globalAlpha = .75; c.fillStyle = p.c; c.fillRect(-w * .009, -w * .005, w * .018, w * .01); c.restore(); })],
  snow: [dots({ n: 55, cols: ['#fff'], size: .006, vy: .07, a: .85 })],
  rain: [dots({ n: 55, cols: ['#e8f4ff'], size: .025, vy: .8, a: .4, line: 1.6 })],
  fireflies: [dots({ n: 20, cols: ['#f6ff8a', '#ffe27a'], size: .006, vy: -.01, tw: 1.5, a: .95 })],
  sparkle: [dots({ n: 34, cols: ['#fff3b0', '#ffd23f'], size: .0045, vy: .01, tw: 2.4, a: .95 })],
  slime: [dots({ n: 20, cols: ['#b9f227', '#7fc41a'], size: .014, vy: -.05, a: .4 })],
  petals: [glyph(['🌸'], false, 10, .035)], leaves: [glyph(['🍁', '🍂'], false, 10, .042)], ghosts: [glyph(['👻'], true, 5, .07)], bats: [glyph(['🦇'], true, 8, .05)],
  pizza: [glyph(['🍕'])], ducks: [glyph(['🦆', '🐤'])], rolls: [glyph(['🧻', '💩'])], mice: [glyph(['🐭', '🧀'])], burgers: [glyph(['🍔', '🍟'])], tacos: [glyph(['🌮', '🌶️'])], socks: [glyph(['🧦'])],
  aplus: [glyph(['💯', '✏️'], false, 7)], bananas: [glyph(['🍌', '🐵'])], cats: [glyph(['🐱', '🧶'])], moods: [glyph(['😂', '😎', '🤯', '🥳'])], hearts: [glyph(['❤️', '💕'], true)], candy: [glyph(['🍬', '🍭'])], money: [glyph(['💵', '💰', '💎'])],
};

// Starts an animation on a canvas and returns a function that stops it.
export function startFx(canvas, name) {
  const layers = FX[name];
  if (!layers) return () => {};
  const c = canvas.getContext('2d');
  let w = 0, h = 0, raf = 0, last = 0, t = 0, sets = null;
  const size = () => { const r = canvas.getBoundingClientRect(); if (!r.width) return false; const s = Math.min(1.5, devicePixelRatio || 1); const W = Math.round(r.width * s), H = Math.round(r.height * s); if (W !== w || H !== h) { canvas.width = w = W; canvas.height = h = H; sets = layers.map(l => (l.make ? Array.from({ length: l.n }, () => l.make(w, h, true)) : {})); } return true; };
  const frame = now => {
    raf = requestAnimationFrame(frame);
    if (now - last < 32) return;
    const dt = Math.min(.08, (now - last) / 1000); last = now; t += dt;
    if (!size()) return;
    c.clearRect(0, 0, w, h);
    layers.forEach((l, i) => {
      c.save();
      if (l.scene) l.scene(c, t, w, h, sets[i]);
      else for (const p of sets[i]) { l.step(p, dt, w, h, l.make); l.draw(c, p, w, h); }
      c.restore();
    });
  };
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); c.clearRect(0, 0, w, h); };
}
