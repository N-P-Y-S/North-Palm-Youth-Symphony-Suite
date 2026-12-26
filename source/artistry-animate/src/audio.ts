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
  const response = await fetch(src);
  const data = await response.arrayBuffer();
  return ctx.decodeAudioData(data.slice(0));
}

export function drawWaveform(canvas: HTMLCanvasElement, buffer: AudioBuffer | null): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const { width, height } = canvas;
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = "#eef3fb";
  ctx.fillRect(0, 0, width, height);
  if (!buffer) {
    ctx.fillStyle = "#6b7789";
    ctx.font = "14px Segoe UI, sans-serif";
    ctx.fillText("No voiceover yet", 12, height / 2 + 4);
    return;
  }
  const data = buffer.getChannelData(0);
  const step = Math.max(1, Math.floor(data.length / width));
  ctx.strokeStyle = "#1f6feb";
  ctx.beginPath();
  for (let x = 0; x < width; x += 1) {
    let min = 1;
    let max = -1;
    const start = x * step;
    for (let i = 0; i < step; i += 1) {
      const v = data[start + i] ?? 0;
      if (v < min) min = v;
      if (v > max) max = v;
    }
    ctx.moveTo(x, ((1 + min) * height) / 2);
    ctx.lineTo(x, ((1 + max) * height) / 2);
  }
  ctx.stroke();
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
