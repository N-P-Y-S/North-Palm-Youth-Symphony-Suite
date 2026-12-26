export type Aspect = "landscape" | "portrait";
export type Interp = "smooth" | "snap";
export type AssetKind = "pose" | "prop" | "photo" | "mouth";
export type TrackKind = "voice" | "character" | "prop" | "text" | "camera" | "sfx";
export type TextStyle = "comic" | "speech" | "thought";
export type SfxId =
  | "pop"
  | "click"
  | "whoosh"
  | "boing"
  | "typing"
  | "thud"
  | "sparkle"
  | "sting"
  | "splash"
  | "custom";

export interface Transform {
  x: number;
  y: number;
  scale: number;
  rotation: number;
}

export interface CameraState {
  zoom: number;
  panX: number;
  panY: number;
}

export interface TransformKeyframe {
  t: number;
  transform: Transform;
  interp: Interp;
}

export interface CameraKeyframe {
  t: number;
  camera: CameraState;
  interp: Interp;
}

export interface MouthRegion {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface MouthShape {
  id: string;
  name: string;
  src: string;
}

export interface MouthRig {
  region: MouthRegion;
  bodySrc: string;
  shapes: MouthShape[];
}

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  src: string;
  frames?: string[];
  mouthRig?: MouthRig;
}

export interface CustomSfx {
  id: string;
  name: string;
  src: string;
  duration: number;
}

export interface SoundtrackItem {
  id: string;
  name: string;
  src: string;
  duration: number;
  kind: "voice" | "music";
}

export interface Clip {
  id: string;
  name: string;
  start: number;
  duration: number;
  assetId?: string;
  text?: string;
  textStyle?: TextStyle;
  transform: Transform;
  keyframes: TransformKeyframe[];
  cameraKeyframes?: CameraKeyframe[];
  sfxId?: SfxId;
  audioSrc?: string;
  audioOffset?: number;
  audioDuration?: number;
  soundtrackId?: string;
  customSfxId?: string;
}

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  clips: Clip[];
}

export interface Voiceover {
  name: string;
  src: string;
  duration: number;
}

export interface Project {
  version: 2;
  id: string;
  title: string;
  fps: 24;
  aspect: Aspect;
  width: number;
  height: number;
  assets: Asset[];
  tracks: Track[];
  soundtrack: SoundtrackItem[];
  customSfx: CustomSfx[];
  talkSensitivity: number;
  voiceover: Voiceover | null;
  updatedAt: number;
}

export interface HitClip {
  track: Track;
  clip: Clip;
}

export const FPS = 24;
export const LANDSCAPE = { width: 1280, height: 720 } as const;
export const PORTRAIT = { width: 720, height: 1280 } as const;
export const DEFAULT_TALK_SENSITIVITY = 0.045;
export const LABEL_W = 148;
export const HEADER_H = 30;
export const ROW_H = 38;
export const HANDLE_W = 18;
export const PLAYHEAD_GRAB = 16;
