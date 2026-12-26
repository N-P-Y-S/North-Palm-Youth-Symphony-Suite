import { ease, lerp } from "./ids";
import type { Asset, CameraState, Clip, Project, Track, Transform } from "./types";

const imageCache = new Map<string, HTMLImageElement>();

export function getCachedImage(src: string): HTMLImageElement | null {
  const cached = imageCache.get(src);
  if (cached?.complete && cached.naturalWidth > 0) return cached;
  if (!cached) {
    const img = new Image();
    img.src = src;
    imageCache.set(src, img);
  }
  return imageCache.get(src) ?? null;
}

export function preloadProject(project: Project): void {
  for (const asset of project.assets) {
    getCachedImage(asset.src);
    asset.frames?.forEach((frame) => getCachedImage(frame));
  }
}

export function projectDuration(project: Project): number {
  let end = 8;
  for (const track of project.tracks) {
    for (const clip of track.clips) end = Math.max(end, clip.start + clip.duration);
  }
  if (project.voiceover) end = Math.max(end, project.voiceover.duration);
  return Math.ceil(end * 24) / 24;
}

export function clipTransformAt(clip: Clip, time: number): Transform {
  if (!clip.tween.enabled || clip.duration <= 0) return clip.transform;
  const t = ease(clip.tween.easing, (time - clip.start) / clip.duration);
  return {
    x: lerp(clip.transform.x, clip.tween.end.x, t),
    y: lerp(clip.transform.y, clip.tween.end.y, t),
    scale: lerp(clip.transform.scale, clip.tween.end.scale, t),
    rotation: lerp(clip.transform.rotation, clip.tween.end.rotation, t),
  };
}

export function cameraAt(project: Project, time: number): CameraState {
  const track = project.tracks.find((item) => item.kind === "camera");
  const clip = track?.clips.find((item) => time >= item.start && time < item.start + item.duration);
  if (!clip?.camera) return { zoom: 1, panX: 0, panY: 0 };
  if (!clip.tween.enabled || !clip.cameraEnd) return clip.camera;
  const t = ease(clip.tween.easing, (time - clip.start) / clip.duration);
  return {
    zoom: lerp(clip.camera.zoom, clip.cameraEnd.zoom, t),
    panX: lerp(clip.camera.panX, clip.cameraEnd.panX, t),
    panY: lerp(clip.camera.panY, clip.cameraEnd.panY, t),
  };
}

function assetFrame(asset: Asset, time: number): string {
  if (asset.frames && asset.frames.length > 0) {
    const index = Math.floor(time * 8) % asset.frames.length;
    return asset.frames[index] ?? asset.src;
  }
  return asset.src;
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

function drawClip(
  ctx: CanvasRenderingContext2D,
  project: Project,
  track: Track,
  clip: Clip,
  time: number,
): void {
  const transform = clipTransformAt(clip, time);
  if (track.kind === "text") {
    drawText(ctx, clip, transform);
    return;
  }
  const asset = project.assets.find((item) => item.id === clip.assetId);
  if (!asset) return;
  const img = getCachedImage(assetFrame(asset, time));
  if (!img) return;
  ctx.save();
  ctx.translate(transform.x, transform.y);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.scale(transform.scale, transform.scale);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  ctx.restore();
}

export function renderProject(
  canvas: HTMLCanvasElement,
  project: Project,
  time: number,
  selectedClipId?: string | null,
): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  if (canvas.width !== project.width) canvas.width = project.width;
  if (canvas.height !== project.height) canvas.height = project.height;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, project.width, project.height);

  const camera = cameraAt(project, time);
  ctx.save();
  ctx.translate(project.width / 2 + camera.panX, project.height / 2 + camera.panY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-project.width / 2, -project.height / 2);

  const visual = project.tracks.filter((track) =>
    track.kind === "character" || track.kind === "prop" || track.kind === "text",
  );
  for (const track of visual) {
    for (const clip of track.clips) {
      if (time >= clip.start && time < clip.start + clip.duration) {
        drawClip(ctx, project, track, clip, time);
      }
    }
  }
  ctx.restore();

  if (selectedClipId) {
    const hit = findClip(project, selectedClipId);
    if (hit && time >= hit.clip.start && time < hit.clip.start + hit.clip.duration && hit.track.kind !== "camera" && hit.track.kind !== "sfx" && hit.track.kind !== "voice") {
      drawSelection(ctx, project, hit.clip, time, camera);
    }
  }
}

function drawSelection(
  ctx: CanvasRenderingContext2D,
  project: Project,
  clip: Clip,
  time: number,
  camera: CameraState,
): void {
  const transform = clipTransformAt(clip, time);
  ctx.save();
  ctx.translate(project.width / 2 + camera.panX, project.height / 2 + camera.panY);
  ctx.scale(camera.zoom, camera.zoom);
  ctx.translate(-project.width / 2, -project.height / 2);
  ctx.translate(transform.x, transform.y);
  ctx.rotate((transform.rotation * Math.PI) / 180);
  ctx.strokeStyle = "#1f6feb";
  ctx.lineWidth = 2 / camera.zoom;
  ctx.setLineDash([8, 6]);
  const box = 90 * transform.scale;
  ctx.strokeRect(-box, -box * 1.3, box * 2, box * 2.6);
  ctx.setLineDash([]);
  ctx.fillStyle = "#1f6feb";
  ctx.beginPath();
  ctx.arc(box, -box * 1.3, 7, 0, Math.PI * 2);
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

export function hitTest(
  project: Project,
  time: number,
  x: number,
  y: number,
): { track: Track; clip: Clip } | null {
  const camera = cameraAt(project, time);
  const localX = (x - project.width / 2 - camera.panX) / camera.zoom + project.width / 2;
  const localY = (y - project.height / 2 - camera.panY) / camera.zoom + project.height / 2;
  const visual = [...project.tracks]
    .filter((track) => track.kind === "character" || track.kind === "prop" || track.kind === "text")
    .reverse();
  for (const track of visual) {
    for (const clip of [...track.clips].reverse()) {
      if (time < clip.start || time >= clip.start + clip.duration) continue;
      const transform = clipTransformAt(clip, time);
      const dx = localX - transform.x;
      const dy = localY - transform.y;
      const radius = (track.kind === "text" ? 90 : 120) * transform.scale;
      if (dx * dx + dy * dy <= radius * radius) return { track, clip };
    }
  }
  return null;
}

export function canvasPoint(canvas: HTMLCanvasElement, event: PointerEvent): { x: number; y: number } {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * canvas.width,
    y: ((event.clientY - rect.top) / rect.height) * canvas.height,
  };
}
