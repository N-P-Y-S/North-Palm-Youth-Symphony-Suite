export function timelineSecondsFromCanvasX(canvasX: number, labelWidth: number, pxPerSec: number): number {
  return (canvasX - labelWidth) / Math.max(1, pxPerSec);
}

export function timelineDragDeltaSeconds(startCanvasX: number, currentCanvasX: number, pxPerSec: number): number {
  return (currentCanvasX - startCanvasX) / Math.max(1, pxPerSec);
}

export function snapThresholdSeconds(snapPx: number, pxPerSec: number): number {
  return snapPx / Math.max(1, pxPerSec);
}

export function timelineZoomRange(visibleTrackPx: number): { min: number; max: number } {
  const width = Math.max(200, visibleTrackPx);
  return {
    min: width / 50,
    max: width / 5,
  };
}

export function volumeDotDrawX(clipX: number, clipWidth: number, keyT: number, clipDuration: number, pxPerSec: number): number {
  const raw = clipX + keyT * pxPerSec;
  const inset = 10;
  if (keyT <= 1 / 48) return Math.min(clipX + Math.max(inset, clipWidth - inset), raw + inset);
  if (keyT >= clipDuration - 1 / 48) return Math.max(clipX + inset, raw - inset);
  return raw;
}

export function tracksCompatible(fromKind: string, toKind: string): boolean {
  if (fromKind === "character") return toKind === "character";
  if (fromKind === "voice" || fromKind === "sfx") return toKind === "voice" || toKind === "sfx";
  if (fromKind === "prop") return toKind === "prop";
  if (fromKind === "text") return toKind === "text";
  return false;
}
