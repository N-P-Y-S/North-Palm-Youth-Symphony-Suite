import { CLOUD_FORMAT } from "./cloud-config";
import { bytesToDataUrl, extensionForMime, parseDataUrl, sha256Hex } from "./cloud-hash";
import { cloneProject } from "./project";
import { normalizeTalksWith } from "./talks-with";
import type { Project } from "./types";
import { APP_VERSION } from "./types";

export const CLOUD_ASSET_PREFIX = "cloud-asset:";

export interface PackedAsset {
  key: string;
  filename: string;
  mime: string;
  bytes: Uint8Array;
  hash: string;
}

export interface CloudAssetIndexEntry {
  key: string;
  filename: string;
  mime: string;
  hash: string;
}

export interface CloudProjectFile {
  format: typeof CLOUD_FORMAT;
  version: number;
  appVersion: string;
  updatedAt: number;
  deviceName: string;
  title: string;
  projectId: string;
  assets: CloudAssetIndexEntry[];
  project: Project;
}

interface MediaSlot {
  key: string;
  kind: "image" | "audio";
  get: () => string | undefined;
  set: (value: string) => void;
}

function collectSlots(project: Project): MediaSlot[] {
  const slots: MediaSlot[] = [];
  for (const asset of project.assets) {
    slots.push({
      key: `asset-${asset.id}`,
      kind: "image",
      get: () => asset.src,
      set: (value) => {
        asset.src = value;
      },
    });
    asset.frames?.forEach((_, index) => {
      slots.push({
        key: `asset-${asset.id}-frame-${index}`,
        kind: "image",
        get: () => asset.frames?.[index],
        set: (value) => {
          if (asset.frames) asset.frames[index] = value;
        },
      });
    });
    if (asset.mouthRig) {
      slots.push({
        key: `asset-${asset.id}-body`,
        kind: "image",
        get: () => asset.mouthRig?.bodySrc,
        set: (value) => {
          if (asset.mouthRig) asset.mouthRig.bodySrc = value;
        },
      });
      for (const shape of asset.mouthRig.shapes) {
        slots.push({
          key: `mouth-${shape.id}`,
          kind: "image",
          get: () => shape.src,
          set: (value) => {
            shape.src = value;
          },
        });
      }
    }
  }
  for (const item of project.soundtrack) {
    slots.push({
      key: `audio-${item.id}`,
      kind: "audio",
      get: () => item.src,
      set: (value) => {
        item.src = value;
      },
    });
  }
  for (const item of project.customSfx) {
    slots.push({
      key: `sfx-${item.id}`,
      kind: "audio",
      get: () => item.src,
      set: (value) => {
        item.src = value;
      },
    });
  }
  if (project.voiceover) {
    slots.push({
      key: "voiceover",
      kind: "audio",
      get: () => project.voiceover?.src,
      set: (value) => {
        if (project.voiceover) project.voiceover.src = value;
      },
    });
  }
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      if (clip.audioSrc) {
        slots.push({
          key: `clip-audio-${clip.id}`,
          kind: "audio",
          get: () => clip.audioSrc,
          set: (value) => {
            clip.audioSrc = value;
          },
        });
      }
      clip.run?.poses.forEach((_, index) => {
        slots.push({
          key: `run-${clip.id}-pose-${index}`,
          kind: "image",
          get: () => clip.run?.poses[index]?.src,
          set: (value) => {
            if (clip.run?.poses[index]) clip.run.poses[index]!.src = value;
          },
        });
      });
    }
  }
  return slots;
}

export async function packProjectForCloud(project: Project, deviceName: string): Promise<{
  file: CloudProjectFile;
  assets: PackedAsset[];
  json: string;
}> {
  const packedProject = cloneProject(project);
  const slots = collectSlots(packedProject);
  const assets: PackedAsset[] = [];
  const seen = new Map<string, PackedAsset>();

  for (const slot of slots) {
    const src = slot.get();
    if (!src) continue;
    if (src.startsWith(CLOUD_ASSET_PREFIX)) continue;
    const parsed = parseDataUrl(src);
    if (!parsed) continue;
    const hash = await sha256Hex(parsed.bytes);
    const existing = seen.get(hash);
    if (existing) {
      slot.set(`${CLOUD_ASSET_PREFIX}${existing.filename}`);
      continue;
    }
    const ext = extensionForMime(parsed.mime, slot.kind === "audio" ? "bin" : "png");
    const filename = `${slot.key}.${ext}`;
    const packed: PackedAsset = { key: slot.key, filename, mime: parsed.mime, bytes: parsed.bytes, hash };
    seen.set(hash, packed);
    assets.push(packed);
    slot.set(`${CLOUD_ASSET_PREFIX}${filename}`);
  }

  packedProject.deviceName = deviceName;
  const file: CloudProjectFile = {
    format: CLOUD_FORMAT,
    version: packedProject.version,
    appVersion: APP_VERSION,
    updatedAt: packedProject.updatedAt,
    deviceName,
    title: packedProject.title,
    projectId: packedProject.id,
    assets: assets.map((asset) => ({ key: asset.key, filename: asset.filename, mime: asset.mime, hash: asset.hash })),
    project: packedProject,
  };
  return { file, assets, json: JSON.stringify(file) };
}

export function isCloudProjectFile(raw: unknown): raw is CloudProjectFile {
  if (!raw || typeof raw !== "object") return false;
  const data = raw as Partial<CloudProjectFile>;
  return data.format === CLOUD_FORMAT && Boolean(data.project);
}

export function unpackProjectFromCloud(
  file: CloudProjectFile,
  blobs: Map<string, { mime: string; bytes: Uint8Array }>,
): Project {
  const project = cloneProject(file.project);
  normalizeTalksWith(project);
  const slots = collectSlots(project);
  for (const slot of slots) {
    const src = slot.get();
    if (!src?.startsWith(CLOUD_ASSET_PREFIX)) continue;
    const filename = src.slice(CLOUD_ASSET_PREFIX.length);
    const blob = blobs.get(filename);
    if (!blob) continue;
    slot.set(bytesToDataUrl(blob.bytes, blob.mime));
  }
  project.driveFolderId = project.driveFolderId ?? null;
  return project;
}

export function assetsNeedingUpload(assets: PackedAsset[], previousHashes: Record<string, string> | undefined, remoteNames: Set<string>): PackedAsset[] {
  return assets.filter((asset) => {
    if (!remoteNames.has(asset.filename)) return true;
    return previousHashes?.[asset.filename] !== asset.hash;
  });
}
