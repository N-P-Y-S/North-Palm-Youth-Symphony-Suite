import { uid } from "./ids";
import { createStarterLibrary, findAsset } from "./stick";
import type { Aspect, Clip, Project, Track, Transform } from "./types";
import { LANDSCAPE, PORTRAIT } from "./types";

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
  return {
    id: partial.id ?? uid("clip"),
    name: partial.name,
    start: partial.start,
    duration: partial.duration,
    assetId: partial.assetId,
    text: partial.text,
    textStyle: partial.textStyle,
    transform,
    tween: partial.tween ?? {
      enabled: false,
      end: { ...transform },
      easing: "smooth",
    },
    sfxId: partial.sfxId,
    audioSrc: partial.audioSrc,
    camera: partial.camera,
    cameraEnd: partial.cameraEnd,
  };
}

export function defaultTracks(): Track[] {
  return [
    { id: uid("track"), name: "Voiceover", kind: "voice", clips: [] },
    { id: uid("track"), name: "Character", kind: "character", clips: [] },
    { id: uid("track"), name: "Props & Photos", kind: "prop", clips: [] },
    { id: uid("track"), name: "Pop-In Text", kind: "text", clips: [] },
    { id: uid("track"), name: "Camera", kind: "camera", clips: [] },
    { id: uid("track"), name: "Sound Effects", kind: "sfx", clips: [] },
  ];
}

export function createEmptyProject(title: string, aspect: Aspect): Project {
  const size = aspect === "portrait" ? PORTRAIT : LANDSCAPE;
  return {
    version: 1,
    id: uid("project"),
    title: title.trim() || "Untitled Story",
    fps: 24,
    aspect,
    width: size.width,
    height: size.height,
    assets: createStarterLibrary(false),
    tracks: defaultTracks(),
    voiceover: null,
    updatedAt: Date.now(),
  };
}

export function createSampleProject(): Project {
  const project = createEmptyProject("Ice Cream Sandwich Sample", "landscape");
  const neutral = findAsset(project.assets, "Neutral");
  const talking = findAsset(project.assets, "Talking");
  const shocked = findAsset(project.assets, "Arms Up / Shocked");
  const shrug = findAsset(project.assets, "Shrugging");
  const sweat = findAsset(project.assets, "Sweat Drop");
  const sparkle = findAsset(project.assets, "Sparkle");
  const character = project.tracks.find((track) => track.kind === "character")!;
  const props = project.tracks.find((track) => track.kind === "prop")!;
  const text = project.tracks.find((track) => track.kind === "text")!;
  const camera = project.tracks.find((track) => track.kind === "camera")!;
  const sfx = project.tracks.find((track) => track.kind === "sfx")!;

  character.clips.push(
    makeClip({
      name: "Walk in",
      start: 0,
      duration: 1.6,
      assetId: talking.id,
      transform: defaultTransform(project, { x: 220, y: 430, scale: 0.92 }),
      tween: {
        enabled: true,
        easing: "smooth",
        end: defaultTransform(project, { x: 640, y: 430, scale: 1 }),
      },
    }),
    makeClip({
      name: "Talking",
      start: 1.6,
      duration: 1.5,
      assetId: talking.id,
      transform: defaultTransform(project, { x: 640, y: 430 }),
    }),
    makeClip({
      name: "Shocked",
      start: 3.1,
      duration: 1.3,
      assetId: shocked.id,
      transform: defaultTransform(project, { x: 640, y: 430 }),
    }),
    makeClip({
      name: "Shrug",
      start: 4.4,
      duration: 1.4,
      assetId: shrug.id,
      transform: defaultTransform(project, { x: 640, y: 430 }),
    }),
    makeClip({
      name: "Neutral",
      start: 5.8,
      duration: 2.2,
      assetId: neutral.id,
      transform: defaultTransform(project, { x: 640, y: 430 }),
    }),
  );

  props.clips.push(
    makeClip({
      name: "Sweat Drop",
      start: 3.15,
      duration: 1.1,
      assetId: sweat.id,
      transform: defaultTransform(project, { x: 760, y: 210, scale: 0.7 }),
    }),
    makeClip({
      name: "Sparkle",
      start: 5.9,
      duration: 1.4,
      assetId: sparkle.id,
      transform: defaultTransform(project, { x: 820, y: 180, scale: 0.8 }),
      tween: {
        enabled: true,
        easing: "snappy",
        end: defaultTransform(project, { x: 860, y: 140, scale: 1.05, rotation: 18 }),
      },
    }),
  );

  text.clips.push(
    makeClip({
      name: "Wait text",
      start: 3.1,
      duration: 1.2,
      text: "WAIT—",
      textStyle: "comic",
      transform: defaultTransform(project, { x: 980, y: 160, scale: 1 }),
    }),
    makeClip({
      name: "Ta-da text",
      start: 5.85,
      duration: 1.8,
      text: "TA-DA!",
      textStyle: "speech",
      transform: defaultTransform(project, { x: 980, y: 250, scale: 1 }),
    }),
  );

  camera.clips.push(
    makeClip({
      name: "Punch-in",
      start: 3.1,
      duration: 1.3,
      camera: { zoom: 1, panX: 0, panY: 0 },
      cameraEnd: { zoom: 1.55, panX: 0, panY: 80 },
      tween: {
        enabled: true,
        easing: "snappy",
        end: defaultTransform(project),
      },
      transform: defaultTransform(project),
    }),
    makeClip({
      name: "Wide again",
      start: 4.4,
      duration: 0.5,
      camera: { zoom: 1, panX: 0, panY: 0 },
      transform: defaultTransform(project),
    }),
  );

  sfx.clips.push(
    makeClip({ name: "Whoosh", start: 0.05, duration: 0.4, sfxId: "whoosh", transform: defaultTransform(project) }),
    makeClip({ name: "Pop", start: 1.6, duration: 0.2, sfxId: "pop", transform: defaultTransform(project) }),
    makeClip({ name: "Sting", start: 3.1, duration: 0.7, sfxId: "sting", transform: defaultTransform(project) }),
    makeClip({ name: "Boing", start: 4.4, duration: 0.4, sfxId: "boing", transform: defaultTransform(project) }),
    makeClip({ name: "Sparkle", start: 5.9, duration: 0.5, sfxId: "sparkle", transform: defaultTransform(project) }),
  );

  return project;
}

export function cloneProject(project: Project): Project {
  return structuredClone(project);
}
