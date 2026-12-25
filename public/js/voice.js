// The voice in a lesson. It travels over the same connection as the chess moves,
// so it works on every network where the game works. Sound is 16 kHz, packed to 4
// bits a sample (IMA ADPCM): about 64 kbit per second, and nothing when silent.
const STEP = [7, 8, 9, 10, 11, 12, 13, 14, 16, 17, 19, 21, 23, 25, 28, 31, 34, 37, 41, 45, 50, 55, 60, 66, 73, 80, 88, 97, 107, 118, 130, 143, 157, 173, 190, 209, 230, 253, 279, 307, 337, 371, 408, 449, 494, 544, 598, 658, 724, 796, 876, 963, 1060, 1166, 1282, 1411, 1552, 1707, 1878, 2066, 2272, 2499, 2749, 3024, 3327, 3660, 4026, 4428, 4871, 5358, 5894, 6484, 7132, 7845, 8630, 9493, 10442, 11487, 12635, 13899, 15289, 16818, 18500, 20350, 22385, 24623, 27086, 29794, 32767];
const TURN = [-1, -1, -1, -1, 2, 4, 6, 8], clip = (v, a, b) => Math.max(a, Math.min(b, v));
const next = (s, code) => { // one step of the codec, the same for both sides
  const st = STEP[s.i]; let d = st >> 3; if (code & 4) d += st; if (code & 2) d += st >> 1; if (code & 1) d += st >> 2;
  s.p = clip(s.p + (code & 8 ? -d : d), -32768, 32767); s.i = clip(s.i + TURN[code & 7], 0, 88); return s.p;
};
export function pack(f, s) { // 1600 samples -> 803 bytes
  const out = new Uint8Array(3 + (f.length >> 1)); out[0] = s.p & 255; out[1] = (s.p >> 8) & 255; out[2] = s.i;
  for (let k = 0; k < f.length; k++) {
    const x = clip(Math.round(f[k] * 32767), -32768, 32767); let d = x - s.p, c = 0, st = STEP[s.i]; if (d < 0) { c = 8; d = -d; }
    if (d >= st) { c |= 4; d -= st; } st >>= 1; if (d >= st) { c |= 2; d -= st; } st >>= 1; if (d >= st) c |= 1;
    next(s, c); out[3 + (k >> 1)] |= k & 1 ? c << 4 : c;
  }
  return out;
}
export function unpack(b) {
  const s = { p: (b[0] | (b[1] << 8)) << 16 >> 16, i: clip(b[2], 0, 88) }, f = new Float32Array((b.length - 3) * 2);
  for (let k = 0; k < f.length; k++) f[k] = next(s, k & 1 ? b[3 + (k >> 1)] >> 4 : b[3 + (k >> 1)] & 15) / 32768;
  return f;
}
const text = b => { let s = ''; for (const x of b) s += String.fromCharCode(x); return btoa(s); };
const bytes = t => Uint8Array.from(atob(t), c => c.charCodeAt(0));
const loud = f => { let m = 0; for (const x of f) m += x * x; return Math.sqrt(m / f.length); };

export class Voice {
  // send(text) sends a piece of sound. on.level(mine, theirs) for the meters, on.change()
  constructor(send, on) { Object.assign(this, { send, on, on_: false, at: 0, quiet: 0, state: { p: 0, i: 0 }, blocked: false }); }
  sound() {
    if (!this.ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'play-and-record'; } catch { /* only on iPhones */ } // otherwise the silent switch mutes it
      this.ctx = new (window.AudioContext || window.webkitAudioContext)(); this.ctx.onstatechange = () => this.check();
    }
    return this.ctx;
  }
  check() { const b = !!this.ctx && this.ctx.state !== 'running'; if (b !== this.blocked) { this.blocked = b; this.on.change(); } }
  hear() { this.sound().resume().then(() => this.check(), () => {}); }
  async start() {
    const ctx = this.sound(); ctx.resume().catch(() => {});
    const s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    if (this.closed) { s.getTracks().forEach(t => t.stop()); return; }
    if (!this.ready) this.ready = ctx.audioWorklet.addModule(new URL('./mic-worklet.js', import.meta.url)); await this.ready; await ctx.resume();
    this.stream = s; this.src = ctx.createMediaStreamSource(s); this.node = new AudioWorkletNode(ctx, 'mic', { numberOfOutputs: 1 });
    const mute = ctx.createGain(); mute.gain.value = 0; this.src.connect(this.node).connect(mute).connect(ctx.destination); // must be connected to run, but silent
    this.node.port.onmessage = e => {
      const v = loud(e.data); this.on.level(v, null); this.quiet = v < .003 ? this.quiet + 1 : 0;
      if (this.on_ && this.quiet < 8) this.send(text(pack(e.data, this.state))); // stop sending after 0.8 s of silence
    };
    s.getTracks()[0].onended = () => { if (this.on_) this.stop(); };
    this.on_ = true; this.check(); this.on.change();
  }
  stop() { this.on_ = false; this.stream?.getTracks().forEach(t => t.stop()); this.src?.disconnect(); this.node?.disconnect(); this.stream = this.src = this.node = null; this.on.level(0, null); this.on.change(); }
  play(t) {
    const ctx = this.sound(); let f; try { f = unpack(bytes(t)); } catch { return; }
    this.on.level(null, loud(f)); if (ctx.state !== 'running') { ctx.resume().catch(() => {}); this.check(); if (ctx.state !== 'running') return; }
    const b = ctx.createBuffer(1, f.length, 16000); b.copyToChannel(f, 0); const n = ctx.createBufferSource(); n.buffer = b; n.connect(ctx.destination);
    if (this.at < ctx.currentTime + .02) this.at = ctx.currentTime + .15; if (this.at > ctx.currentTime + .9) return; // a little cushion, but never far behind
    n.start(this.at); this.at += b.duration;
  }
  close() { this.closed = true; if (this.on_) this.stop(); this.ctx?.close().catch(() => {}); }
}
