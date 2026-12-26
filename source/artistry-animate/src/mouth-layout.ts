import type { MouthRegion, MouthShape } from "./types";

export interface MouthTransform {
  offsetX: number;
  offsetY: number;
  scale: number;
}

export function mouthTransformOf(shape: MouthShape | undefined): MouthTransform {
  const scale = shape?.scale;
  return {
    offsetX: Number.isFinite(shape?.offsetX) ? Number(shape?.offsetX) : 0,
    offsetY: Number.isFinite(shape?.offsetY) ? Number(shape?.offsetY) : 0,
    scale: Number.isFinite(scale) && Number(scale) > 0 ? Number(scale) : 1,
  };
}

export function drawMouthInRegion(
  ctx: CanvasRenderingContext2D,
  image: CanvasImageSource,
  region: MouthRegion,
  shape?: MouthShape,
): void {
  const { offsetX, offsetY, scale } = mouthTransformOf(shape);
  const dw = region.w * scale;
  const dh = region.h * scale;
  const dx = region.x + (region.w - dw) / 2 + offsetX;
  const dy = region.y + (region.h - dh) / 2 + offsetY;
  ctx.save();
  ctx.beginPath();
  ctx.rect(region.x, region.y, region.w, region.h);
  ctx.clip();
  ctx.drawImage(image, dx, dy, dw, dh);
  ctx.restore();
}
