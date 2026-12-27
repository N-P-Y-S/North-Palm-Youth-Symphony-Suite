import { makeSampleTalkTrack } from "./audio";
import { uid } from "./ids";
import { cloneTransform, defaultCamera } from "./keyframes";
import { librarySound, soundFileUrl } from "./sound-library";
import { normalizeLibraryFolders } from "./library-folders";
import { createStarterLibrary, findAsset } from "./stick";
import type { Aspect, CameraKeyframe, Clip, Interp, Project, Track, TrackKind, Transform, TransformKeyframe } from "./types";
import { DEFAULT_TALK_SENSITIVITY, LANDSCAPE, MAX_TRACKS_PER_KIND, PORTRAIT } from "./types";

export function defaultTransform(project: Pick<Project, "width" | "height">, extras: Partial<Transform> = {}): Transform {
  return {
    x: extras.x ?? project.width / 2,
    y: extras.y ?? project.height / 2 + 20,
    scale: extras.scale ?? 1,
    rotation: extras.rotation ?? 0,
  };
}

export function makeClip(partial: Partial<Clip> & Pick<Clip, "name" | "start" | "duration">): Clip {
  const transform = partial.transform ?? { x: 640, y: 380, scale: 1, rotation: 0 };
  const keyframes = partial.keyframes?.length
    ? partial.keyframes
    : [{ t: 0, transform: cloneTransform(transform), interp: "smooth" as Interp }];
  return {
    id: partial.id ?? uid("clip"),
    name: partial.name,
    start: partial.start,
    duration: partial.duration,
    assetId: partial.assetId,
    text: partial.text,
    textStyle: partial.textStyle,
    transform,
    keyframes,
    cameraKeyframes: partial.cameraKeyframes,
    sfxId: partial.sfxId,
    audioSrc: partial.audioSrc,
    audioOffset: partial.audioOffset ?? 0,
    audioDuration: partial.audioDuration,
    soundtrackId: partial.soundtrackId,
    customSfxId: partial.customSfxId,
    transitionOut: partial.transitionOut ?? "cut",
    run: partial.run,
  };
}

const TRACK_LABELS: Record<TrackKind, string> = {
  voice: "Soundtrack",
  character: "Character",
  prop: "Props & Photos",
  text: "Pop-In Text",
  camera: "Camera",
  sfx: "Sound Effects",
};

export function trackLabel(kind: TrackKind): string {
  return TRACK_LABELS[kind];
}

export function tracksOfKind(project: Project, kind: TrackKind): Track[] {
  return project.tracks.filter((track) => track.kind === kind);
}

export function firstTrack(project: Project, kind: TrackKind): Track | undefined {
  return project.tracks.find((track) => track.kind === kind);
}

export function makeTrack(kind: TrackKind, index: number): Track {
  const base = TRACK_LABELS[kind];
  return {
    id: uid("track"),
    name: index <= 1 ? base : `${base} ${index}`,
    kind,
    clips: [],
    locked: false,
    talksWith: kind === "character" ? "all" : undefined,
  };
}

export function defaultTracks(): Track[] {
  return [
    makeTrack("voice", 1),
    makeTrack("character", 1),
    makeTrack("prop", 1),
    makeTrack("text", 1),
    makeTrack("camera", 1),
    makeTrack("sfx", 1),
  ];
}

export function canAddTrack(project: Project, kind: TrackKind): boolean {
  if (kind === "camera") return false;
  return tracksOfKind(project, kind).length < MAX_TRACKS_PER_KIND;
}

export function createEmptyProject(title: string, aspect: Aspect, folderId: string | null = null): Project {
  const size = aspect === "portrait" ? PORTRAIT : LANDSCAPE;
  const project: Project = {
    version: 3,
    id: uid("project"),
    title: title.trim() || "Untitled Story",
    fps: 24,
    aspect,
    width: size.width,
    height: size.height,
    assets: createStarterLibrary(false),
    tracks: defaultTracks(),
    soundtrack: [],
    customSfx: [],
    talkSensitivity: DEFAULT_TALK_SENSITIVITY,
    voiceover: null,
    updatedAt: Date.now(),
    folderId,
    libraryFolders: [],
  };
  normalizeLibraryFolders(project);
  return project;
}

function keys(points: { t: number; transform: Transform; interp?: Interp }[]): TransformKeyframe[] {
  return points.map((point) => ({
    t: point.t,
    transform: cloneTransform(point.transform),
    interp: point.interp ?? "smooth",
  }));
}

function camKeys(points: { t: number; zoom: number; panX: number; panY: number; rotation?: number; interp?: Interp }[]): CameraKeyframe[] {
  return points.map((point) => ({
    t: point.t,
    camera: { zoom: point.zoom, panX: point.panX, panY: point.panY, rotation: point.rotation ?? 0 },
    interp: point.interp ?? "smooth",
  }));
}

export function createSampleProject(): Project {
  const project = createEmptyProject("Talking Camera Sample", "landscape");
  const talk = makeSampleTalkTrack(10);
  const soundtrackId = uid("snd");
  project.soundtrack.push({
    id: soundtrackId,
    name: "Sample voice pattern",
    src: talk.src,
    duration: talk.duration,
    kind: "voice",
  });
  project.voiceover = { name: "Sample voice pattern", src: talk.src, duration: talk.duration };

  const neutral = findAsset(project.assets, "Neutral");
  const shocked = findAsset(project.assets, "Arms Up / Shocked");
  const sweat = findAsset(project.assets, "Sweat Drop");
  const sparkle = findAsset(project.assets, "Sparkle");
  const voice = firstTrack(project, "voice")!;
  const character = firstTrack(project, "character")!;
  const props = firstTrack(project, "prop")!;
  const text = firstTrack(project, "text")!;
  const camera = firstTrack(project, "camera")!;
  const sfx = firstTrack(project, "sfx")!;

  voice.clips.push(
    makeClip({
      name: "Sample voice pattern",
      start: 0,
      duration: talk.duration,
      audioSrc: talk.src,
      audioDuration: talk.duration,
      soundtrackId,
      transform: defaultTransform(project),
    }),
  );

  const stand = defaultTransform(project, { x: 640, y: 430, scale: 1 });
  character.clips.push(
    makeClip({
      name: "Talking",
      start: 0,
      duration: 5.4,
      assetId: neutral.id,
      transform: stand,
      keyframes: keys([
        { t: 0, transform: defaultTransform(project, { x: 280, y: 430, scale: 0.92 }) },
        { t: 1.4, transform: stand },
      ]),
    }),
    makeClip({
      name: "Shocked",
      start: 5.4,
      duration: 1.1,
      assetId: shocked.id,
      transform: stand,
    }),
    makeClip({
      name: "Talking again",
      start: 6.5,
      duration: 3.5,
      assetId: neutral.id,
      transform: stand,
    }),
  );

  props.clips.push(
    makeClip({
      name: "Sweat Drop",
      start: 3.2,
      duration: 2.1,
      assetId: sweat.id,
      transform: defaultTransform(project, { x: 760, y: 250, scale: 0.55 }),
      keyframes: keys([
        { t: 0, transform: defaultTransform(project, { x: 760, y: 250, scale: 0.55 }) },
        { t: 0.8, transform: defaultTransform(project, { x: 790, y: 190, scale: 0.85 }) },
        { t: 2.1, transform: defaultTransform(project, { x: 820, y: 150, scale: 1.15 }) },
      ]),
    }),
    makeClip({
      name: "Sparkle",
      start: 8.3,
      duration: 1.5,
      assetId: sparkle.id,
      transform: defaultTransform(project, { x: 860, y: 170, scale: 0.8 }),
      keyframes: keys([
        { t: 0, transform: defaultTransform(project, { x: 820, y: 190, scale: 0.7 }) },
        { t: 1.5, transform: defaultTransform(project, { x: 880, y: 140, scale: 1.1, rotation: 18 }) },
      ]),
    }),
  );

  text.clips.push(
    makeClip({
      name: "Hello text",
      start: 0.3,
      duration: 1.4,
      text: "HI!",
      textStyle: "speech",
      transform: defaultTransform(project, { x: 980, y: 180, scale: 1 }),
    }),
    makeClip({
      name: "Wait text",
      start: 5.4,
      duration: 1.1,
      text: "WAIT—",
      textStyle: "comic",
      transform: defaultTransform(project, { x: 980, y: 160, scale: 1 }),
    }),
  );

  camera.clips.push(
    makeClip({
      name: "Camera demo",
      start: 0,
      duration: 10,
      transform: defaultTransform(project),
      cameraKeyframes: camKeys([
        { t: 0, zoom: 1, panX: 0, panY: 0, interp: "snap" },
        { t: 5.4, zoom: 1, panX: 0, panY: 0, interp: "snap" },
        { t: 5.45, zoom: 2.15, panX: 0, panY: 150, interp: "snap" },
        { t: 6.15, zoom: 2.15, panX: 0, panY: 150, interp: "snap" },
        { t: 6.2, zoom: 1, panX: 0, panY: 0, interp: "smooth" },
        { t: 7.1, zoom: 1, panX: 0, panY: 0, interp: "smooth" },
        { t: 8.3, zoom: 2.05, panX: 0, panY: 145, interp: "smooth" },
        { t: 9.6, zoom: 1, panX: 0, panY: 0, interp: "smooth" },
      ]),
    }),
  );

  const sampleSounds = [
    { id: "comical-whoosh", start: 0.05 },
    { id: "cork-pop", start: 1.5 },
    { id: "ba-dum-tss", start: 5.4 },
    { id: "bell-ding", start: 8.3 },
  ];
  for (const item of sampleSounds) {
    const sound = librarySound(item.id);
    if (!sound) continue;
    sfx.clips.push(
      makeClip({
        name: sound.name,
        start: item.start,
        duration: sound.duration,
        sfxId: sound.id,
        audioSrc: soundFileUrl(sound.file),
        audioDuration: sound.duration,
        transform: defaultTransform(project),
      }),
    );
  }

  return project;
}

export function cloneProject(project: Project): Project {
  return structuredClone(project);
}

export function duplicateProject(project: Project, title?: string): Project {
  const copy = cloneProject(project);
  copy.id = uid("project");
  copy.title = title ?? `${project.title} copy`;
  copy.updatedAt = Date.now();
  copy.driveFolderId = null;
  copy.cloudModifiedTime = null;
  copy.cloudUpdatedAt = null;
  copy.cloudAssetHashes = undefined;
  return copy;
}

export { defaultCamera };
