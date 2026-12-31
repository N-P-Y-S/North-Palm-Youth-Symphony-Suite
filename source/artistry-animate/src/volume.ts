import type { Clip } from "./types";

export interface VolumeKeyframe {
  t: number;
  volume: number;
}

export const VOLUME_MIN = 0;
export const VOLUME_MAX = 1.5;

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(VOLUME_MAX, Math.max(VOLUME_MIN, value));
}

export function volumeKeysOf(clip: Clip): VolumeKeyframe[] {
  return (clip.volumeKeys ?? [])
    .filter((key) => Number.isFinite(key.t) && Number.isFinite(key.volume))
    .map((key) => ({ t: key.t, volume: clampVolume(key.volume) }))
    .sort((a, b) => a.t - b.t);
}

export function volumeAt(clip: Clip, localTime: number): number {
  const keys = volumeKeysOf(clip);
  if (keys.length === 0) return 1;
  if (keys.length === 1) return keys[0]!.volume;
  if (localTime <= keys[0]!.t) return keys[0]!.volume;
  const last = keys[keys.length - 1]!;
  if (localTime >= last.t) return last.volume;
  for (let i = 1; i < keys.length; i += 1) {
    const right = keys[i]!;
    const left = keys[i - 1]!;
    if (localTime <= right.t) {
      const span = Math.max(1 / 240, right.t - left.t);
      const mix = (localTime - left.t) / span;
      return left.volume + (right.volume - left.volume) * mix;
    }
  }
  return last.volume;
}

export function upsertVolumeKeyframe(clip: Clip, localTime: number, volume: number): void {
  const t = Math.min(clip.duration, Math.max(0, localTime));
  const next = clampVolume(volume);
  const keys = volumeKeysOf(clip);
  const existing = keys.find((key) => Math.abs(key.t - t) < 1 / 48);
  if (existing) existing.volume = next;
  else keys.push({ t, volume: next });
  keys.sort((a, b) => a.t - b.t);
  clip.volumeKeys = keys;
}

export function resetVolume(clip: Clip): void {
  clip.volumeKeys = [];
}
