// Screen sharing between the two people of a lesson (the voice is in voice.js). The
// picture goes straight from one browser to the other (WebRTC); our server only
// passes on the messages that connect them.
export class Talk {
  // send(data) passes a message to the other side. on = { change() }
  constructor(polite, send, on) { Object.assign(this, { polite, send, on, making: false, screen: null, seen: null, state: '' }); }
  open() {
    if (this.pc) return this.pc;
    const pc = this.pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] });
    pc.onicecandidate = e => { if (e.candidate) this.send({ c: e.candidate.toJSON() }); };
    pc.onnegotiationneeded = async () => { try { this.making = true; await pc.setLocalDescription(); this.send({ d: pc.localDescription.toJSON() }); } catch (e) { console.warn(e); } finally { this.making = false; } };
    pc.onconnectionstatechange = () => { this.state = pc.connectionState; if (this.state === 'failed') pc.restartIce(); this.on.change(); };
    pc.ontrack = e => {
      const s = this.seen = new MediaStream([e.track]);
      e.track.onmute = () => { if (this.seen === s) { this.seen = null; this.on.change(); } }; e.track.onunmute = () => { this.seen = s; this.on.change(); };
      this.on.change();
    };
    return pc;
  }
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
  async toggle() {
    if (this.screen) { const { track, sender } = this.screen; track.stop(); this.pc.removeTrack(sender); this.screen = null; this.on.change(); return; }
    const s = await navigator.mediaDevices.getDisplayMedia({ video: true, ...(this.on.careful?.() ? { selfBrowserSurface: 'exclude', monitorTypeSurfaces: 'exclude', surfaceSwitching: 'exclude' } : {}) });
    const track = s.getTracks()[0]; if (this.closed) { track.stop(); return; }
    // What is shared: 'browser' (a tab), 'window' or 'monitor' (everything).
    this.surface = track.getSettings().displaySurface || 'monitor';
    if (this.surface === 'monitor' && this.on.careful?.()) { track.stop(); throw new Error('Pick one tab or one window. Your student would see your menu on the whole screen.'); }
    this.screen = { track, sender: this.open().addTrack(track, s) };
    track.onended = () => { if (this.screen?.track === track) this.toggle(); }; this.on.change(); // "Stop sharing" in the browser
  }
  close() { this.closed = true; this.screen?.track.stop(); this.pc?.close(); }
}
