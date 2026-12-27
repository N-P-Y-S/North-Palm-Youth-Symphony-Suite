const bufferCache = new Map<string, AudioBuffer>();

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
