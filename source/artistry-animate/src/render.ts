import { amplitudeAt } from "./audio";
import { cameraAtClip, defaultCamera } from "./keyframes";
import { mouthIndexFor as pickMouthIndex } from "./lipsync";
import { preparedMouthBody, preparedMouthShape } from "./mouth-cover";
import { drawMouthInRegion } from "./mouth-layout";
import { clipPoseTransform, runIsActive, runPoseIndex } from "./run";
import { volumeAt } from "./volume";
import { mouthlessRunPose } from "./run-mouth";
import type { Asset, CameraState, Clip, MouthRig, Project, Track, Transform, TransitionKind } from "./types";
import { TRANSITION_SEC } from "./types";

const imageCache = new Map<string, HTMLImageElement>();
let stickerLiveAnimation = false;
const audioBuffers = new Map<string, AudioBuffer>();

function startImage(src: string): HTMLImageElement {
  const img = new Image();
  if (/^https?:\/\//i.test(src)) img.crossOrigin = "anonymous";
  img.src = src;
  return img;
}

export function getCachedImage(src: string): HTMLImageElement | null {
  const cached = imageCache.get(src);
  if (cached?.complete && cached.naturalWidth > 0) return cached;
  if (!cached) {
    const img = startImage(src);
    imageCache.set(src, img);
  }
  return null;
}

export function setAudioBuffer(src: string, buffer: AudioBuffer): void {
  audioBuffers.set(src, buffer);
}

export function getAudioBuffer(src: string): AudioBuffer | null {
  return audioBuffers.get(src) ?? null;
}

export function preloadProject(project: Project, onReady?: () => void): void {
  const sources: string[] = [];
  for (const asset of project.assets) {
    sources.push(asset.src);
    asset.frames?.forEach((frame) => sources.push(frame));
    if (asset.mouthRig) {
      sources.push(asset.mouthRig.bodySrc);
      asset.mouthRig.bodyFrames?.forEach((frame) => sources.push(frame));
      asset.mouthRig.shapes.forEach((shape) => sources.push(shape.src));
    }
  }
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      clip.run?.poses.forEach((pose) => sources.push(pose.src));
    }
  }
  let pending = 0;
  const done = () => {
    pending -= 1;
    if (pending <= 0) onReady?.();
  };
  for (const src of sources) {
    const cached = imageCache.get(src);
    if (cached?.complete && cached.naturalWidth > 0) continue;
    pending += 1;
    const img = cached ?? startImage(src);
    if (!cached) imageCache.set(src, img);
    if (img.complete && img.naturalWidth > 0) {
      done();
      continue;
    }
    img.addEventListener("load", done, { once: true });
    img.addEventListener("error", done, { once: true });
  }
  if (pending === 0) onReady?.();
}

export function projectDuration(project: Project): number {
  let end = 0;
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      let clipEnd = clip.start + clip.duration;
      for (const key of clip.keyframes ?? []) clipEnd = Math.max(clipEnd, clip.start + key.t);
      for (const key of clip.cameraKeyframes ?? []) clipEnd = Math.max(clipEnd, clip.start + key.t);
      end = Math.max(end, clipEnd);
    }
  }
  if (project.voiceover) end = Math.max(end, project.voiceover.duration);
  if (end <= 0) return 0;
  return Math.ceil(end * 24) / 24;
}

export function clipTransformAt(clip: Clip, time: number): Transform {
  return clipPoseTransform(clip, time);
}

export function cameraAt(project: Project, time: number): CameraState {
  const track = project.tracks.find((item) => item.kind === "camera");
  const clip = track?.clips.find((item) => time >= item.start && time < item.start + item.duration);
  if (!clip) return defaultCamera();
  return cameraAtClip(clip, time);
}

export function applyCameraTransform(
  ctx: CanvasRenderingContext2D,
  project: Project,
  camera: CameraState,
): void {
  ctx.translate(project.width / 2 + camera.panX, project.height / 2 + camera.panY);
  ctx.rotate(((camera.rotation ?? 0) * Math.PI) / 180);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-project.width / 2, -project.height / 2);
}

export function canvasToWorld(
  project: Project,
  camera: CameraState,
  x: number,
  y: number,
): { x: number; y: number } {
  const dx = x - (project.width / 2 + camera.panX);
  const dy = y - (project.height / 2 + camera.panY);
  const rad = (-(camera.rotation ?? 0) * Math.PI) / 180;
  const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
  return {
    x: rx / camera.zoom + project.width / 2,
    y: ry / camera.zoom + project.height / 2,
  };
}

function assetFrame(asset: Asset, time: number): string {
  if (asset.frames && asset.frames.length > 0) {
    const fps = asset.frameFps && asset.frameFps > 0 ? asset.frameFps : 8;
    const clock = asset.animated && stickerLiveAnimation ? performance.now() / 1000 : time;
    const index = Math.floor(clock * fps) % asset.frames.length;
    return asset.frames[index] ?? asset.src;
  }
  return asset.src;
}

export function talkingAmplitude(project: Project, time: number): number {
  let peak = 0;
  for (const track of project.tracks.filter((item) => item.kind === "voice")) {
    for (const clip of track.clips) {
      if (time < clip.start || time >= clip.start + clip.duration || !clip.audioSrc) continue;
      const buffer = getAudioBuffer(clip.audioSrc);
      if (!buffer) continue;
      const local = (clip.audioOffset ?? 0) + (time - clip.start);
      peak = Math.max(peak, amplitudeAt(buffer, local));
    }
  }
  return peak;
}

export function mouthIndexFor(rig: MouthRig, project: Project, time: number, characterTrack?: Track | null): number {
  return pickMouthIndex(rig, project, time, getAudioBuffer, characterTrack);
}

function adjacentPair(track: Track, clip: Clip): { prev: Clip | null; next: Clip | null } {
  const sorted = [...track.clips].sort((a, b) => a.start - b.start);
  const index = sorted.findIndex((item) => item.id === clip.id);
  const prev = index > 0 ? sorted[index - 1]! : null;
  const next = index >= 0 && index < sorted.length - 1 ? sorted[index + 1]! : null;
  const touching = (a: Clip, b: Clip) => Math.abs(a.start + a.duration - b.start) < 1 / 20;
  return {
    prev: prev && touching(prev, clip) ? prev : null,
    next: next && touching(clip, next) ? next : null,
  };
}

export function transitionKind(clip: Clip | null | undefined): TransitionKind {
  return clip?.transitionOut ?? "cut";
}

export function clipOpacity(track: Track, clip: Clip, time: number): number {
  const { prev, next } = adjacentPair(track, clip);
  const fade = TRANSITION_SEC;
  let opacity = 1;
  if (prev) {
    const kind = transitionKind(prev);
    const local = time - clip.start;
    if (kind === "fade" && local < fade) opacity *= Math.max(0, local / fade);
    if (kind === "dissolve") {
      const window = fade / 2;
      if (time < clip.start + window) opacity *= Math.max(0, (time - (clip.start - window)) / fade);
    }
  }
  if (next) {
    const kind = transitionKind(clip);
    const remain = clip.start + clip.duration - time;
    if (kind === "fade" && remain < fade) opacity *= Math.max(0, remain / fade);
    if (kind === "dissolve") {
      const window = fade / 2;
      if (time > clip.start + clip.duration - window) {
        opacity *= Math.max(0, (clip.start + clip.duration + window - time) / fade);
      }
    }
  }
  return Math.max(0, Math.min(1, opacity));
}

export function clipAudioGain(track: Track, clip: Clip, time: number): number {
  const local = Math.min(clip.duration, Math.max(0, time - clip.start));
  return clipOpacity(track, clip, time) * volumeAt(clip, local);
}

function clipDrawWindow(track: Track, clip: Clip): { start: number; end: number } {
  const { prev, next } = adjacentPair(track, clip);
  let start = clip.start;
  let end = clip.start + clip.duration;
  if (prev && transitionKind(prev) === "dissolve") start -= TRANSITION_SEC / 2;
  if (next && transitionKind(clip) === "dissolve") end += TRANSITION_SEC / 2;
  return { start, end };
}

function drawText(ctx: CanvasRenderingContext2D, clip: Clip, transform: Transform): void {
  const text = clip.text ?? "Text";
  ctx.save();
  ctx.translate(transform.x, transform.y);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.scale(transform.scale, transform.scale);
  ctx.font = "700 42px Comic Sans MS, Trebuchet MS, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const width = Math.max(120, ctx.measureText(text).width + 36);
  const height = 64;
  if (clip.textStyle === "speech" || clip.textStyle === "thought") {
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.roundRect(-width / 2, -height / 2, width, height, clip.textStyle === "thought" ? 28 : 16);
    ctx.fill();
    ctx.stroke();
  }
  ctx.lineWidth = 8;
  ctx.strokeStyle = "#ffffff";
  ctx.fillStyle = "#1a1a1a";
  ctx.strokeText(text, 0, 0);
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawFittedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  baseW: number,
  baseH: number,
): void {
  if (img.naturalWidth === baseW && img.naturalHeight === baseH) {
    ctx.drawImage(img, -baseW / 2, -baseH / 2);
    return;
  }
  const pw = img.naturalWidth || baseW;
  const ph = img.naturalHeight || baseH;
  const scale = Math.min(pw / Math.max(1, baseW), ph / Math.max(1, baseH));
  const fitW = baseW * scale;
  const fitH = baseH * scale;
  const ox = (pw - fitW) / 2;
  const oy = (ph - fitH) / 2;
  ctx.drawImage(img, ox, oy, fitW, fitH, -baseW / 2, -baseH / 2, baseW, baseH);
}

function overlayMouth(
  ctx: CanvasRenderingContext2D,
  rig: MouthRig,
  body: HTMLImageElement,
  time: number,
  project: Project,
  region = rig.region,
  characterTrack?: Track | null,
): void {
  const index = mouthIndexFor(rig, project, time, characterTrack);
  const shape = rig.shapes[index] ?? rig.shapes[0];
  const mouth = shape ? getCachedImage(shape.src) : null;
  if (!mouth) return;
  const prepared = preparedMouthShape(mouth, shape.src);
  drawMouthInRegion(
    ctx,
    prepared,
    {
      x: region.x - body.width / 2,
      y: region.y - body.height / 2,
      w: region.w,
      h: region.h,
    },
    shape,
  );
}

function drawMouthRig(
  ctx: CanvasRenderingContext2D,
  asset: Asset,
  time: number,
  project: Project,
  characterTrack?: Track | null,
): boolean {
  const rig = asset.mouthRig;
  if (!rig || rig.shapes.length === 0) return false;
  const boiled = rig.bodyFrames?.length
    ? rig.bodyFrames[Math.floor(time * 8) % rig.bodyFrames.length] ?? rig.bodySrc
    : rig.bodySrc;
  const body = getCachedImage(boiled);
  if (!body) return false;
  const prepared = preparedMouthBody(body, boiled, rig.region, body.width, body.height);
  ctx.drawImage(prepared, -prepared.width / 2, -prepared.height / 2);
  overlayMouth(ctx, rig, body, time, project, rig.region, characterTrack);
  return true;
}

function drawRunPose(
  ctx: CanvasRenderingContext2D,
  asset: Asset,
  clip: Clip,
  time: number,
  project: Project,
  characterTrack?: Track | null,
): boolean {
  if (!runIsActive(clip) || !clip.run) return false;
  const pose = clip.run.poses[runPoseIndex(clip, time)] ?? clip.run.poses[0];
  const poseImg = pose ? getCachedImage(pose.src) : null;
  if (!poseImg) return false;
  const base = getCachedImage(asset.mouthRig?.bodySrc ?? asset.src);
  const baseW = base?.naturalWidth || poseImg.naturalWidth;
  const baseH = base?.naturalHeight || poseImg.naturalHeight;
  if (asset.mouthRig?.shapes.length && base) {
    const prepared = mouthlessRunPose(poseImg, base, asset.mouthRig.region);
    ctx.drawImage(prepared.canvas, -baseW / 2, -baseH / 2);
    overlayMouth(ctx, asset.mouthRig, base, time, project, asset.mouthRig.region, characterTrack);
    return true;
  }
  drawFittedImage(ctx, poseImg, baseW, baseH);
  return true;
}

function drawClip(
  ctx: CanvasRenderingContext2D,
  project: Project,
  track: Track,
  clip: Clip,
  time: number,
): void {
  const sampleTime = Math.min(Math.max(time, clip.start), clip.start + clip.duration - 1 / 240);
  const transform = clipTransformAt(clip, sampleTime);
  const opacity = clipOpacity(track, clip, time);
  if (opacity <= 0.001) return;
  ctx.save();
  try {
    ctx.globalAlpha *= opacity;
    if (track.kind === "text") {
      drawText(ctx, clip, transform);
      return;
    }
    const asset = project.assets.find((item) => item.id === clip.assetId);
    if (!asset) return;
    ctx.translate(transform.x, transform.y);
    ctx.rotate((transform.rotation * Math.PI) / 180);
    ctx.scale(transform.scale, transform.scale);
    if (!drawRunPose(ctx, asset, clip, sampleTime, project, track) && !drawMouthRig(ctx, asset, sampleTime, project, track)) {
      const img = getCachedImage(assetFrame(asset, sampleTime));
      if (img) ctx.drawImage(img, -img.width / 2, -img.height / 2);
    }
  } catch {
    /* One bad drawing, mouth, or sticker must not stop the rest of the frame. */
  } finally {
    ctx.restore();
  }
}

export function clipBounds(project: Project, track: Track, clip: Clip): { w: number; h: number } {
  if (track.kind === "text") {
    const text = clip.text ?? "Text";
    return { w: Math.max(140, text.length * 26), h: 72 };
  }
  const asset = project.assets.find((item) => item.id === clip.assetId);
  const img = asset ? getCachedImage(asset.mouthRig?.bodySrc ?? asset.src) : null;
  return { w: img?.naturalWidth || 180, h: img?.naturalHeight || 180 };
}

export function clipSampleTime(clip: Clip, time: number): number {
  return Math.min(Math.max(time, clip.start), clip.start + clip.duration - 1 / 240);
}

const ALIGN_EPS = 1 / 24;
const GHOST_ALPHA = 0.24;

function nearTime(time: number, target: number): boolean {
  return Math.abs(time - target) <= ALIGN_EPS;
}

function alignmentNeighborIds(project: Project, time: number, selectedClipId?: string | null): Set<string> {
  const skip = new Set<string>();
  if (!selectedClipId) return skip;
  const hit = findClip(project, selectedClipId);
  if (!hit || hit.track.kind !== "character") return skip;
  const clip = hit.clip;
  const end = clip.start + clip.duration;
  const sorted = [...hit.track.clips].sort((a, b) => a.start - b.start);
  const index = sorted.findIndex((item) => item.id === clip.id);
  const prev = index > 0 ? sorted[index - 1] : undefined;
  const next = index >= 0 && index < sorted.length - 1 ? sorted[index + 1] : undefined;
  if (next && nearTime(time, end) && Math.abs(end - next.start) < 1 / 20) skip.add(next.id);
  if (prev && nearTime(time, clip.start) && Math.abs(prev.start + prev.duration - clip.start) < 1 / 20) skip.add(prev.id);
  return skip;
}

function drawAlignmentGhosts(
  ctx: CanvasRenderingContext2D,
  project: Project,
  time: number,
  selectedClipId?: string | null,
): void {
  if (!selectedClipId) return;
  const hit = findClip(project, selectedClipId);
  if (!hit || hit.track.kind !== "character") return;
  const clip = hit.clip;
  const end = clip.start + clip.duration;
  const sorted = [...hit.track.clips].sort((a, b) => a.start - b.start);
  const index = sorted.findIndex((item) => item.id === clip.id);
  const prev = index > 0 ? sorted[index - 1] : undefined;
  const next = index >= 0 && index < sorted.length - 1 ? sorted[index + 1] : undefined;
  ctx.save();
  ctx.globalAlpha = GHOST_ALPHA;
  if (next && nearTime(time, end) && Math.abs(end - next.start) < 1 / 20) {
    drawClip(ctx, project, hit.track, next, next.start);
  }
  if (prev && nearTime(time, clip.start) && Math.abs(prev.start + prev.duration - clip.start) < 1 / 20) {
    drawClip(ctx, project, hit.track, prev, prev.start + prev.duration - 1 / 240);
  }
  ctx.restore();
}

export function renderProject(
  canvas: HTMLCanvasElement,
  project: Project,
  time: number,
  selectedClipId?: string | null,
  cameraMode = false,
  showAlignmentGhost = false,
  liveAnimation = false,
): void {
  stickerLiveAnimation = liveAnimation;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  if (canvas.width !== project.width) canvas.width = project.width;
  if (canvas.height !== project.height) canvas.height = project.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, project.width, project.height);

  const camera = cameraAt(project, time);
  ctx.save();
  applyCameraTransform(ctx, project, camera);

  const visual = project.tracks.filter((track) =>
    track.kind === "character" || track.kind === "prop" || track.kind === "text",
  );
  const ghostSkip = showAlignmentGhost && !cameraMode ? alignmentNeighborIds(project, time, selectedClipId) : null;
  for (const track of visual) {
    for (const clip of track.clips) {
      if (ghostSkip?.has(clip.id)) continue;
      const window = clipDrawWindow(track, clip);
      if (time >= window.start && (time < window.end || (clip.id === selectedClipId && time <= window.end + 1 / 48))) {
        try {
          drawClip(ctx, project, track, clip, time);
        } catch {
          /* Keep rendering the other clips. */
        }
      }
    }
  }
  if (showAlignmentGhost && !cameraMode) {
    drawAlignmentGhosts(ctx, project, time, selectedClipId);
  }
  ctx.restore();

  if (cameraMode) {
    ctx.save();
    ctx.strokeStyle = "rgba(31,111,235,0.85)";
    ctx.lineWidth = 6;
    ctx.strokeRect(8, 8, project.width - 16, project.height - 16);
    ctx.fillStyle = "rgba(31,111,235,0.9)";
    ctx.font = "700 22px Segoe UI, sans-serif";
    ctx.fillText("Camera Mode — drag, pinch, twist, or scroll to frame the shot", 24, 40);
    ctx.restore();
  }

  if (selectedClipId && !cameraMode) {
    const hit = findClip(project, selectedClipId);
    if (
      hit &&
      time >= hit.clip.start &&
      time <= hit.clip.start + hit.clip.duration + 1 / 48 &&
      hit.track.kind !== "camera" &&
      hit.track.kind !== "sfx" &&
      hit.track.kind !== "voice"
    ) {
      drawSelection(ctx, project, hit.track, hit.clip, time, camera);
    }
  }
}

function drawSelection(
  ctx: CanvasRenderingContext2D,
  project: Project,
  track: Track,
  clip: Clip,
  time: number,
  camera: CameraState,
): void {
  const transform = clipTransformAt(clip, time);
  const bounds = clipBounds(project, track, clip);
  const hw = (bounds.w * transform.scale) / 2;
  const hh = (bounds.h * transform.scale) / 2;
  ctx.save();
  applyCameraTransform(ctx, project, camera);
  ctx.translate(transform.x, transform.y);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.strokeStyle = "#1f6feb";
  ctx.lineWidth = 3 / camera.zoom;
  ctx.setLineDash([8, 6]);
  ctx.strokeRect(-hw, -hh, hw * 2, hh * 2);
  ctx.setLineDash([]);
  const handle = 11 / camera.zoom;
  const points = [
    [-hw, -hh],
    [hw, -hh],
    [-hw, hh],
    [hw, hh],
    [0, -hh],
    [0, hh],
    [-hw, 0],
    [hw, 0],
  ];
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#1f6feb";
  ctx.lineWidth = 2 / camera.zoom;
  for (const [x, y] of points) {
    ctx.beginPath();
    ctx.rect(x - handle, y - handle, handle * 2, handle * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.beginPath();
  ctx.moveTo(0, -hh);
  ctx.lineTo(0, -hh - 28 / camera.zoom);
  ctx.stroke();
  ctx.fillStyle = "#1f6feb";
  ctx.beginPath();
  ctx.arc(0, -hh - 34 / camera.zoom, 12 / camera.zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

export function findClip(project: Project, clipId: string): { track: Track; clip: Clip } | null {
  for (const track of project.tracks) {
    const clip = track.clips.find((item) => item.id === clipId);
    if (clip) return { track, clip };
  }
  return null;
}

export type StageHandle = "move" | "rotate" | "nw" | "ne" | "sw" | "se" | "n" | "s" | "e" | "w";

export function hitTestHandle(
  project: Project,
  time: number,
  clipId: string,
  x: number,
  y: number,
): StageHandle | null {
  const hit = findClip(project, clipId);
  if (!hit) return null;
  const camera = cameraAt(project, time);
  const world = canvasToWorld(project, camera, x, y);
  const transform = clipTransformAt(hit.clip, time);
  const bounds = clipBounds(project, hit.track, hit.clip);
  const hw = (bounds.w * transform.scale) / 2;
  const hh = (bounds.h * transform.scale) / 2;
  const dx = world.x - transform.x;
  const dy = world.y - transform.y;
  const rad = (-transform.rotation * Math.PI) / 180;
  const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
  const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
  const grab = 22 / camera.zoom;
  if (Math.hypot(rx, ry + hh + 34 / camera.zoom) < grab + 4) return "rotate";
  const corners: [StageHandle, number, number][] = [
    ["nw", -hw, -hh],
    ["ne", hw, -hh],
    ["sw", -hw, hh],
    ["se", hw, hh],
    ["n", 0, -hh],
    ["s", 0, hh],
    ["w", -hw, 0],
    ["e", hw, 0],
  ];
  for (const [name, hx, hy] of corners) {
    if (Math.hypot(rx - hx, ry - hy) <= grab) return name;
  }
  if (Math.abs(rx) <= hw + 8 && Math.abs(ry) <= hh + 8) return "move";
  return null;
}

export function hitTest(
  project: Project,
  time: number,
  x: number,
  y: number,
  selectedClipId?: string | null,
): { track: Track; clip: Clip } | null {
  const camera = cameraAt(project, time);
  const world = canvasToWorld(project, camera, x, y);
  const visual = [...project.tracks]
    .filter((track) => track.kind === "character" || track.kind === "prop" || track.kind === "text")
    .reverse();
  for (const track of visual) {
    for (const clip of [...track.clips].reverse()) {
      if (time < clip.start || time > clip.start + clip.duration) continue;
      if (time >= clip.start + clip.duration && clip.id !== selectedClipId) continue;
      const transform = clipTransformAt(clip, time);
      const bounds = clipBounds(project, track, clip);
      const dx = world.x - transform.x;
      const dy = world.y - transform.y;
      const rad = (-transform.rotation * Math.PI) / 180;
      const rx = dx * Math.cos(rad) - dy * Math.sin(rad);
      const ry = dx * Math.sin(rad) + dy * Math.cos(rad);
      const hw = (bounds.w * transform.scale) / 2 + 12;
      const hh = (bounds.h * transform.scale) / 2 + 12;
      if (Math.abs(rx) <= hw && Math.abs(ry) <= hh) return { track, clip };
    }
  }
  return null;
}

export function canvasPoint(canvas: HTMLCanvasElement, event: PointerEvent | WheelEvent | DragEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}

export function screenToWorld(
  project: Project,
  time: number,
  x: number,
  y: number,
): { x: number; y: number } {
  return canvasToWorld(project, cameraAt(project, time), x, y);
}

export function adjacentSeams(track: Track): { left: Clip; right: Clip; time: number }[] {
  const sorted = [...track.clips].sort((a, b) => a.start - b.start);
  const seams: { left: Clip; right: Clip; time: number }[] = [];
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const left = sorted[i]!;
    const right = sorted[i + 1]!;
    if (Math.abs(left.start + left.duration - right.start) < 1 / 20) {
      seams.push({ left, right, time: right.start });
    }
  }
  return seams;
}
