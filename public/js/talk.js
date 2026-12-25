// Microphone and screen sharing between the two people of a lesson. The sound and
// the picture go straight from one browser to the other (WebRTC); our server only
// passes on the messages that connect them.
export class Talk {
  // send(data) passes a message to the other side. on = { change() }
  constructor(polite, send, on) { Object.assign(this, { polite, send, on, making: false, mic: null, screen: null, heard: null, seen: null, state: '' }); }
  open() {
    if (this.pc) return this.pc;
    const pc = this.pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    pc.onicecandidate = e => { if (e.candidate) this.send({ c: e.candidate.toJSON() }); };
    pc.onnegotiationneeded = async () => { try { this.making = true; await pc.setLocalDescription(); this.send({ d: pc.localDescription.toJSON() }); } catch (e) { console.warn(e); } finally { this.making = false; } };
    pc.onconnectionstatechange = () => { this.state = pc.connectionState; if (this.state === 'failed') pc.restartIce(); this.on.change(); };
    pc.ontrack = e => {
      const s = new MediaStream([e.track]), key = e.track.kind === 'audio' ? 'heard' : 'seen'; this[key] = s;
      if (key === 'heard') { this.audio ||= new Audio(); this.audio.srcObject = s; this.audio.play().catch(() => { this.blocked = true; this.on.change(); }); }
      e.track.onmute = () => { if (this[key] === s) { this[key] = null; this.on.change(); } }; e.track.onunmute = () => { this[key] = s; this.on.change(); };
      this.on.change();
    };
    return pc;
  }
  hear() { this.audio?.play().then(() => { this.blocked = false; this.on.change(); }, () => {}); }
  // "Perfect negotiation": if both start at once, the polite side gives way.
  async take({ d, c }) {
    const pc = this.open();
    try {
      if (d) {
        const clash = d.type === 'offer' && (this.making || pc.signalingState !== 'stable'); this.skip = !this.polite && clash; if (this.skip) return;
        await pc.setRemoteDescription(d); if (d.type === 'offer') { await pc.setLocalDescription(); this.send({ d: pc.localDescription.toJSON() }); }
      } else if (c) { try { await pc.addIceCandidate(c); } catch (e) { if (!this.skip) throw e; } }
    } catch (e) { console.warn(e); }
  }
  async toggle(kind) { // 'mic' or 'screen'
    if (this[kind]) { const { track, sender } = this[kind]; track.stop(); this.pc.removeTrack(sender); this[kind] = null; this.on.change(); return; }
    const s = kind === 'mic' ? await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } }) : await navigator.mediaDevices.getDisplayMedia({ video: true, ...(this.on.careful?.() ? { selfBrowserSurface: 'exclude', monitorTypeSurfaces: 'exclude', surfaceSwitching: 'exclude' } : {}) });
    const track = s.getTracks()[0]; if (this.closed) { track.stop(); return; }
    if (kind === 'screen') { // what is shared: 'browser' (a tab), 'window' or 'monitor' (everything)
      this.surface = track.getSettings().displaySurface || 'monitor';
      if (this.surface === 'monitor' && this.on.careful?.()) { track.stop(); throw new Error('Pick one tab or one window. Your student would see your menu on the whole screen.'); }
    }
    this[kind] = { track, sender: this.open().addTrack(track, s) };
    track.onended = () => { if (this[kind]?.track === track) this.toggle(kind); }; this.on.change(); // "Stop sharing" in the browser
  }
  close() { this.closed = true; this.mic?.track.stop(); this.screen?.track.stop(); this.pc?.close(); if (this.audio) this.audio.srcObject = null; }
}
