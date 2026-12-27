import type { SfxId } from "./types";

export const STARTER_SFX: { id: Exclude<SfxId, "custom">; name: string }[] = [
  { id: "pop", name: "Pop" },
  { id: "click", name: "Click" },
  { id: "whoosh", name: "Whoosh" },
  { id: "boing", name: "Boing" },
  { id: "typing", name: "Typing" },
  { id: "thud", name: "Thud" },
  { id: "sparkle", name: "Sparkle Chime" },
  { id: "sting", name: "Dramatic Sting" },
  { id: "splash", name: "Splash" },
];

const bufferCache = new Map<string, AudioBuffer>();

function envGain(ctx: AudioContext, start: number, attack: number, hold: number, release: number, peak = 0.4): GainNode {
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + attack);
  gain.gain.setValueAtTime(peak, start + attack + hold);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + attack + hold + release);
  return gain;
}

function noiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function playSfx(ctx: AudioContext, id: Exclude<SfxId, "custom">, when = ctx.currentTime, dest: AudioNode = ctx.destination): void {
  if (id === "pop") {
    const osc = ctx.createOscillator();
    const gain = envGain(ctx, when, 0.005, 0.02, 0.08, 0.5);
    osc.type = "sine";
    osc.frequency.setValueAtTime(620, when);
    osc.frequency.exponentialRampToValueAtTime(180, when + 0.1);
    osc.connect(gain).connect(dest);
    osc.start(when);
    osc.stop(when + 0.12);
    return;
  }
  if (id === "click") {
    const osc = ctx.createOscillator();
    const gain = envGain(ctx, when, 0.001, 0.01, 0.04, 0.28);
    osc.type = "square";
    osc.frequency.setValueAtTime(1400, when);
    osc.connect(gain).connect(dest);
    osc.start(when);
    osc.stop(when + 0.06);
    return;
  }
  if (id === "whoosh") {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuffer(ctx, 0.35);
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(400, when);
    filter.frequency.exponentialRampToValueAtTime(2400, when + 0.28);
    const gain = envGain(ctx, when, 0.04, 0.08, 0.2, 0.28);
    src.connect(filter).connect(gain).connect(dest);
    src.start(when);
    src.stop(when + 0.36);
    return;
  }
  if (id === "boing") {
    const osc = ctx.createOscillator();
    const gain = envGain(ctx, when, 0.01, 0.08, 0.28, 0.38);
    osc.type = "sine";
    osc.frequency.setValueAtTime(180, when);
    osc.frequency.exponentialRampToValueAtTime(420, when + 0.08);
    osc.frequency.exponentialRampToValueAtTime(140, when + 0.22);
    osc.frequency.exponentialRampToValueAtTime(260, when + 0.34);
    osc.connect(gain).connect(dest);
    osc.start(when);
    osc.stop(when + 0.4);
    return;
  }
  if (id === "typing") {
    for (let i = 0; i < 6; i += 1) {
      const t = when + i * 0.07;
      const osc = ctx.createOscillator();
      const gain = envGain(ctx, t, 0.001, 0.008, 0.03, 0.18);
      osc.type = "square";
      osc.frequency.setValueAtTime(900 + (i % 3) * 180, t);
      osc.connect(gain).connect(dest);
      osc.start(t);
      osc.stop(t + 0.04);
    }
    return;
  }
  if (id === "thud") {
    const osc = ctx.createOscillator();
    const gain = envGain(ctx, when, 0.004, 0.04, 0.18, 0.55);
    osc.type = "sine";
    osc.frequency.setValueAtTime(140, when);
    osc.frequency.exponentialRampToValueAtTime(50, when + 0.2);
    osc.connect(gain).connect(dest);
    osc.start(when);
    osc.stop(when + 0.24);
    return;
  }
  if (id === "sparkle") {
    [880, 1174, 1568, 2093].forEach((freq, i) => {
      const t = when + i * 0.06;
      const osc = ctx.createOscillator();
      const gain = envGain(ctx, t, 0.005, 0.04, 0.16, 0.18);
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, t);
      osc.connect(gain).connect(dest);
      osc.start(t);
      osc.stop(t + 0.22);
    });
    return;
  }
  if (id === "sting") {
    [196, 233, 311].forEach((freq) => {
      const osc = ctx.createOscillator();
      const gain = envGain(ctx, when, 0.01, 0.18, 0.4, 0.2);
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, when);
      osc.connect(gain).connect(dest);
      osc.start(when);
      osc.stop(when + 0.62);
    });
    return;
  }
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer(ctx, 0.4);
  const filter = ctx.createBiquadFilter();
  filter.type = "lowpass";
  filter.frequency.setValueAtTime(1800, when);
  filter.frequency.exponentialRampToValueAtTime(300, when + 0.35);
  const gain = envGain(ctx, when, 0.01, 0.05, 0.28, 0.32);
  src.connect(filter).connect(gain).connect(dest);
  src.start(when);
  src.stop(when + 0.4);
}

export async function decodeAudio(ctx: AudioContext, src: string): Promise<AudioBuffer> {
  const cached = bufferCache.get(src);
  if (cached) return cached;
  const response = await fetch(src);
  const data = await response.arrayBuffer();
  const buffer = await ctx.decodeAudioData(data.slice(0));
  bufferCache.set(src, buffer);
  return buffer;
}

export function amplitudeAt(buffer: AudioBuffer, time: number, windowSec = 0.05): number {
  if (time < 0 || time > buffer.duration) return 0;
  const data = buffer.getChannelData(0);
  const start = Math.max(0, Math.floor(time * buffer.sampleRate));
  const len = Math.max(1, Math.floor(windowSec * buffer.sampleRate));
  let sum = 0;
  let n = 0;
  for (let i = 0; i < len; i += 1) {
    const sample = data[start + i];
    if (sample === undefined) break;
    sum += sample * sample;
    n += 1;
  }
  return n ? Math.sqrt(sum / n) : 0;
}

export function drawWaveform(canvas: HTMLCanvasElement, buffer: AudioBuffer | null, emptyLabel = "No audio yet"): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#eef3fb";
  ctx.fillRect(0, 0, width, height);
  if (!buffer) {
    ctx.fillStyle = "#6b7789";
    ctx.font = "14px Segoe UI, sans-serif";
    ctx.fillText(emptyLabel, 12, height / 2 + 4);
    return;
  }
  paintWaveform(ctx, buffer, 0, 0, width, height, "#1f6feb");
}

export function paintWaveform(
  ctx: CanvasRenderingContext2D,
  buffer: AudioBuffer,
  x: number,
  y: number,
  w: number,
  h: number,
  color: string,
  offsetSec = 0,
  durationSec = buffer.duration,
): void {
  const data = buffer.getChannelData(0);
  const startSample = Math.floor(offsetSec * buffer.sampleRate);
  const span = Math.max(1, Math.floor(durationSec * buffer.sampleRate));
  const dpr = Math.max(1, ctx.getTransform().a || 1);
  const columns = Math.max(1, Math.round(w * dpr));
  const step = Math.max(1, Math.floor(span / columns));
  ctx.strokeStyle = color;
  ctx.lineWidth = 1 / dpr;
  ctx.beginPath();
  for (let column = 0; column < columns; column += 1) {
    let min = 1;
    let max = -1;
    const start = startSample + column * step;
    for (let i = 0; i < step; i += 1) {
      const v = data[start + i] ?? 0;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    const cx = x + column / dpr;
    ctx.moveTo(cx, y + ((1 + min) * h) / 2);
    ctx.lineTo(cx, y + ((1 + max) * h) / 2);
  }
  ctx.stroke();
}

function writeString(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
}

export function encodeWavDataUrl(samples: Float32Array, sampleRate: number): string {
  const bytes = samples.length * 2;
  const buffer = new ArrayBuffer(44 + bytes);
  const view = new DataView(buffer);
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + bytes, true);
  writeString(view, 8, "WAVE");
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeString(view, 36, "data");
  view.setUint32(40, bytes, true);
  let offset = 44;
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }
  const blob = new Blob([buffer], { type: "audio/wav" });
  const bytesArr = new Uint8Array(buffer);
  let binary = "";
  for (let i = 0; i < bytesArr.length; i += 1) binary += String.fromCharCode(bytesArr[i]!);
  void blob;
  return `data:audio/wav;base64,${btoa(binary)}`;
}

export function makeSampleTalkTrack(duration = 10): { src: string; duration: number } {
  const sampleRate = 22050;
  const samples = new Float32Array(Math.floor(duration * sampleRate));
  const talking = (t: number): boolean =>
    (t >= 0.15 && t < 1.55) ||
    (t >= 1.7 && t < 3.05) ||
    (t >= 3.35 && t < 4.15) ||
    (t >= 4.55 && t < 5.35) ||
    (t >= 6.55 && t < 7.85) ||
    (t >= 8.15 && t < 9.2);
  for (let i = 0; i < samples.length; i += 1) {
    const t = i / sampleRate;
    if (!talking(t)) {
      samples[i] = 0;
      continue;
    }
    const syllable = 0.55 + 0.45 * Math.sin(t * 18);
    const voice =
      Math.sin(2 * Math.PI * 196 * t) * 0.22 +
      Math.sin(2 * Math.PI * 392 * t) * 0.12 +
      Math.sin(2 * Math.PI * 620 * t) * 0.06;
    samples[i] = voice * syllable;
  }
  return { src: encodeWavDataUrl(samples, sampleRate), duration };
}

export class MicMeter {
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private raf = 0;

  async start(ctx: AudioContext, onLevel: (level: number) => void): Promise<MediaStream> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const source = ctx.createMediaStreamSource(this.stream);
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    source.connect(this.analyser);
    const data = new Uint8Array(this.analyser.frequencyBinCount);
    const tick = () => {
      if (!this.analyser) return;
      this.analyser.getByteTimeDomainData(data);
      let sum = 0;
      for (const value of data) {
        const n = (value - 128) / 128;
        sum += n * n;
      }
      onLevel(Math.min(1, Math.sqrt(sum / data.length) * 4));
      this.raf = requestAnimationFrame(tick);
    };
    tick();
    return this.stream;
  }

  stop(): void {
    cancelAnimationFrame(this.raf);
    this.stream?.getTracks().forEach((track) => track.stop());
    this.stream = null;
    this.analyser = null;
  }
}
