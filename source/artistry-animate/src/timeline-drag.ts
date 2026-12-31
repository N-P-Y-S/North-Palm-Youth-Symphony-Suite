export function timelineSecondsFromCanvasX(canvasX: number, labelWidth: number, pxPerSec: number): number {
  return (canvasX - labelWidth) / Math.max(1, pxPerSec);
}

export function timelineDragDeltaSeconds(startCanvasX: number, currentCanvasX: number, pxPerSec: number): number {
  return (currentCanvasX - startCanvasX) / Math.max(1, pxPerSec);
}

export function snapThresholdSeconds(snapPx: number, pxPerSec: number): number {
  return snapPx / Math.max(1, pxPerSec);
}

export function tracksCompatible(fromKind: string, toKind: string): boolean {
  if (fromKind === "character") return toKind === "character";
  if (fromKind === "voice" || fromKind === "sfx") return toKind === "voice" || toKind === "sfx";
  if (fromKind === "prop") return toKind === "prop";
  if (fromKind === "text") return toKind === "text";
  return false;
}
