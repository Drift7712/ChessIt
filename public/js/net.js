// Connection to the game server. Reconnects by itself and logs back in.
export class Net {
  constructor(url) { this.url = url; this.n = 0; this.wait = new Map(); this.on = () => {}; this.back = 500; this.open(); }
  open() {
    const ws = this.ws = new WebSocket(this.url);
    ws.onopen = () => { this.back = 500; this.on({ t: 'up' }); };
    ws.onmessage = e => { const m = JSON.parse(e.data); if (m.re !== undefined) { const w = this.wait.get(m.re); this.wait.delete(m.re); if (w) m.err ? w[1](new Error(m.err)) : w[0](m.ok); } else this.on(m); };
    ws.onclose = () => { for (const [, r] of this.wait.values()) r(new Error('No connection. Trying again.')); this.wait.clear(); this.on({ t: 'down' }); setTimeout(() => this.open(), this.back); this.back = Math.min(8000, this.back * 1.7); };
  }
  call(t, d) {
    return new Promise((res, rej) => {
      if (this.ws.readyState !== 1) { rej(new Error('No connection. Trying again.')); return; }
      const id = ++this.n; this.wait.set(id, [res, rej]); this.ws.send(JSON.stringify({ id, t, d }));
    });
  }
}
