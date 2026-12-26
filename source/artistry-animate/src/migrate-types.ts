import type {
  Asset,
  CameraKeyframe,
  CameraState,
  Clip,
  Interp,
  Project,
  SfxId,
  SoundtrackItem,
  TextStyle,
  Track,
  Transform,
  TransformKeyframe,
  Voiceover,
} from "./types";

export type {
  Asset,
  CameraKeyframe,
  CameraState,
  Clip,
  Interp,
  Project,
  SoundtrackItem,
  Track,
  Transform,
  TransformKeyframe,
};

export interface TweenLike {
  enabled: boolean;
  end: Transform;
  easing: "smooth" | "snappy" | "steady";
}

export interface V1Clip {
  id: string;
  name: string;
  start: number;
  duration: number;
  assetId?: string;
  text?: string;
  textStyle?: TextStyle;
  transform: Transform;
  tween?: TweenLike;
  sfxId?: SfxId;
  audioSrc?: string;
  camera?: CameraState;
  cameraEnd?: CameraState;
}

export interface V1Track {
  id: string;
  name: string;
  kind: Track["kind"];
  clips: V1Clip[];
}

export interface V1Project {
  version: 1;
  id: string;
  title: string;
  fps: 24;
  aspect: "landscape" | "portrait";
  width: number;
  height: number;
  assets: Asset[];
  tracks: V1Track[];
  voiceover: Voiceover | null;
  updatedAt: number;
}

export interface V2CameraState {
  zoom: number;
  panX: number;
  panY: number;
  rotation?: number;
}

export interface V2Project {
  version: 2;
  id: string;
  title: string;
  fps: 24;
  aspect: "landscape" | "portrait";
  width: number;
  height: number;
  assets: Asset[];
  tracks: Track[];
  soundtrack: SoundtrackItem[];
  customSfx: Project["customSfx"];
  talkSensitivity: number;
  voiceover: Voiceover | null;
  updatedAt: number;
  folderId?: string | null;
}
