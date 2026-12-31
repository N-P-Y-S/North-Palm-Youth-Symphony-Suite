import type { MouthRegion, MouthShape } from "./types";

export interface MouthTransform {
  offsetX: number;
  offsetY: number;
  scale: number;
  rotation: number;
}

export function mouthTransformOf(shape: MouthShape | undefined): MouthTransform {
  const scale = shape?.scale;
  const rotation = shape?.rotation;
  return {
    offsetX: Number.isFinite(shape?.offsetX) ? Number(shape?.offsetX) : 0,
    offsetY: Number.isFinite(shape?.offsetY) ? Number(shape?.offsetY) : 0,
    scale: Number.isFinite(scale) && Number(scale) > 0 ? Number(scale) : 1,
    rotation: Number.isFinite(rotation) ? Number(rotation) : 0,
  };
}

export function mouthBox(region: MouthRegion, shape?: MouthShape): { cx: number; cy: number; w: number; h: number; rotation: number } {
  const { offsetX, offsetY, scale, rotation } = mouthTransformOf(shape);
  return {
    cx: region.x + region.w / 2 + offsetX,
    cy: region.y + region.h / 2 + offsetY,
    w: region.w * scale,
    h: region.h * scale,
    rotation,
  };
}

export function drawMouthInRegion(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  region: MouthRegion,
  shape?: MouthShape,
): void {
  const box = mouthBox(region, shape);
  ctx.save();
  if (Math.abs(box.rotation) < 0.01) {
    ctx.beginPath();
    ctx.rect(region.x, region.y, region.w, region.h);
    ctx.clip();
  }
  ctx.translate(box.cx, box.cy);
  ctx.rotate((box.rotation * Math.PI) / 180);
  ctx.drawImage(image, -box.w / 2, -box.h / 2, box.w, box.h);
  ctx.restore();
}
