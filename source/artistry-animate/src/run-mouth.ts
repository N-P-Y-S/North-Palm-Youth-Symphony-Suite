import type { MouthRegion } from "./types";

export interface Point {
  x: number;
  y: number;
}

const poseCache = new Map<string, HTMLCanvasElement>();

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function drawFittedPose(
  ctx: CanvasRenderingContext2D,
  img: CanvasImageSource,
  srcW: number,
  srcH: number,
  baseW: number,
  baseH: number,
): void {
  if (srcW === baseW && srcH === baseH) {
    ctx.drawImage(img, 0, 0);
    return;
  }
  const scale = Math.min(srcW / Math.max(1, baseW), srcH / Math.max(1, baseH));
  const fitW = baseW * scale;
  const fitH = baseH * scale;
  const ox = (srcW - fitW) / 2;
  const oy = (srcH - fitH) / 2;
  ctx.drawImage(img, ox, oy, fitW, fitH, 0, 0, baseW, baseH);
}

export function headAnchor(canvas: HTMLCanvasElement): Point | null {
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  const { width, height } = canvas;
  const pixels = ctx.getImageData(0, 0, width, height).data;
  let top = -1;
  for (let y = 0; y < height && top < 0; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (pixels[(y * width + x) * 4 + 3]! > 24) {
        top = y;
        break;
      }
    }
  }
  if (top < 0) return null;
  const band = Math.max(24, Math.round(height * 0.34));
  const bottom = Math.min(height, top + band);
  let sumX = 0;
  let sumY = 0;
  let count = 0;
  for (let y = top; y < bottom; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (pixels[(y * width + x) * 4 + 3]! > 24) {
        sumX += x;
        sumY += y;
        count += 1;
      }
    }
  }
  if (!count) return null;
  return { x: sumX / count, y: sumY / count };
}

export function shiftMouthRegion(region: MouthRegion, from: Point | null, to: Point | null): MouthRegion {
  if (!from || !to) return { ...region };
  return {
    x: region.x + (to.x - from.x),
    y: region.y + (to.y - from.y),
    w: region.w,
    h: region.h,
  };
}

function colorDistance(data: Uint8ClampedArray, index: number, fill: [number, number, number]): number {
  const dr = data[index]! - fill[0];
  const dg = data[index + 1]! - fill[1];
  const db = data[index + 2]! - fill[2];
  return Math.hypot(dr, dg, db);
}

export function coverMouthRegion(ctx: CanvasRenderingContext2D, region: MouthRegion): void {
  const x = Math.max(0, Math.floor(region.x));
  const y = Math.max(0, Math.floor(region.y));
  const w = Math.max(1, Math.min(ctx.canvas.width - x, Math.ceil(region.w)));
  const h = Math.max(1, Math.min(ctx.canvas.height - y, Math.ceil(region.h)));
  if (w <= 0 || h <= 0) return;
  const image = ctx.getImageData(x, y, w, h);
  const data = image.data;
  const buckets = new Map<string, { count: number; r: number; g: number; b: number }>();
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 24) continue;
    const key = `${data[i]! >> 4},${data[i + 1]! >> 4},${data[i + 2]! >> 4}`;
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bucket.count += 1;
    bucket.r += data[i]!;
    bucket.g += data[i + 1]!;
    bucket.b += data[i + 2]!;
    buckets.set(key, bucket);
  }
  let best: { count: number; r: number; g: number; b: number } | null = null;
  for (const bucket of buckets.values()) {
    if (!best || bucket.count > best.count) best = bucket;
  }
  if (!best) return;
  const fill: [number, number, number] = [
    Math.round(best.r / best.count),
    Math.round(best.g / best.count),
    Math.round(best.b / best.count),
  ];
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! < 24) continue;
    if (colorDistance(data, i, fill) < 42) continue;
    data[i] = fill[0];
    data[i + 1] = fill[1];
    data[i + 2] = fill[2];
  }
  ctx.putImageData(image, x, y);
}

export function mouthlessRunPose(
  pose: HTMLImageElement,
  body: HTMLImageElement,
  region: MouthRegion,
): { canvas: HTMLCanvasElement; region: MouthRegion } {
  const baseW = body.naturalWidth || pose.naturalWidth;
  const baseH = body.naturalHeight || pose.naturalHeight;
  const key = `${pose.src}|${body.src}|${region.x},${region.y},${region.w},${region.h}|${baseW}x${baseH}`;
  const cached = poseCache.get(key);
  if (cached) {
    const bodyCanvas = makeCanvas(baseW, baseH);
    const bodyCtx = bodyCanvas.getContext("2d");
    const poseCanvas = makeCanvas(baseW, baseH);
    const poseCtx = poseCanvas.getContext("2d");
    if (bodyCtx && poseCtx) {
      bodyCtx.drawImage(body, 0, 0, baseW, baseH);
      drawFittedPose(poseCtx, pose, pose.naturalWidth, pose.naturalHeight, baseW, baseH);
      return { canvas: cached, region: shiftMouthRegion(region, headAnchor(bodyCanvas), headAnchor(poseCanvas)) };
    }
    return { canvas: cached, region: { ...region } };
  }

  const bodyCanvas = makeCanvas(baseW, baseH);
  const poseCanvas = makeCanvas(baseW, baseH);
  const bodyCtx = bodyCanvas.getContext("2d");
  const poseCtx = poseCanvas.getContext("2d");
  if (!bodyCtx || !poseCtx) return { canvas: poseCanvas, region: { ...region } };
  bodyCtx.drawImage(body, 0, 0, baseW, baseH);
  drawFittedPose(poseCtx, pose, pose.naturalWidth || baseW, pose.naturalHeight || baseH, baseW, baseH);
  const shifted = shiftMouthRegion(region, headAnchor(bodyCanvas), headAnchor(poseCanvas));
  coverMouthRegion(poseCtx, shifted);
  poseCache.set(key, poseCanvas);
  return { canvas: poseCanvas, region: shifted };
}
