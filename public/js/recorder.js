// Records the screen, or only a part of it, in the browser itself. The video goes
// to the downloads of the player; nothing is sent to the server.
export const canRecord = () => !!(navigator.mediaDevices?.getDisplayMedia && window.MediaRecorder);
const HANDLE = 'chessit-' + Math.random().toString(36).slice(2);
try { navigator.mediaDevices?.setCaptureHandleConfig?.({ handle: HANDLE, permittedOrigins: [location.origin] }); } catch { /* only in some browsers */ }
const TYPES = ['video/mp4;codecs=avc1.42E01F,mp4a.40.2', 'video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];

export class Recorder {
  // on = { change(), done(blob, name) }
  constructor(on) { this.on = on; this.state = ''; }
  // what: 'board' | 'page' | 'part' | 'screen'. Asks the browser for the picture.
  async open(what, mic) {
    const own = what === 'board' || what === 'page';
    this.stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 30 }, audio: false, ...(own ? { preferCurrentTab: true, selfBrowserSurface: 'include' } : {}) });
    this.track = this.stream.getVideoTracks()[0]; this.track.onended = () => (this.rec ? this.stop() : this.drop());
    this.mine = this.track.getCaptureHandle?.()?.handle === HANDLE; // is it really this page?
    if (mic) { try { this.mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }); } catch (e) { this.drop(); throw e; } }
    this.video = Object.assign(document.createElement('video'), { muted: true, playsInline: true, srcObject: this.stream }); await this.video.play();
    for (let i = 0; i < 40 && !this.video.videoWidth; i++) await new Promise(r => setTimeout(r, 50));
    return { width: this.video.videoWidth, height: this.video.videoHeight };
  }
  // area: null for everything, or a function that gives { x, y, w, h } as parts of 1.
  start(area, limit = 0) {
    const out = new MediaStream(this.mic ? this.mic.getAudioTracks() : []);
    if (area) out.addTrack(this.cut(area)); else out.addTrack(this.track);
    const type = TYPES.find(t => MediaRecorder.isTypeSupported(t)); this.parts = [];
    this.rec = new MediaRecorder(out, { ...(type ? { mimeType: type } : {}), videoBitsPerSecond: 5e6 });
    this.rec.ondataavailable = e => { if (e.data.size) this.parts.push(e.data); };
    this.rec.onstop = () => { const t = this.rec.mimeType || 'video/webm', b = new Blob(this.parts, { type: t.split(';')[0] }), d = new Date(), two = n => String(n).padStart(2, '0'); this.drop(); this.on.done(b, `ChessIt ${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}.${two(d.getMinutes())}.${/mp4/.test(t) ? 'mp4' : 'webm'}`); };
    this.rec.start(1000); this.ms = 0; this.at = Date.now(); this.state = 'on'; this.limit = limit || 60 * 60e3; this.on.change();
    this.tick = setInterval(() => { if (this.time() >= this.limit) this.stop(); else this.on.change(); }, 500);
  }
  // Draws only the wanted part on a canvas and records that.
  cut(area) {
    const c = this.canvas = document.createElement('canvas'), g = c.getContext('2d', { alpha: false }), W = this.video.videoWidth, H = this.video.videoHeight; let last = area() || { x: 0, y: 0, w: 1, h: 1 };
    const k = Math.min(1, 1920 / (last.w * W)); c.width = Math.max(2, Math.round(last.w * W * k / 2) * 2); c.height = Math.max(2, Math.round(last.h * H * k / 2) * 2);
    const draw = (src, w, h) => { const a = area(); if (a && a.w > 0 && a.h > 0) last = a; else if (!a) return; g.drawImage(src, last.x * w, last.y * h, last.w * w, last.h * h, 0, 0, c.width, c.height); };
    draw(this.video, W, H); const out = c.captureStream(30).getVideoTracks()[0];
    if (window.MediaStreamTrackProcessor) { // every new picture, also while another window is in front
      const r = new MediaStreamTrackProcessor({ track: this.track }).readable.getReader(); this.reader = r;
      (async () => { for (;;) { const { value: f, done } = await r.read(); if (done) return; draw(f, f.displayWidth, f.displayHeight); f.close(); } })().catch(() => {});
    } else { this.clock = new Worker(new URL('./ticker.js', import.meta.url)); this.clock.onmessage = () => draw(this.video, this.video.videoWidth, this.video.videoHeight); this.clock.postMessage(33); }
    return out;
  }
  time() { return this.ms + (this.state === 'on' ? Date.now() - this.at : 0); }
  pause() { if (this.state === 'on') { this.ms = this.time(); this.rec.pause(); this.state = 'paused'; } else if (this.state === 'paused') { this.at = Date.now(); this.rec.resume(); this.state = 'on'; } this.on.change(); }
  stop() { clearInterval(this.tick); if (this.rec && this.rec.state !== 'inactive') this.rec.stop(); }
  drop() { clearInterval(this.tick); this.state = ''; this.reader?.cancel().catch(() => {}); this.clock?.terminate(); for (const s of [this.stream, this.mic]) s?.getTracks().forEach(t => t.stop()); if (this.video) this.video.srcObject = null; this.on.change(); }
}
