// Runs next to the sound card: turns the microphone into 16 kHz pieces of 0.1 s.
class Mic extends AudioWorkletProcessor {
  constructor() { super(); this.step = sampleRate / 16000; this.pos = 0; this.sum = 0; this.n = 0; this.out = new Float32Array(1600); this.k = 0; }
  process(inputs) {
    const x = inputs[0]?.[0]; if (!x) return true;
    for (let i = 0; i < x.length; i++) {
      this.sum += x[i]; this.n++; this.pos++;
      if (this.pos >= this.step) { this.pos -= this.step; this.out[this.k++] = this.sum / this.n; this.sum = 0; this.n = 0; if (this.k === 1600) { this.port.postMessage(this.out.slice()); this.k = 0; } }
    }
    return true;
  }
}
registerProcessor('mic', Mic);
