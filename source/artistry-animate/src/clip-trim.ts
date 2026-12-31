import { transformAt } from "./keyframes";
import type { CameraKeyframe, Clip, Track, TransformKeyframe } from "./types";

const MIN_DURATION = 1 / 24;
const EDGE_EPS = 1 / 240;

export interface TrimBounds {
  minStart: number;
  maxEnd: number;
}

export function trimBounds(track: Track, clipId: string, origStart: number, origDuration: number): TrimBounds {
  const origEnd = origStart + origDuration;
  let minStart = 0;
  let maxEnd = Number.POSITIVE_INFINITY;
  for (const other of track.clips) {
    if (other.id === clipId) continue;
    const otherEnd = other.start + other.duration;
    const overlaps = other.start < origEnd - EDGE_EPS && otherEnd > origStart + EDGE_EPS;
    if (overlaps) {
      if (other.start >= origStart - EDGE_EPS) maxEnd = Math.min(maxEnd, other.start);
      if (otherEnd <= origEnd + EDGE_EPS) minStart = Math.max(minStart, otherEnd);
      continue;
    }
    if (otherEnd <= origStart + EDGE_EPS) minStart = Math.max(minStart, otherEnd);
    if (other.start >= origEnd - EDGE_EPS) maxEnd = Math.min(maxEnd, other.start);
  }
  return { minStart, maxEnd: Math.max(minStart + MIN_DURATION, maxEnd) };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function retimeKeys<T extends { t: number }>(keys: T[], delta: number, duration: number): T[] {
  return keys
    .map((key) => ({ ...key, t: key.t - delta }))
    .filter((key) => key.t >= -EDGE_EPS && key.t <= duration + EDGE_EPS)
    .map((key) => ({ ...key, t: clamp(key.t, 0, duration) }));
}

function ensureStartKey(keys: TransformKeyframe[], fallback: TransformKeyframe): TransformKeyframe[] {
  if (keys.some((key) => key.t < 0.02)) return keys;
  return [{ ...fallback, t: 0, transform: { ...fallback.transform } }, ...keys];
}

function ensureStartCamera(keys: CameraKeyframe[], fallback: CameraKeyframe): CameraKeyframe[] {
  if (keys.some((key) => key.t < 0.02)) return keys;
  return [{ ...fallback, t: 0, camera: { ...fallback.camera } }, ...keys];
}

export function trimClipStart(
  clip: Clip,
  track: Track,
  nextStart: number,
  origStart: number,
  origDuration: number,
  origOffset: number,
): void {
  const bounds = trimBounds(track, clip.id, origStart, origDuration);
  const origEnd = origStart + origDuration;
  const start = clamp(nextStart, bounds.minStart, origEnd - MIN_DURATION);
  const delta = start - origStart;
  const startPose = transformAt(
    { ...clip, start: origStart, duration: origDuration },
    start,
  );
  const startKey = {
    t: 0,
    transform: startPose,
    interp: "smooth" as const,
  };
  const startCam = clip.cameraKeyframes?.[0];
  clip.start = start;
  clip.duration = origEnd - start;
  clip.keyframes = ensureStartKey(retimeKeys(clip.keyframes, delta, clip.duration), startKey);
  if (clip.cameraKeyframes) {
    clip.cameraKeyframes = ensureStartCamera(
      retimeKeys(clip.cameraKeyframes, delta, clip.duration),
      startCam ?? { t: 0, camera: { zoom: 1, panX: 0, panY: 0, rotation: 0 }, interp: "smooth" },
    );
  }
  if (clip.audioSrc) clip.audioOffset = Math.max(0, origOffset + delta);
  if (clip.volumeKeys) clip.volumeKeys = retimeKeys(clip.volumeKeys, delta, clip.duration);
}

export function trimClipEnd(
  clip: Clip,
  track: Track,
  nextEnd: number,
  origStart: number,
  origDuration: number,
  maxDuration: number,
): void {
  const bounds = trimBounds(track, clip.id, origStart, origDuration);
  const endLimit = Math.min(bounds.maxEnd, origStart + maxDuration);
  const end = clamp(nextEnd, origStart + MIN_DURATION, endLimit);
  clip.start = origStart;
  clip.duration = end - origStart;
  clip.keyframes = clip.keyframes.filter((key) => key.t <= clip.duration + EDGE_EPS);
  if (clip.keyframes.length === 0) {
    clip.keyframes = [{ t: 0, transform: { ...clip.transform }, interp: "smooth" }];
  }
  if (clip.cameraKeyframes) {
    clip.cameraKeyframes = clip.cameraKeyframes.filter((key) => key.t <= clip.duration + EDGE_EPS);
  }
  if (clip.volumeKeys) {
    clip.volumeKeys = clip.volumeKeys.filter((key) => key.t <= clip.duration + EDGE_EPS);
  }
}
