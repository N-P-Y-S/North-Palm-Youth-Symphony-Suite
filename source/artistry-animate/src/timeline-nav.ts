import type { Clip, Track } from "./types";

const TIME_EPS = 1 / 48;

export function trackNavStops(track: Track): number[] {
  const stops: number[] = [];
  for (const clip of track.clips) {
    stops.push(clip.start, clip.start + clip.duration);
    const keys = track.kind === "camera"
      ? clip.cameraKeyframes ?? []
      : track.kind === "voice" || track.kind === "sfx"
        ? clip.volumeKeys ?? []
        : clip.keyframes;
    if (track.kind === "camera" || track.kind === "character" || track.kind === "prop" || track.kind === "text" || track.kind === "voice" || track.kind === "sfx") {
      for (const key of keys) stops.push(clip.start + key.t);
    }
  }
  stops.sort((a, b) => a - b);
  const unique: number[] = [];
  for (const stop of stops) {
    if (!unique.length || Math.abs(stop - unique[unique.length - 1]!) > TIME_EPS) unique.push(stop);
  }
  return unique;
}

export function clipAtTrackTime(track: Track, time: number): Clip | null {
  const inside = track.clips.find((clip) => time >= clip.start - TIME_EPS && time < clip.start + clip.duration - TIME_EPS);
  if (inside) return inside;
  return (
    track.clips.find((clip) => Math.abs(time - (clip.start + clip.duration)) <= TIME_EPS) ??
    track.clips.find((clip) => Math.abs(time - clip.start) <= TIME_EPS) ??
    null
  );
}

export function nextTrackStop(stops: number[], time: number, direction: -1 | 1): number | null {
  if (!stops.length) return null;
  if (direction > 0) return stops.find((stop) => stop > time + TIME_EPS) ?? stops[stops.length - 1]!;
  return [...stops].reverse().find((stop) => stop < time - TIME_EPS) ?? stops[0]!;
}
