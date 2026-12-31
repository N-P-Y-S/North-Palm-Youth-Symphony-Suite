import { uid } from "./ids";
import { cloneTransform, defaultCamera, normalizeCamera } from "./keyframes";
import { defaultTracks, makeClip } from "./project";
import { librarySound, MY_SOUNDS, remapOldSfxId, soundFileUrl } from "./sound-library";
import { normalizeLibraryFolders } from "./library-folders";
import { MY_STICKERS } from "./sticker-library";
import { normalizeTalksWith } from "./talks-with";
import { normalizeRunCycle } from "./run";
import type {
  Asset,
  CameraKeyframe,
  Clip,
  Interp,
  Project,
  SoundtrackItem,
  Track,
  TransformKeyframe,
  V1Clip,
  V1Project,
  V2Project,
} from "./migrate-types";
import type { MouthSoundTag } from "./types";
import { DEFAULT_TALK_SENSITIVITY } from "./types";

function asInterp(easing: string | undefined): Interp {
  return easing === "snappy" ? "snap" : "smooth";
}

function migrateClip(clip: V1Clip): Clip {
  const transform = clip.transform ?? { x: 640, y: 380, scale: 1, rotation: 0 };
  const keyframes: TransformKeyframe[] = [{ t: 0, transform: cloneTransform(transform), interp: "smooth" }];
  if (clip.tween?.enabled) {
    keyframes.push({
      t: Math.max(1 / 24, clip.duration),
      transform: cloneTransform(clip.tween.end ?? transform),
      interp: asInterp(clip.tween.easing),
    });
  }
  let cameraKeyframes: CameraKeyframe[] | undefined;
  if (clip.camera) {
    cameraKeyframes = [{ t: 0, camera: normalizeCamera(clip.camera), interp: "smooth" }];
    if (clip.tween?.enabled && clip.cameraEnd) {
      cameraKeyframes.push({
        t: Math.max(1 / 24, clip.duration),
        camera: normalizeCamera(clip.cameraEnd),
        interp: asInterp(clip.tween.easing),
      });
    }
  }
  return {
    id: clip.id || uid("clip"),
    name: clip.name || "Clip",
    start: clip.start ?? 0,
    duration: Math.max(1 / 24, clip.duration ?? 1),
    assetId: clip.assetId,
    text: clip.text,
    textStyle: clip.textStyle,
    transform: cloneTransform(transform),
    keyframes,
    cameraKeyframes,
    sfxId: clip.sfxId,
    audioSrc: clip.audioSrc,
    audioOffset: 0,
    transitionOut: "cut",
  };
}

function ensureTracks(tracks: Track[] | undefined): Track[] {
  const next = tracks?.length ? tracks.map((track) => ({ ...track, locked: Boolean(track.locked) })) : defaultTracks();
  const kinds = new Set(next.map((track) => track.kind));
  for (const track of defaultTracks()) {
    if (!kinds.has(track.kind)) next.push(track);
  }
  const voice = next.find((track) => track.kind === "voice");
  if (voice && (voice.name === "Voice" || voice.name === "Voiceover")) voice.name = "Soundtrack";
  return next;
}

function normalizeProjectSounds(project: Project): void {
  for (const track of project.tracks) {
    if (track.kind !== "sfx") continue;
    for (const clip of track.clips) {
      if (!clip.sfxId || clip.sfxId === "custom" || clip.audioSrc) continue;
      const mapped = remapOldSfxId(clip.sfxId);
      if (!mapped) {
        clip.sfxId = undefined;
        continue;
      }
      const sound = librarySound(mapped);
      if (!sound) {
        clip.sfxId = undefined;
        continue;
      }
      clip.sfxId = sound.id;
      clip.audioSrc = soundFileUrl(sound.file);
      clip.audioDuration = sound.duration;
      clip.duration = Math.max(clip.duration, sound.duration);
      if (!clip.name || clip.name === "Whoosh" || clip.name === "Pop" || clip.name === "Sting" || clip.name === "Sparkle") {
        clip.name = sound.name;
      }
    }
  }
}

function normalizeClip(track: Track, clip: Clip): void {
  clip.transitionOut = clip.transitionOut ?? "cut";
  clip.run = normalizeRunCycle(clip.run);
  clip.keyframes = clip.keyframes?.length
    ? clip.keyframes
    : [{ t: 0, transform: cloneTransform(clip.transform), interp: "smooth" }];
  if (track.kind === "camera") {
    if (!clip.cameraKeyframes?.length) {
      clip.cameraKeyframes = [{ t: 0, camera: defaultCamera(), interp: "smooth" }];
    } else {
      clip.cameraKeyframes = clip.cameraKeyframes.map((key) => ({
        ...key,
        camera: normalizeCamera(key.camera),
      }));
    }
  }
}

function asMouthSound(value: unknown): MouthSoundTag {
  if (value === "closed" || value === "oh" || value === "ah" || value === "ee" || value === "auto") return value;
  return "auto";
}

function normalizeAssets(assets: Asset[] | undefined): Asset[] {
  return (assets ?? []).map((asset) => {
    if (!asset.mouthRig?.shapes) return asset;
    return {
      ...asset,
      mouthRig: {
        ...asset.mouthRig,
        shapes: asset.mouthRig.shapes.map((shape) => ({
          ...shape,
          sound: asMouthSound(shape.sound),
          offsetX: Number.isFinite(shape.offsetX) ? shape.offsetX : 0,
          offsetY: Number.isFinite(shape.offsetY) ? shape.offsetY : 0,
          scale: Number.isFinite(shape.scale) && Number(shape.scale) > 0 ? shape.scale : 1,
        })),
      },
    };
  });
}

function toV3(
  project: Omit<Project, "version" | "folderId"> & {
    version?: number;
    folderId?: string | null;
    driveFolderId?: string | null;
    cloudModifiedTime?: string | null;
    cloudUpdatedAt?: number | null;
    cloudAssetHashes?: Record<string, string>;
    deviceName?: string;
  },
): Project {
  const next: Project = {
    version: 3,
    id: project.id || uid("project"),
    title: project.title || "Untitled Story",
    fps: 24,
    aspect: project.aspect === "portrait" ? "portrait" : "landscape",
    width: project.width || 1280,
    height: project.height || 720,
    assets: normalizeAssets(project.assets).map((asset) =>
      asset.kind === "sticker" ? { ...asset, category: asset.category?.trim() || MY_STICKERS } : asset,
    ),
    tracks: ensureTracks(project.tracks),
    soundtrack: project.soundtrack ?? [],
    customSfx: (project.customSfx ?? []).map((item) => ({
      ...item,
      category: item.category?.trim() || MY_SOUNDS,
    })),
    customCategories: project.customCategories ?? [],
    stickerCategories: project.stickerCategories ?? [],
    soundtrackFolders: project.soundtrackFolders ?? [],
    libraryFolders: project.libraryFolders ?? [],
    talkSensitivity: project.talkSensitivity ?? DEFAULT_TALK_SENSITIVITY,
    voiceover: project.voiceover ?? null,
    updatedAt: project.updatedAt || Date.now(),
    folderId: project.folderId ?? null,
    driveFolderId: project.driveFolderId ?? null,
    cloudModifiedTime: project.cloudModifiedTime ?? null,
    cloudUpdatedAt: project.cloudUpdatedAt ?? null,
    cloudAssetHashes: project.cloudAssetHashes,
    deviceName: project.deviceName,
  };
  for (const track of next.tracks) {
    track.locked = Boolean(track.locked);
    for (const clip of track.clips) normalizeClip(track, clip);
  }
  normalizeTalksWith(next);
  normalizeProjectSounds(next);
  normalizeLibraryFolders(next);
  return next;
}

export function migrateProject(raw: unknown): Project | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Partial<Project> & Partial<V1Project> & Partial<V2Project>;
  if (!Array.isArray(data.tracks) || !Array.isArray(data.assets)) return null;

  if (data.version === 3 || data.version === 2) {
    const project = data as V2Project;
    return toV3({
      ...project,
      soundtrack: project.soundtrack ?? [],
      customSfx: (project.customSfx ?? []).map((item) => ({
        ...item,
        category: item.category?.trim() || MY_SOUNDS,
      })),
      customCategories: data.customCategories ?? [],
      stickerCategories: data.stickerCategories ?? [],
      soundtrackFolders: data.soundtrackFolders ?? [],
      libraryFolders: data.libraryFolders ?? [],
      talkSensitivity: project.talkSensitivity ?? DEFAULT_TALK_SENSITIVITY,
      voiceover: project.voiceover ?? null,
      tracks: ensureTracks(project.tracks),
      folderId: project.folderId ?? null,
      driveFolderId: data.driveFolderId ?? null,
      cloudModifiedTime: data.cloudModifiedTime ?? null,
      cloudUpdatedAt: data.cloudUpdatedAt ?? null,
      cloudAssetHashes: data.cloudAssetHashes,
      deviceName: data.deviceName,
    });
  }

  if (data.version !== 1) return null;
  const v1 = data as V1Project;
  const soundtrack: SoundtrackItem[] = [];
  const tracks = ensureTracks(
    v1.tracks.map((track) => ({
      id: track.id || uid("track"),
      name: track.kind === "voice" ? "Soundtrack" : track.name,
      kind: track.kind,
      clips: track.clips.map(migrateClip),
      locked: false,
    })),
  );
  if (v1.voiceover?.src) {
    const item: SoundtrackItem = {
      id: uid("snd"),
      name: v1.voiceover.name || "Voiceover",
      src: v1.voiceover.src,
      duration: v1.voiceover.duration || 1,
      kind: "voice",
    };
    soundtrack.push(item);
    const voice = tracks.find((track) => track.kind === "voice");
    if (voice && voice.clips.length === 0) {
      voice.clips.push(
        makeClip({
          name: item.name,
          start: 0,
          duration: item.duration,
          audioSrc: item.src,
          audioDuration: item.duration,
          soundtrackId: item.id,
          transform: { x: 0, y: 0, scale: 1, rotation: 0 },
        }),
      );
    }
  }
  return toV3({
    id: v1.id || uid("project"),
    title: v1.title || "Untitled Story",
    fps: 24,
    aspect: v1.aspect === "portrait" ? "portrait" : "landscape",
    width: v1.width || 1280,
    height: v1.height || 720,
    assets: (v1.assets as Asset[]) ?? [],
    tracks,
    soundtrack,
    customSfx: [],
    talkSensitivity: DEFAULT_TALK_SENSITIVITY,
    voiceover: v1.voiceover ?? null,
    updatedAt: v1.updatedAt || Date.now(),
    folderId: null,
  });
}

