import { uid } from "./ids";
import { cloneTransform, transformAt } from "./keyframes";
import type { Clip, RunCycle, RunPose, RunSpeed, Track, Transform } from "./types";
import { FPS, RUN_POSE_MAX, RUN_POSE_MIN, RUN_SPEED_FRAMES } from "./types";

export function defaultRunCycle(poses: RunPose[] = []): RunCycle {
  return {
    enabled: false,
    speed: "fast",
    bounce: true,
    poses,
  };
}

export function cloneRunCycle(run: RunCycle | undefined): RunCycle | undefined {
  if (!run) return undefined;
  return {
    enabled: Boolean(run.enabled),
    speed: run.speed === "frantic" || run.speed === "jog" ? run.speed : "fast",
    bounce: Boolean(run.bounce),
    poses: (run.poses ?? []).map((pose) => ({ id: pose.id || uid("run"), src: pose.src })),
    endTransform: run.endTransform ? cloneTransform(run.endTransform) : undefined,
  };
}

export function runIsActive(clip: Clip): boolean {
  return Boolean(clip.run?.enabled && (clip.run.poses?.length ?? 0) >= RUN_POSE_MIN);
}

export function runStartTransform(clip: Clip): Transform {
  return transformAt(clip, clip.start);
}

export function runEndTransform(clip: Clip): Transform {
  if (clip.run?.endTransform) return cloneTransform(clip.run.endTransform);
  return runStartTransform(clip);
}

export function runProgress(clip: Clip, time: number): number {
  if (clip.duration <= 1 / 240) return 1;
  const local = Math.max(0, Math.min(clip.duration, time - clip.start));
  return local / clip.duration;
}

function mix(a: Transform, b: Transform, t: number): Transform {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    scale: a.scale + (b.scale - a.scale) * t,
    rotation: a.rotation + (b.rotation - a.rotation) * t,
  };
}

export function runPoseIndex(clip: Clip, time: number): number {
  const poses = clip.run?.poses ?? [];
  if (poses.length === 0) return 0;
  const speed: RunSpeed = clip.run?.speed === "frantic" || clip.run?.speed === "jog" ? clip.run.speed : "fast";
  const frames = RUN_SPEED_FRAMES[speed];
  const local = Math.max(0, time - clip.start);
  const frame = Math.floor(local * FPS + 1e-6);
  return Math.floor(frame / frames) % poses.length;
}

export function runBounceOffset(clip: Clip, time: number, scale: number): number {
  if (!clip.run?.bounce) return 0;
  const index = runPoseIndex(clip, time);
  const hop = index % 2 === 0 ? -8 : 5;
  return hop * Math.max(0.2, scale);
}

export function runTransformAt(clip: Clip, time: number, withBounce = true): Transform {
  const start = runStartTransform(clip);
  const end = runEndTransform(clip);
  const mixed = mix(start, end, runProgress(clip, time));
  if (withBounce) mixed.y += runBounceOffset(clip, time, mixed.scale);
  return mixed;
}

export function clipPoseTransform(clip: Clip, time: number): Transform {
  if (runIsActive(clip)) return runTransformAt(clip, time, true);
  return transformAt(clip, time);
}

export function setRunStart(clip: Clip, transform: Transform): void {
  const start = cloneTransform(transform);
  if (!clip.keyframes?.length) {
    clip.keyframes = [{ t: 0, transform: start, interp: "smooth" }];
  } else {
    const key = clip.keyframes.find((item) => item.t < 0.02) ?? clip.keyframes[0]!;
    key.t = 0;
    key.transform = start;
  }
  clip.transform = cloneTransform(start);
}

export function setRunEnd(clip: Clip, transform: Transform): void {
  if (!clip.run) clip.run = defaultRunCycle();
  clip.run.endTransform = cloneTransform(transform);
}

export function applyRunDrag(clip: Clip, time: number, dragged: Transform): void {
  const progress = runProgress(clip, time);
  const start = runStartTransform(clip);
  const current = runTransformAt(clip, time, false);
  const dx = dragged.x - current.x;
  const dy = dragged.y - current.y;
  const scaleRatio = current.scale === 0 ? 1 : dragged.scale / current.scale;
  const dRot = dragged.rotation - current.rotation;

  if (progress <= 0.08) {
    setRunStart(clip, {
      x: start.x + dx,
      y: start.y + dy,
      scale: Math.max(0.12, start.scale * scaleRatio),
      rotation: start.rotation + dRot,
    });
    if (!clip.run?.endTransform) return;
    const end = runEndTransform(clip);
    setRunEnd(clip, {
      x: end.x + dx,
      y: end.y + dy,
      scale: Math.max(0.12, end.scale * scaleRatio),
      rotation: end.rotation + dRot,
    });
    return;
  }

  const end = runEndTransform(clip);
  if (progress >= 0.92) {
    setRunEnd(clip, {
      x: end.x + dx,
      y: end.y + dy,
      scale: Math.max(0.12, end.scale * scaleRatio),
      rotation: end.rotation + dRot,
    });
    return;
  }

  setRunEnd(clip, {
    x: start.x + (dragged.x - start.x) / progress,
    y: start.y + (dragged.y - start.y) / progress,
    scale: Math.max(0.12, start.scale + (dragged.scale - start.scale) / progress),
    rotation: start.rotation + (dragged.rotation - start.rotation) / progress,
  });
}

export function splitRunCycle(clip: Clip, localSplit: number): { left?: RunCycle; right?: RunCycle } {
  const run = cloneRunCycle(clip.run);
  if (!run) return {};
  const atSplit = run.enabled ? runTransformAt({ ...clip, run }, clip.start + localSplit, false) : runEndTransform(clip);
  const left: RunCycle = { ...run, poses: run.poses.map((pose) => ({ ...pose })), endTransform: cloneTransform(atSplit) };
  const right: RunCycle = {
    ...run,
    poses: run.poses.map((pose) => ({ ...pose })),
    endTransform: run.endTransform ? cloneTransform(run.endTransform) : cloneTransform(atSplit),
  };
  return { left, right };
}

export function clipEndTransform(clip: Clip): Transform {
  if (runIsActive(clip) || clip.run?.enabled) return runEndTransform(clip);
  return transformAt(clip, clip.start + clip.duration);
}

export function syncTouchingStarts(track: Track): void {
  const sorted = [...track.clips].sort((a, b) => a.start - b.start);
  for (let i = 0; i < sorted.length - 1; i += 1) {
    const prev = sorted[i]!;
    const next = sorted[i + 1]!;
    if (Math.abs(prev.start + prev.duration - next.start) >= 1 / 20) continue;
    if (!prev.run?.enabled) continue;
    const end = runEndTransform(prev);
    setRunStart(next, end);
  }
}

export function normalizeRunCycle(raw: unknown): RunCycle | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const data = raw as Partial<RunCycle>;
  const poses = Array.isArray(data.poses)
    ? data.poses
        .filter((pose) => pose && typeof pose.src === "string" && pose.src)
        .slice(0, RUN_POSE_MAX)
        .map((pose) => ({ id: pose.id || uid("run"), src: pose.src }))
    : [];
  const end = data.endTransform;
  return {
    enabled: Boolean(data.enabled),
    speed: data.speed === "frantic" || data.speed === "jog" ? data.speed : "fast",
    bounce: data.bounce !== false,
    poses,
    endTransform:
      end && Number.isFinite(end.x) && Number.isFinite(end.y)
        ? {
            x: end.x,
            y: end.y,
            scale: Number.isFinite(end.scale) && end.scale > 0 ? end.scale : 1,
            rotation: Number.isFinite(end.rotation) ? end.rotation : 0,
          }
        : undefined,
  };
}
