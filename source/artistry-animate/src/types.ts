export type Aspect = "landscape" | "portrait";
export type Interp = "smooth" | "snap";
export type AssetKind = "pose" | "prop" | "photo" | "mouth" | "sticker";
export type RunSpeed = "frantic" | "fast" | "jog";
export type TrackKind = "voice" | "character" | "prop" | "text" | "camera" | "sfx";
export type TextStyle = "comic" | "speech" | "thought";
export type TransitionKind = "cut" | "fade" | "dissolve";
export type SfxId = string;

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
  rotation: number;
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

export type MouthSoundTag = "auto" | "closed" | "oh" | "ah" | "ee";

export interface MouthShape {
  id: string;
  name: string;
  src: string;
  sound?: MouthSoundTag;
  offsetX?: number;
  offsetY?: number;
  scale?: number;
  rotation?: number;
}

export interface MouthRig {
  region: MouthRegion;
  bodySrc: string;
  bodyFrames?: string[];
  shapes: MouthShape[];
}

export interface RunPose {
  id: string;
  src: string;
}

export interface RunCycle {
  enabled: boolean;
  speed: RunSpeed;
  bounce: boolean;
  poses: RunPose[];
  endTransform?: Transform;
}

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  src: string;
  category?: string;
  frames?: string[];
  frameFps?: number;
  animated?: boolean;
  source?: string;
  license?: string;
  originalName?: string;
  wiggleStrength?: number;
  mouthRig?: MouthRig;
}

export interface CustomSfx {
  id: string;
  name: string;
  src: string;
  duration: number;
  category?: string;
}

export interface SoundtrackItem {
  id: string;
  name: string;
  src: string;
  duration: number;
  kind: "voice" | "music";
  folder?: string;
}

export interface VolumeKeyframe {
  t: number;
  volume: number;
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
  volumeKeys?: VolumeKeyframe[];
  transitionOut?: TransitionKind;
  run?: RunCycle;
}

export interface Track {
  id: string;
  name: string;
  kind: TrackKind;
  clips: Clip[];
  locked?: boolean;
  /** Character tracks only. "all", "none", or a voice track id. Missing means "all". */
  talksWith?: string;
}

export interface Voiceover {
  name: string;
  src: string;
  duration: number;
}

export interface Project {
  version: 3;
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
  customCategories?: string[];
  stickerCategories?: string[];
  soundtrackFolders?: string[];
  libraryFolders?: string[];
  talkSensitivity: number;
  voiceover: Voiceover | null;
  updatedAt: number;
  folderId: string | null;
  driveFolderId?: string | null;
  cloudModifiedTime?: string | null;
  cloudUpdatedAt?: number | null;
  cloudAssetHashes?: Record<string, string>;
  deviceName?: string;
}

export interface Folder {
  id: string;
  name: string;
  createdAt: number;
}

export interface ProjectSummary {
  id: string;
  title: string;
  folderId: string | null;
  aspect: Aspect;
  updatedAt: number;
  thumbnail?: string;
}

export interface HitClip {
  track: Track;
  clip: Clip;
}

export const FPS = 24;
export const LANDSCAPE = { width: 1280, height: 720 } as const;
export const PORTRAIT = { width: 720, height: 1280 } as const;
export const DEFAULT_TALK_SENSITIVITY = 0.045;
export const LABEL_W = 176;
export const HEADER_H = 30;
export const ROW_H = 40;
export const HANDLE_W = 22;
export const PLAYHEAD_GRAB = 16;
export const CAM_ZOOM_MIN = 0.25;
export const CAM_ZOOM_MAX = 12;
export const MAX_TRACKS_PER_KIND = 5;
export const SNAP_PX = 9;
export const TRANSITION_SEC = 0.4;
export const HISTORY_LIMIT = 32;
// Bump by one on every published update (v1.14, v1.15, ...). Stay below 2.0 until Victor says otherwise.
export const APP_VERSION = "v1.15";
export const RUN_POSE_MIN = 2;
export const RUN_POSE_MAX = 6;
export const RUN_SPEED_FRAMES: Record<RunSpeed, number> = {
  frantic: 1,
  fast: 2,
  jog: 4,
};
export const MOUTH_SOUND_OPTIONS: { value: MouthSoundTag; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "closed", label: "Closed" },
  { value: "oh", label: "Oh (O)" },
  { value: "ah", label: "Ah (Open)" },
  { value: "ee", label: "Ee (Wide)" },
];
