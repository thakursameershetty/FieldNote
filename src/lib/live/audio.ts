"use client";

export function bytesToBase64(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  }
  return btoa(s);
}

export function base64ToBytes(b64: string) {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** What the phone's own voice processing ended up doing (browsers ignore what they can't do). */
export interface MicInfo {
  noiseSuppression?: boolean;
  echoCancellation?: boolean;
  autoGainControl?: boolean;
  voiceIsolation?: boolean;
  label?: string;
}

/**
 * Mic → 16 kHz PCM chunks through an AudioWorklet.
 * Cleans the signal before it leaves the phone: the browser's echo cancellation,
 * noise suppression and (where the device has it) voice isolation, then a
 * high-pass filter that removes low rumble such as drills, compressors and fans.
 */
export class MicCapture {
  private ctx?: AudioContext;
  private stream?: MediaStream;
  private node?: AudioWorkletNode;
  info: MicInfo = {};

  async start(onChunk: (pcm: ArrayBuffer, rms: number) => void) {
    const supported = navigator.mediaDevices.getSupportedConstraints() as Record<string, boolean>;
    const audio: MediaTrackConstraints & Record<string, unknown> = {
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
      channelCount: 1,
    };
    // Newer Chrome/Safari: isolate the nearest voice from other voices and noise.
    if (supported.voiceIsolation) audio.voiceIsolation = true;
    this.stream = await navigator.mediaDevices.getUserMedia({ audio });
    const track = this.stream.getAudioTracks()[0];
    const st = (track?.getSettings?.() ?? {}) as MediaTrackSettings & { voiceIsolation?: boolean };
    this.info = {
      noiseSuppression: st.noiseSuppression,
      echoCancellation: st.echoCancellation,
      autoGainControl: st.autoGainControl,
      voiceIsolation: st.voiceIsolation,
      label: track?.label,
    };
    this.ctx = new AudioContext();
    await this.ctx.audioWorklet.addModule("/worklets/mic-processor.js");
    const src = this.ctx.createMediaStreamSource(this.stream);
    // Speech lives above ~120 Hz; below that is mostly machine rumble and handling noise.
    const highpass = this.ctx.createBiquadFilter();
    highpass.type = "highpass";
    highpass.frequency.value = 120;
    highpass.Q.value = 0.7;
    this.node = new AudioWorkletNode(this.ctx, "mic-processor");
    this.node.port.onmessage = (e) => onChunk(e.data.pcm, e.data.rms);
    src.connect(highpass).connect(this.node);
    // Keep the graph pulling without making the mic audible.
    const mute = this.ctx.createGain();
    mute.gain.value = 0;
    this.node.connect(mute).connect(this.ctx.destination);
  }

  stop() {
    this.node?.port.close();
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    void this.ctx?.close();
    this.ctx = undefined;
    this.stream = undefined;
    this.node = undefined;
  }
}

/** 24 kHz PCM playback with a 120 ms jitter buffer and instant flush on barge-in. */
export class PcmPlayer {
  private ctx: AudioContext;
  private analyser: AnalyserNode;
  private sources = new Set<AudioBufferSourceNode>();
  private nextStart = 0;
  samplesReceived = 0;
  onIdle?: () => void;

  constructor() {
    this.ctx = new AudioContext({ sampleRate: 24000 });
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyser.connect(this.ctx.destination);
  }

  async resume() {
    if (this.ctx.state !== "running") await this.ctx.resume();
  }

  get playing() {
    return this.sources.size > 0;
  }

  play(pcm: Uint8Array) {
    const n = pcm.byteLength >> 1;
    if (!n) return;
    this.samplesReceived += n;
    const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    const buf = this.ctx.createBuffer(1, n, 24000);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < n; i++) ch[i] = view.getInt16(i * 2, true) / 0x8000;
    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.connect(this.analyser);
    const now = this.ctx.currentTime;
    if (this.nextStart < now) this.nextStart = now + 0.12;
    src.start(this.nextStart);
    this.nextStart += buf.duration;
    this.sources.add(src);
    src.onended = () => {
      this.sources.delete(src);
      if (!this.sources.size) this.onIdle?.();
    };
  }

  /** Stop everything now. Returns how long the stop took in ms. */
  flush() {
    const t0 = performance.now();
    for (const s of this.sources) {
      s.onended = null;
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
      s.disconnect();
    }
    this.sources.clear();
    this.nextStart = 0;
    return performance.now() - t0;
  }

  level() {
    const data = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (const v of data) sum += ((v - 128) / 128) ** 2;
    return Math.sqrt(sum / data.length);
  }

  close() {
    this.flush();
    void this.ctx.close();
  }
}

/** 16 kHz mono 16-bit PCM chunks → a WAV blob (Gemini accepts audio/wav inline). */
export function pcmToWav(chunks: ArrayBuffer[], sampleRate = 16000) {
  const dataLen = chunks.reduce((s, c) => s + c.byteLength, 0);
  const buf = new ArrayBuffer(44 + dataLen);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((ch, i) => v.setUint8(o + i, ch.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + dataLen, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, dataLen, true);
  let o = 44;
  for (const c of chunks) {
    new Uint8Array(buf, o, c.byteLength).set(new Uint8Array(c));
    o += c.byteLength;
  }
  return new Blob([buf], { type: "audio/wav" });
}
