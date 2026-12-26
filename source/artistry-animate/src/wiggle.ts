export const WIGGLE_FRAME_COUNT = 3;
export const WIGGLE_FPS = 8;
export const DEFAULT_WIGGLE_STRENGTH = 1.8;
export const MIN_WIGGLE_STRENGTH = 0.5;
export const MAX_WIGGLE_STRENGTH = 4;

const frameCache = new Map<string, Promise<string[]>>();

export function clampWiggleStrength(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_WIGGLE_STRENGTH;
  return Math.max(MIN_WIGGLE_STRENGTH, Math.min(MAX_WIGGLE_STRENGTH, value));
}

function hash2(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function fade(t: number): number {
  return t * t * (3 - 2 * t);
}

function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = fade(x - x0);
  const fy = fade(y - y0);
  const n00 = hash2(x0, y0, seed);
  const n10 = hash2(x0 + 1, y0, seed);
  const n01 = hash2(x0, y0 + 1, seed);
  const n11 = hash2(x0 + 1, y0 + 1, seed);
  const nx0 = n00 + (n10 - n00) * fx;
  const nx1 = n01 + (n11 - n01) * fx;
  return nx0 + (nx1 - nx0) * fy;
}

function fbm(x: number, y: number, seed: number): number {
  return valueNoise(x, y, seed) * 0.72 + valueNoise(x * 2.07, y * 2.07, seed + 19) * 0.28;
}

function sampleBilinear(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  x: number,
  y: number,
): [number, number, number, number] {
  if (x < -1 || y < -1 || x > width || y > height) return [0, 0, 0, 0];
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const tx = x - x0;
  const ty = y - y0;

  const read = (px: number, py: number): [number, number, number, number] => {
    if (px < 0 || py < 0 || px >= width || py >= height) return [0, 0, 0, 0];
    const i = (py * width + px) * 4;
    const a = data[i + 3]! / 255;
    return [data[i]! * a, data[i + 1]! * a, data[i + 2]! * a, data[i + 3]!];
  };

  const c00 = read(x0, y0);
  const c10 = read(x1, y0);
  const c01 = read(x0, y1);
  const c11 = read(x1, y1);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const r = mix(mix(c00[0], c10[0], tx), mix(c01[0], c11[0], tx), ty);
  const g = mix(mix(c00[1], c10[1], tx), mix(c01[1], c11[1], tx), ty);
  const b = mix(mix(c00[2], c10[2], tx), mix(c01[2], c11[2], tx), ty);
  const a = mix(mix(c00[3], c10[3], tx), mix(c01[3], c11[3], tx), ty);
  if (a <= 0.5) return [0, 0, 0, 0];
  const inv = 255 / a;
  return [r * inv, g * inv, b * inv, a];
}

export function boilImageData(
  source: ImageData,
  seed: number,
  strength: number,
  wavelength: number,
): ImageData {
  const { width, height, data } = source;
  const out = new ImageData(width, height);
  const dest = out.data;
  const amp = clampWiggleStrength(strength);
  const wave = Math.max(25, Math.min(60, wavelength));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const nx = x / wave;
      const ny = y / wave;
      const dx = (fbm(nx, ny, seed) - 0.5) * 2 * amp;
      const dy = (fbm(nx + 17.2, ny + 9.4, seed + 31) - 0.5) * 2 * amp;
      const sample = sampleBilinear(data, width, height, x - dx, y - dy);
      const i = (y * width + x) * 4;
      dest[i] = sample[0];
      dest[i + 1] = sample[1];
      dest[i + 2] = sample[2];
      dest[i + 3] = sample[3];
    }
  }
  return out;
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not make wiggle frames"));
    img.src = src;
  });
}

function hashSrc(src: string): string {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(src.length / 64));
  for (let i = 0; i < src.length; i += step) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `${src.length}:${h >>> 0}`;
}

export async function makeWiggleFrames(src: string, strength = DEFAULT_WIGGLE_STRENGTH): Promise<string[]> {
  const amp = clampWiggleStrength(strength);
  const key = `${hashSrc(src)}:${amp.toFixed(2)}`;
  const cached = frameCache.get(key);
  if (cached) return cached;
  const pending = (async () => {
    const img = await loadImage(src);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, img.width);
    canvas.height = Math.max(1, img.height);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Could not make wiggle frames");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);
    const source = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const wavelengths = [34, 46, 58];
    const seeds = [11, 29, 47];
    const frames: string[] = [];
    for (let i = 0; i < WIGGLE_FRAME_COUNT; i += 1) {
      const boiled = boilImageData(source, seeds[i]!, amp, wavelengths[i]!);
      ctx.putImageData(boiled, 0, 0);
      frames.push(canvas.toDataURL("image/png"));
    }
    return frames;
  })();
  frameCache.set(key, pending);
  try {
    return await pending;
  } catch (error) {
    frameCache.delete(key);
    throw error;
  }
}
