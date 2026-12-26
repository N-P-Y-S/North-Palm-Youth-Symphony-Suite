import { clamp, lerp } from "./ids";
import type {
  CameraKeyframe,
  CameraState,
  Clip,
  Interp,
  Transform,
  TransformKeyframe,
} from "./types";

export function cloneTransform(transform: Transform): Transform {
  return { ...transform };
}

export function cloneCamera(camera: CameraState): CameraState {
  return {
    zoom: camera.zoom,
    panX: camera.panX,
    panY: camera.panY,
    rotation: camera.rotation ?? 0,
  };
}

export function defaultCamera(): CameraState {
  return { zoom: 1, panX: 0, panY: 0, rotation: 0 };
}

export function normalizeCamera(camera: Partial<CameraState> | undefined): CameraState {
  return {
    zoom: camera?.zoom ?? 1,
    panX: camera?.panX ?? 0,
    panY: camera?.panY ?? 0,
    rotation: camera?.rotation ?? 0,
  };
}

export function sortedTransformKeys(clip: Clip): TransformKeyframe[] {
  const keys = clip.keyframes?.length
    ? clip.keyframes
    : [{ t: 0, transform: cloneTransform(clip.transform), interp: "smooth" as Interp }];
  return [...keys].sort((a, b) => a.t - b.t);
}

export function sortedCameraKeys(clip: Clip): CameraKeyframe[] {
  const keys = clip.cameraKeyframes?.length
    ? clip.cameraKeyframes.map((key) => ({ ...key, camera: normalizeCamera(key.camera) }))
    : [{ t: 0, camera: defaultCamera(), interp: "smooth" as Interp }];
  return [...keys].sort((a, b) => a.t - b.t);
}

function mixTransform(a: Transform, b: Transform, t: number): Transform {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    scale: lerp(a.scale, b.scale, t),
    rotation: lerp(a.rotation, b.rotation, t),
  };
}

function mixCamera(a: CameraState, b: CameraState, t: number): CameraState {
  return {
    zoom: lerp(a.zoom, b.zoom, t),
    panX: lerp(a.panX, b.panX, t),
    panY: lerp(a.panY, b.panY, t),
    rotation: lerp(a.rotation ?? 0, b.rotation ?? 0, t),
  };
}

function easeSmooth(t: number): number {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

export function transformAt(clip: Clip, time: number): Transform {
  const local = clamp(time - clip.start, 0, clip.duration);
  const keys = sortedTransformKeys(clip);
  if (keys.length === 1) return cloneTransform(keys[0]!.transform);
  if (local <= keys[0]!.t) return cloneTransform(keys[0]!.transform);
  const last = keys[keys.length - 1]!;
  if (local >= last.t) return cloneTransform(last.transform);
  for (let i = 0; i < keys.length - 1; i += 1) {
    const a = keys[i]!;
    const b = keys[i + 1]!;
    if (local >= a.t && local <= b.t) {
      if (a.interp === "snap") return cloneTransform(local < b.t ? a.transform : b.transform);
      const span = Math.max(1 / 240, b.t - a.t);
      return mixTransform(a.transform, b.transform, easeSmooth((local - a.t) / span));
    }
  }
  return cloneTransform(last.transform);
}

export function cameraAtClip(clip: Clip, time: number): CameraState {
  const local = clamp(time - clip.start, 0, clip.duration);
  const keys = sortedCameraKeys(clip);
  if (keys.length === 1) return cloneCamera(keys[0]!.camera);
  if (local <= keys[0]!.t) return cloneCamera(keys[0]!.camera);
  const last = keys[keys.length - 1]!;
  if (local >= last.t) return cloneCamera(last.camera);
  for (let i = 0; i < keys.length - 1; i += 1) {
    const a = keys[i]!;
    const b = keys[i + 1]!;
    if (local >= a.t && local <= b.t) {
      if (a.interp === "snap") return cloneCamera(local < b.t ? a.camera : b.camera);
      const span = Math.max(1 / 240, b.t - a.t);
      return mixCamera(a.camera, b.camera, easeSmooth((local - a.t) / span));
    }
  }
  return cloneCamera(last.camera);
}

export function upsertTransformKeyframe(clip: Clip, time: number, transform: Transform, interp: Interp = "smooth"): void {
  const local = clamp(time - clip.start, 0, clip.duration);
  if (!clip.keyframes) clip.keyframes = [];
  if (clip.keyframes.length === 0) {
    clip.keyframes.push({ t: 0, transform: cloneTransform(clip.transform), interp: "smooth" });
  }
  const existing = clip.keyframes.find((key) => Math.abs(key.t - local) < 1 / 48);
  if (existing) {
    existing.transform = cloneTransform(transform);
    existing.interp = interp;
  } else {
    if (local > 0.02 && !clip.keyframes.some((key) => key.t < 0.02)) {
      clip.keyframes.push({ t: 0, transform: cloneTransform(clip.transform), interp: "smooth" });
    }
    clip.keyframes.push({ t: local, transform: cloneTransform(transform), interp });
  }
  clip.keyframes.sort((a, b) => a.t - b.t);
  clip.transform = cloneTransform(transformAt(clip, clip.start));
}

export function upsertCameraKeyframe(clip: Clip, time: number, camera: CameraState, interp: Interp = "smooth"): void {
  const local = clamp(time - clip.start, 0, clip.duration);
  if (!clip.cameraKeyframes) clip.cameraKeyframes = [];
  if (clip.cameraKeyframes.length === 0) {
    clip.cameraKeyframes.push({ t: 0, camera: defaultCamera(), interp: "smooth" });
  }
  const existing = clip.cameraKeyframes.find((key) => Math.abs(key.t - local) < 1 / 48);
  if (existing) {
    existing.camera = cloneCamera(camera);
    existing.interp = interp;
  } else {
    if (local > 0.02 && !clip.cameraKeyframes.some((key) => key.t < 0.02)) {
      clip.cameraKeyframes.push({ t: 0, camera: cloneCamera(clip.cameraKeyframes[0]!.camera), interp: "smooth" });
    }
    clip.cameraKeyframes.push({ t: local, camera: cloneCamera(camera), interp });
  }
  clip.cameraKeyframes.sort((a, b) => a.t - b.t);
}

export function splitTransformKeys(clip: Clip, localSplit: number): { left: TransformKeyframe[]; right: TransformKeyframe[] } {
  const keys = sortedTransformKeys(clip);
  const atSplit = transformAt(clip, clip.start + localSplit);
  const left = keys.filter((key) => key.t < localSplit - 1 / 96).map((key) => ({ ...key, transform: cloneTransform(key.transform) }));
  const right = keys
    .filter((key) => key.t > localSplit + 1 / 96)
    .map((key) => ({ t: key.t - localSplit, transform: cloneTransform(key.transform), interp: key.interp }));
  const splitKey = keys.find((key) => Math.abs(key.t - localSplit) < 1 / 48);
  left.push({ t: localSplit, transform: cloneTransform(atSplit), interp: splitKey?.interp ?? "smooth" });
  right.unshift({ t: 0, transform: cloneTransform(atSplit), interp: splitKey?.interp ?? "smooth" });
  return { left, right };
}

export function splitCameraKeys(clip: Clip, localSplit: number): { left: CameraKeyframe[]; right: CameraKeyframe[] } {
  const keys = sortedCameraKeys(clip);
  const atSplit = cameraAtClip(clip, clip.start + localSplit);
  const left = keys.filter((key) => key.t < localSplit - 1 / 96).map((key) => ({ ...key, camera: cloneCamera(key.camera) }));
  const right = keys
    .filter((key) => key.t > localSplit + 1 / 96)
    .map((key) => ({ t: key.t - localSplit, camera: cloneCamera(key.camera), interp: key.interp }));
  const splitKey = keys.find((key) => Math.abs(key.t - localSplit) < 1 / 48);
  left.push({ t: localSplit, camera: cloneCamera(atSplit), interp: splitKey?.interp ?? "smooth" });
  right.unshift({ t: 0, camera: cloneCamera(atSplit), interp: splitKey?.interp ?? "smooth" });
  return { left, right };
}
