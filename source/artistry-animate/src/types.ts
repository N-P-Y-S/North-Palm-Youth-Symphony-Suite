export type Aspect = "landscape" | "portrait";
export type EasingName = "smooth" | "snappy" | "steady";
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

export interface Tween {
  enabled: boolean;
  end: Transform;
  easing: EasingName;
}

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  src: string;
  frames?: string[];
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
  tween: Tween;
  sfxId?: SfxId;
  audioSrc?: string;
  camera?: CameraState;
  cameraEnd?: CameraState;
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
  version: 1;
  id: string;
  title: string;
  fps: 24;
  aspect: Aspect;
  width: number;
  height: number;
  assets: Asset[];
  tracks: Track[];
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
