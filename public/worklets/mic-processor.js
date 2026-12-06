// Downsamples mic audio to 16 kHz mono, 16-bit PCM, posted in 40 ms chunks
// (640 samples), plus an RMS level for the voice ring.
class MicProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.chunk = new Int16Array(640);
    this.filled = 0;
    this.pos = 0; // fractional read position into the incoming stream
    this.acc = 0;
    this.accN = 0;
    this.levelSum = 0;
    this.levelN = 0;
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const s = ch[i];
      this.acc += s;
      this.accN++;
      this.levelSum += s * s;
      this.levelN++;
      this.pos += 1;
      if (this.pos >= this.ratio) {
        this.pos -= this.ratio;
        const v = Math.max(-1, Math.min(1, this.acc / this.accN));
        this.acc = 0;
        this.accN = 0;
        this.chunk[this.filled++] = v < 0 ? v * 0x8000 : v * 0x7fff;
        if (this.filled === this.chunk.length) {
          const rms = Math.sqrt(this.levelSum / Math.max(1, this.levelN));
          this.levelSum = 0;
          this.levelN = 0;
          this.port.postMessage({ pcm: this.chunk.buffer, rms }, [this.chunk.buffer]);
          this.chunk = new Int16Array(640);
          this.filled = 0;
        }
      }
    }
    return true;
  }
}

registerProcessor("mic-processor", MicProcessor);
