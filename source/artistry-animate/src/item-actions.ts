import { uid } from "./ids";
import { canAddTrack, makeTrack, tracksOfKind } from "./project";
import type { Asset, AssetKind, Clip, Project, Track, Transform } from "./types";

export type ItemMenuKind = "character" | "prop" | "photo" | "sticker" | "audio" | "text";

export interface ItemMenuAction {
  id: "edit" | "duplicate" | "replace" | "delete" | "add-volume" | "reset-volume";
  label: string;
}

export const DUPLICATE_OFFSET = 28;

export function itemMenuKind(track: Track, clip: Clip, asset?: Asset | null): ItemMenuKind | null {
  if (track.kind === "text" || clip.text != null) return "text";
  if (track.kind === "voice" || track.kind === "sfx") return "audio";
  if (track.kind === "camera") return null;
  if (asset?.kind === "photo") return "photo";
  if (asset?.kind === "sticker") return "sticker";
  if (asset?.kind === "prop" || track.kind === "prop") return "prop";
  if (track.kind === "character" || asset?.kind === "pose" || asset?.kind === "mouth") return "character";
  return null;
}

export function contextMenuActions(kind: ItemMenuKind): ItemMenuAction[] {
  if (kind === "character" || kind === "prop") {
    return [
      { id: "edit", label: "Edit in Drawing Studio" },
      { id: "duplicate", label: "Duplicate" },
      { id: "delete", label: "Delete" },
    ];
  }
  if (kind === "audio") {
    return [
      { id: "duplicate", label: "Duplicate" },
      { id: "replace", label: "Replace" },
      { id: "add-volume", label: "Add Volume Keyframe" },
      { id: "reset-volume", label: "Reset Volume" },
      { id: "delete", label: "Delete" },
    ];
  }
  if (kind === "photo" || kind === "sticker") {
    return [
      { id: "duplicate", label: "Duplicate" },
      { id: "replace", label: "Replace" },
      { id: "delete", label: "Delete" },
    ];
  }
  return [
    { id: "edit", label: "Edit" },
    { id: "duplicate", label: "Duplicate" },
    { id: "delete", label: "Delete" },
  ];
}

function shiftTransform(transform: Transform, dx: number, dy: number): void {
  transform.x += dx;
  transform.y += dy;
}

export function duplicateVisualClip(clip: Clip, offset = DUPLICATE_OFFSET): Clip {
  const copy = structuredClone(clip);
  copy.id = uid("clip");
  shiftTransform(copy.transform, offset, offset);
  for (const key of copy.keyframes) shiftTransform(key.transform, offset, offset);
  if (copy.run?.endTransform) shiftTransform(copy.run.endTransform, offset, offset);
  if (copy.run?.poses) {
    copy.run.poses = copy.run.poses.map((pose) => ({ ...pose, id: uid("pose") }));
  }
  return copy;
}

function overlaps(clip: Clip, start: number, duration: number): boolean {
  return clip.start < start + duration - 1e-6 && start < clip.start + clip.duration - 1e-6;
}

function trackHasRoom(track: Track, start: number, duration: number): boolean {
  return !track.locked && track.clips.every((clip) => !overlaps(clip, start, duration));
}

export function duplicateAudioClip(project: Project, track: Track, clip: Clip): { track: Track; clip: Clip } | null {
  if (track.locked) return null;
  const copy = structuredClone(clip);
  copy.id = uid("clip");
  const after = clip.start + clip.duration;
  if (trackHasRoom(track, after, clip.duration)) {
    copy.start = after;
    track.clips.push(copy);
    return { track, clip: copy };
  }
  const free = tracksOfKind(project, track.kind).find(
    (item) => item.id !== track.id && trackHasRoom(item, clip.start, clip.duration),
  );
  if (free) {
    copy.start = clip.start;
    free.clips.push(copy);
    return { track: free, clip: copy };
  }
  if (canAddTrack(project, track.kind)) {
    const created = makeTrack(track.kind, tracksOfKind(project, track.kind).length + 1);
    if (track.talksWith) created.talksWith = track.talksWith;
    const index = project.tracks.findIndex((item) => item.id === track.id);
    project.tracks.splice(index + 1, 0, created);
    copy.start = clip.start;
    created.clips.push(copy);
    return { track: created, clip: copy };
  }
  copy.start = after;
  track.clips.push(copy);
  return { track, clip: copy };
}

export function replaceClipImage(
  project: Project,
  clip: Clip,
  src: string,
  name: string,
  kind: Extract<AssetKind, "photo" | "sticker">,
): Asset {
  const asset: Asset = { id: uid(kind), name, kind, src };
  project.assets.push(asset);
  clip.assetId = asset.id;
  clip.name = name;
  return asset;
}

export function replaceClipAudio(
  clip: Clip,
  next: {
    name: string;
    src: string;
    duration: number;
    sfxId?: string;
    customSfxId?: string;
    soundtrackId?: string;
  },
): void {
  const start = clip.start;
  clip.name = next.name;
  clip.audioSrc = next.src;
  clip.audioDuration = next.duration;
  clip.duration = Math.max(1 / 24, next.duration);
  clip.audioOffset = 0;
  clip.sfxId = next.sfxId;
  clip.customSfxId = next.customSfxId;
  clip.soundtrackId = next.soundtrackId;
  clip.start = start;
}
