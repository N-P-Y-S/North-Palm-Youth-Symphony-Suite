import type { MouthRegion } from "./types";

export interface PixelBuffer {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

export interface FaceFill {
  r: number;
  g: number;
  b: number;
}

const TRANSPARENT_ALPHA = 24;
const COLOR_MATCH = 48;

function clampRegion(width: number, height: number, region: MouthRegion): { x: number; y: number; w: number; h: number } {
  const x = Math.max(0, Math.floor(region.x));
  const y = Math.max(0, Math.floor(region.y));
  const right = Math.min(width, Math.ceil(region.x + region.w));
  const bottom = Math.min(height, Math.ceil(region.y + region.h));
  return { x, y, w: Math.max(0, right - x), h: Math.max(0, bottom - y) };
}

function pixelIndex(width: number, x: number, y: number): number {
  return (y * width + x) * 4;
}

function isTransparent(data: Uint8ClampedArray, index: number): boolean {
  return data[index + 3]! < TRANSPARENT_ALPHA;
}

function colorDistance(
  data: Uint8ClampedArray,
  index: number,
  fill: FaceFill,
): number {
  const dr = data[index]! - fill.r;
  const dg = data[index + 1]! - fill.g;
  const db = data[index + 2]! - fill.b;
  return Math.hypot(dr, dg, db);
}

export function sampleSurroundingFill(buffer: PixelBuffer, region: MouthRegion): FaceFill | null {
  const box = clampRegion(buffer.width, buffer.height, region);
  if (box.w <= 0 || box.h <= 0) return null;
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
  let opaque = 0;
  let transparent = 0;
  const consider = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= buffer.width || y >= buffer.height) return;
    const index = pixelIndex(buffer.width, x, y);
    if (isTransparent(buffer.data, index)) {
      transparent += 1;
      return;
    }
    opaque += 1;
    const key = `${buffer.data[index]! >> 4},${buffer.data[index + 1]! >> 4},${buffer.data[index + 2]! >> 4}`;
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bucket.count += 1;
    bucket.r += buffer.data[index]!;
    bucket.g += buffer.data[index + 1]!;
    bucket.b += buffer.data[index + 2]!;
    buckets.set(key, bucket);
  };

  const pad = 3;
  for (let x = box.x - pad; x < box.x + box.w + pad; x += 1) {
    for (let d = 1; d <= pad; d += 1) {
      consider(x, box.y - d);
      consider(x, box.y + box.h - 1 + d);
    }
  }
  for (let y = box.y; y < box.y + box.h; y += 1) {
    for (let d = 1; d <= pad; d += 1) {
      consider(box.x - d, y);
      consider(box.x + box.w - 1 + d, y);
    }
  }

  if (opaque < 8 || opaque < transparent) return null;
  let best: { count: number; r: number; g: number; b: number } | null = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.count > best.count) best = bucket;
  }
  if (!best) return null;
  return {
    r: Math.round(best.r / best.count),
    g: Math.round(best.g / best.count),
    b: Math.round(best.b / best.count),
  };
}

function markExteriorTransparency(buffer: PixelBuffer): Uint8Array {
  const { width, height, data } = buffer;
  const exterior = new Uint8Array(width * height);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const id = y * width + x;
    if (exterior[id]) return;
    if (!isTransparent(data, id * 4)) return;
    exterior[id] = 1;
    stack.push(id);
  };
  for (let x = 0; x < width; x += 1) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    push(0, y);
    push(width - 1, y);
  }
  while (stack.length) {
    const id = stack.pop()!;
    const x = id % width;
    const y = (id - x) / width;
    push(x - 1, y);
    push(x + 1, y);
    push(x, y - 1);
    push(x, y + 1);
  }
  return exterior;
}

export function repairMouthHolePixels(buffer: PixelBuffer, region: MouthRegion): boolean {
  const fill = sampleSurroundingFill(buffer, region);
  if (!fill) return false;
  const box = clampRegion(buffer.width, buffer.height, region);
  if (box.w <= 0 || box.h <= 0) return false;
  const exterior = markExteriorTransparency(buffer);
  let changed = false;
  for (let y = box.y; y < box.y + box.h; y += 1) {
    for (let x = box.x; x < box.x + box.w; x += 1) {
      const id = y * buffer.width + x;
      const index = id * 4;
      if (!isTransparent(buffer.data, index)) continue;
      if (exterior[id]) continue;
      buffer.data[index] = fill.r;
      buffer.data[index + 1] = fill.g;
      buffer.data[index + 2] = fill.b;
      buffer.data[index + 3] = 255;
      changed = true;
    }
  }
  return changed;
}

export function coverMouthDrawingPixels(buffer: PixelBuffer, region: MouthRegion): void {
  const box = clampRegion(buffer.width, buffer.height, region);
  if (box.w <= 0 || box.h <= 0) return;
  const fill = sampleSurroundingFill(buffer, region);
  const exterior = markExteriorTransparency(buffer);
  for (let y = box.y; y < box.y + box.h; y += 1) {
    for (let x = box.x; x < box.x + box.w; x += 1) {
      const id = y * buffer.width + x;
      const index = id * 4;
      if (!fill || exterior[id]) {
        buffer.data[index] = 0;
        buffer.data[index + 1] = 0;
        buffer.data[index + 2] = 0;
        buffer.data[index + 3] = 0;
        continue;
      }
      buffer.data[index] = fill.r;
      buffer.data[index + 1] = fill.g;
      buffer.data[index + 2] = fill.b;
      buffer.data[index + 3] = 255;
    }
  }
}

function opaqueBounds(buffer: PixelBuffer): { x: number; y: number; w: number; h: number } | null {
  let minX = buffer.width;
  let minY = buffer.height;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < buffer.height; y += 1) {
    for (let x = 0; x < buffer.width; x += 1) {
      if (isTransparent(buffer.data, pixelIndex(buffer.width, x, y))) continue;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < minX || maxY < minY) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

export function knockoutMouthBackgroundPixels(buffer: PixelBuffer): boolean {
  const { width, height, data } = buffer;
  if (width < 2 || height < 2) return false;
  const bounds = opaqueBounds(buffer);
  if (!bounds || bounds.w < 2 || bounds.h < 2) return false;
  let edgeTransparent = 0;
  let edgeOpaque = 0;
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
  const considerEdge = (x: number, y: number) => {
    const index = pixelIndex(width, x, y);
    if (isTransparent(data, index)) {
      edgeTransparent += 1;
      return;
    }
    edgeOpaque += 1;
    const key = `${data[index]! >> 4},${data[index + 1]! >> 4},${data[index + 2]! >> 4}`;
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bucket.count += 1;
    bucket.r += data[index]!;
    bucket.g += data[index + 1]!;
    bucket.b += data[index + 2]!;
    buckets.set(key, bucket);
  };
  for (let x = bounds.x; x < bounds.x + bounds.w; x += 1) {
    considerEdge(x, bounds.y);
    considerEdge(x, bounds.y + bounds.h - 1);
  }
  for (let y = bounds.y + 1; y < bounds.y + bounds.h - 1; y += 1) {
    considerEdge(bounds.x, y);
    considerEdge(bounds.x + bounds.w - 1, y);
  }
  if (edgeTransparent >= edgeOpaque) return false;
  let best: { count: number; r: number; g: number; b: number } | null = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.count > best.count) best = bucket;
  }
  if (!best) return false;
  const background: FaceFill = {
    r: Math.round(best.r / best.count),
    g: Math.round(best.g / best.count),
    b: Math.round(best.b / best.count),
  };

  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const push = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const id = y * width + x;
    if (seen[id]) return;
    const index = id * 4;
    if (isTransparent(data, index)) {
      seen[id] = 1;
      stack.push(id);
      return;
    }
    const lum = 0.2126 * data[index]! + 0.7152 * data[index + 1]! + 0.0722 * data[index + 2]!;
    if (lum < 70) return;
    if (colorDistance(data, index, background) > COLOR_MATCH) return;
    seen[id] = 1;
    stack.push(id);
  };
  for (let x = 0; x < width; x += 1) {
    push(x, 0);
    push(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    push(0, y);
    push(width - 1, y);
  }
  for (let x = bounds.x; x < bounds.x + bounds.w; x += 1) {
    push(x, bounds.y);
    push(x, bounds.y + bounds.h - 1);
  }
  for (let y = bounds.y; y < bounds.y + bounds.h; y += 1) {
    push(bounds.x, y);
    push(bounds.x + bounds.w - 1, y);
  }
  let changed = false;
  while (stack.length) {
    const id = stack.pop()!;
    const index = id * 4;
    if (!isTransparent(data, index)) {
      data[index + 3] = 0;
      changed = true;
    }
    const x = id % width;
    const y = (id - x) / width;
    push(x - 1, y);
    push(x + 1, y);
    push(x, y - 1);
    push(x, y + 1);
  }
  return changed;
}

function readBuffer(ctx: CanvasRenderingContext2D): PixelBuffer {
  const image = ctx.getImageData(0, 0, ctx.canvas.width, ctx.canvas.height);
  return { width: image.width, height: image.height, data: image.data };
}

function writeBuffer(ctx: CanvasRenderingContext2D, buffer: PixelBuffer): void {
  const image = ctx.createImageData(buffer.width, buffer.height);
  image.data.set(buffer.data);
  ctx.putImageData(image, 0, 0);
}

export function repairMouthHole(ctx: CanvasRenderingContext2D, region: MouthRegion): void {
  const buffer = readBuffer(ctx);
  if (repairMouthHolePixels(buffer, region)) writeBuffer(ctx, buffer);
}

export function coverMouthDrawing(ctx: CanvasRenderingContext2D, region: MouthRegion): void {
  const buffer = readBuffer(ctx);
  coverMouthDrawingPixels(buffer, region);
  writeBuffer(ctx, buffer);
}

export function knockoutMouthBackground(ctx: CanvasRenderingContext2D): void {
  const buffer = readBuffer(ctx);
  if (knockoutMouthBackgroundPixels(buffer)) writeBuffer(ctx, buffer);
}

const bodyCache = new Map<string, HTMLCanvasElement>();
const mouthCache = new Map<string, HTMLCanvasElement>();

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function preparedMouthBody(
  image: CanvasImageSource,
  src: string,
  region: MouthRegion,
  width: number,
  height: number,
): HTMLCanvasElement {
  const key = `${src}|${region.x},${region.y},${region.w},${region.h}|${width}x${height}`;
  const cached = bodyCache.get(key);
  if (cached) return cached;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  repairMouthHole(ctx, region);
  bodyCache.set(key, canvas);
  return canvas;
}

export function preparedMouthShape(image: CanvasImageSource, src: string): HTMLCanvasElement {
  const cached = mouthCache.get(src);
  if (cached) return cached;
  const width = "naturalWidth" in image ? Number(image.naturalWidth) || 1 : 1;
  const height = "naturalHeight" in image ? Number(image.naturalHeight) || 1 : 1;
  const canvas = makeCanvas(width, height);
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return canvas;
  ctx.drawImage(image, 0, 0);
  knockoutMouthBackground(ctx);
  mouthCache.set(src, canvas);
  return canvas;
}
