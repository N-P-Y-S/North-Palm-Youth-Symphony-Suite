import { voiceTracksForLipSync } from "./talks-with";
import type { MouthRig, MouthShape, MouthSoundTag, Project, Track } from "./types";

export type AudioBufferLookup = (src: string) => AudioBuffer | null;

export type Viseme = "closed" | "oh" | "ah" | "ee";

export interface BandEnergies {
  rms: number;
  lowMid: number;
  mid: number;
  high: number;
}

const WINDOW_SEC = 0.04;
const HYSTERESIS_SEC = 0.07;
const LOW_MID_FREQS = [280, 360, 450, 540, 640];
const MID_FREQS = [780, 950, 1100, 1300, 1500];
const HIGH_FREQS = [2300, 2800, 3500, 4300, 5200];

interface HysteresisState {
  viseme: Viseme;
  pending: Viseme;
  pendingSince: number;
  lastTime: number;
}

const hysteresis = new Map<string, HysteresisState>();

export function mouthSoundOf(shape: MouthShape | undefined): MouthSoundTag {
  const sound = shape?.sound;
  if (sound === "closed" || sound === "oh" || sound === "ah" || sound === "ee" || sound === "auto") return sound;
  return "auto";
}

export function hasTaggedMouths(shapes: MouthShape[]): boolean {
  return shapes.some((shape) => mouthSoundOf(shape) !== "auto");
}

function mixSample(buffer: AudioBuffer, index: number): number {
  let sum = 0;
  const channels = Math.max(1, buffer.numberOfChannels);
  for (let c = 0; c < channels; c += 1) {
    sum += buffer.getChannelData(c)[index] ?? 0;
  }
  return sum / channels;
}

function goertzelPower(samples: Float32Array, sampleRate: number, freq: number): number {
  const n = samples.length;
  if (n < 8) return 0;
  const k = Math.max(1, Math.round((n * freq) / sampleRate));
  const omega = (2 * Math.PI * k) / n;
  const coeff = 2 * Math.cos(omega);
  let s0 = 0;
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < n; i += 1) {
    s0 = samples[i]! + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  const power = s1 * s1 + s2 * s2 - coeff * s1 * s2;
  return power / n;
}

function bandEnergy(samples: Float32Array, sampleRate: number, freqs: number[]): number {
  let sum = 0;
  for (const freq of freqs) sum += goertzelPower(samples, sampleRate, freq);
  return Math.sqrt(sum / freqs.length);
}

export function analyzeBands(buffer: AudioBuffer, time: number, windowSec = WINDOW_SEC): BandEnergies {
  if (time < 0 || time > buffer.duration) return { rms: 0, lowMid: 0, mid: 0, high: 0 };
  const sampleRate = buffer.sampleRate;
  const start = Math.max(0, Math.floor(time * sampleRate));
  const len = Math.max(16, Math.floor(windowSec * sampleRate));
  const samples = new Float32Array(len);
  let sumSq = 0;
  let n = 0;
  for (let i = 0; i < len; i += 1) {
    const index = start + i;
    if (index >= buffer.length) break;
    const sample = mixSample(buffer, index);
    samples[i] = sample;
    sumSq += sample * sample;
    n += 1;
  }
  const rms = n ? Math.sqrt(sumSq / n) : 0;
  return {
    rms,
    lowMid: bandEnergy(samples, sampleRate, LOW_MID_FREQS),
    mid: bandEnergy(samples, sampleRate, MID_FREQS),
    high: bandEnergy(samples, sampleRate, HIGH_FREQS),
  };
}

export function classifyViseme(bands: BandEnergies, sensitivity: number): Viseme {
  if (bands.rms < sensitivity) return "closed";
  const { lowMid, mid, high } = bands;
  const peak = Math.max(lowMid, mid, high, 1e-9);
  if (lowMid >= peak * 0.92 && lowMid > high * 1.18 && lowMid >= mid * 0.92) return "oh";
  if (high >= peak * 0.92 && high > lowMid * 1.15 && high >= mid * 0.88) return "ee";
  if (mid >= peak * 0.86 || (mid >= lowMid && mid >= high * 0.8)) return "ah";
  if (lowMid >= high) return "oh";
  return "ee";
}

export function analyzeVisemeAt(buffer: AudioBuffer, time: number, sensitivity: number): Viseme {
  return classifyViseme(analyzeBands(buffer, time), sensitivity);
}

function talkingClipAt(
  project: Project,
  time: number,
  getBuffer: AudioBufferLookup,
  characterTrack?: Track | null,
): { buffer: AudioBuffer; local: number; key: string } | null {
  let best: { buffer: AudioBuffer; local: number; key: string; rms: number } | null = null;
  for (const track of voiceTracksForLipSync(project, characterTrack)) {
    for (const clip of track.clips) {
      if (time < clip.start || time >= clip.start + clip.duration || !clip.audioSrc) continue;
      const buffer = getBuffer(clip.audioSrc);
      if (!buffer) continue;
      const local = (clip.audioOffset ?? 0) + (time - clip.start);
      const rms = analyzeBands(buffer, local).rms;
      if (!best || rms > best.rms) best = { buffer, local, key: clip.id, rms };
    }
  }
  return best;
}

function smoothViseme(key: string, viseme: Viseme, time: number): Viseme {
  const prev = hysteresis.get(key);
  if (!prev || Math.abs(time - prev.lastTime) > 0.12) {
    hysteresis.set(key, { viseme, pending: viseme, pendingSince: time, lastTime: time });
    return viseme;
  }
  prev.lastTime = time;
  if (viseme === prev.viseme) {
    prev.pending = viseme;
    prev.pendingSince = time;
    return prev.viseme;
  }
  if (viseme !== prev.pending) {
    prev.pending = viseme;
    prev.pendingSince = time;
    return prev.viseme;
  }
  if (time - prev.pendingSince >= HYSTERESIS_SEC) {
    prev.viseme = viseme;
    return viseme;
  }
  return prev.viseme;
}

function matchingIndices(shapes: MouthShape[], tag: MouthSoundTag): number[] {
  return shapes
    .map((shape, index) => ({ shape, index }))
    .filter((item) => mouthSoundOf(item.shape) === tag)
    .map((item) => item.index);
}

function cycleTagged(shapes: MouthShape[], tag: MouthSoundTag, time: number): number {
  const matches = matchingIndices(shapes, tag);
  if (matches.length === 0) return -1;
  if (matches.length === 1) return matches[0]!;
  const cycle = Math.floor(time / 0.14) % matches.length;
  return matches[cycle]!;
}

function cycleTalking(shapes: MouthShape[], time: number): number {
  const talking = shapes
    .map((shape, index) => ({ shape, index }))
    .filter((item) => mouthSoundOf(item.shape) !== "closed");
  const pool = talking.length ? talking : shapes.map((shape, index) => ({ shape, index }));
  if (pool.length === 0) return 0;
  if (pool.length === 1) return pool[0]!.index;
  const cycle = Math.floor(time / 0.11) % pool.length;
  return pool[cycle]!.index;
}

export function mouthIndexFor(
  rig: MouthRig,
  project: Project,
  time: number,
  getBuffer: AudioBufferLookup,
  characterTrack?: Track | null,
): number {
  if (rig.shapes.length <= 1) return 0;
  const clip = talkingClipAt(project, time, getBuffer, characterTrack);
  const tagged = hasTaggedMouths(rig.shapes);
  if (!clip) {
    if (!tagged) return 0;
    const closed = cycleTagged(rig.shapes, "closed", time);
    return closed >= 0 ? closed : 0;
  }
  const raw = analyzeVisemeAt(clip.buffer, clip.local, project.talkSensitivity);
  const viseme = smoothViseme(`${project.id}:${characterTrack?.id ?? "all"}:${clip.key}`, raw, time);

  if (!tagged) {
    if (viseme === "closed") return 0;
    const cycle = Math.floor(time / 0.11) % (rig.shapes.length - 1);
    return cycle + 1;
  }

  if (viseme === "closed") {
    const closed = cycleTagged(rig.shapes, "closed", time);
    return closed >= 0 ? closed : 0;
  }
  const match = cycleTagged(rig.shapes, viseme, time);
  if (match >= 0) return match;
  return cycleTalking(rig.shapes, time);
}

export function resetLipSyncState(): void {
  hysteresis.clear();
}
