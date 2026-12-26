import {
  CLOUD_ASSETS_FOLDER,
  CLOUD_PROJECT_FILE,
  CLOUD_THUMB_FILE,
  DRIVE_ROOT_FOLDER_NAME,
} from "./cloud-config";
import { conflictPromptText, getDeviceName } from "./cloud-device";
import { DriveClient, FOLDER_MIME, type DriveFile } from "./cloud-drive";
import { safeDriveName } from "./cloud-hash";
import {
  assetsNeedingUpload,
  isCloudProjectFile,
  packProjectForCloud,
  unpackProjectFromCloud,
  type CloudProjectFile,
} from "./cloud-pack";
import { cloneProject } from "./project";
import type { Project } from "./types";

export interface CloudProjectSummary {
  folderId: string;
  projectId: string;
  title: string;
  updatedAt: number;
  deviceName: string;
  modifiedTime: string;
  thumbnailDataUrl?: string;
}

export interface CloudConflict {
  folderId: string;
  deviceName: string;
  updatedAt: number;
  modifiedTime: string;
  message: string;
}

export type CloudSaveResult =
  | { status: "saved"; project: Project; uploadedAssets: string[]; skippedAssets: string[] }
  | { status: "conflict"; conflict: CloudConflict };

export interface CloudSyncOptions {
  drive: DriveClient;
  deviceName?: string;
}

export function remoteIsNewer(
  local: Pick<Project, "cloudModifiedTime" | "cloudUpdatedAt">,
  remoteModifiedTime: string | undefined,
  remoteUpdatedAt: number | undefined,
): boolean {
  if (!local.cloudModifiedTime && local.cloudUpdatedAt == null) return false;
  if (remoteModifiedTime && local.cloudModifiedTime && remoteModifiedTime !== local.cloudModifiedTime) {
    const remoteMs = Date.parse(remoteModifiedTime);
    const localMs = Date.parse(local.cloudModifiedTime);
    if (Number.isFinite(remoteMs) && Number.isFinite(localMs) && remoteMs > localMs) return true;
  }
  if (remoteUpdatedAt != null && local.cloudUpdatedAt != null && remoteUpdatedAt > local.cloudUpdatedAt) return true;
  return false;
}

export class CloudSync {
  private readonly drive: DriveClient;
  private readonly deviceName: string;
  private rootFolderId: string | null = null;

  constructor(options: CloudSyncOptions) {
    this.drive = options.drive;
    this.deviceName = options.deviceName ?? getDeviceName();
  }

  async ensureRootFolder(): Promise<DriveFile> {
    if (this.rootFolderId) {
      const existing = await this.drive.getFile(this.rootFolderId);
      if (existing) return existing;
    }
    const folder = await this.drive.findOrCreateFolder(DRIVE_ROOT_FOLDER_NAME);
    this.rootFolderId = folder.id;
    return folder;
  }

  async ensureProjectFolder(project: Project): Promise<DriveFile> {
    const root = await this.ensureRootFolder();
    const title = safeDriveName(project.title);
    if (project.driveFolderId) {
      const existing = await this.drive.getFile(project.driveFolderId);
      if (existing) {
        if (existing.name !== title) await this.drive.renameFile(existing.id, title);
        return existing;
      }
    }
    const found = await this.drive.findChild(root.id, title, FOLDER_MIME);
    if (found && !project.driveFolderId) {
      const jsonFile = await this.drive.findChild(found.id, CLOUD_PROJECT_FILE);
      if (jsonFile) {
        try {
          const parsed = JSON.parse(await this.drive.downloadText(jsonFile.id)) as CloudProjectFile;
          if (parsed.projectId && parsed.projectId !== project.id) {
            return this.drive.createFolder(`${title} (${project.id.slice(-4)})`, root.id);
          }
        } catch {
          /* use the existing folder */
        }
      }
      return found;
    }
    return this.drive.createFolder(title, root.id);
  }

  async readRemoteMeta(folderId: string): Promise<{ file: DriveFile; cloud: CloudProjectFile } | null> {
    const jsonFile = await this.drive.findChild(folderId, CLOUD_PROJECT_FILE);
    if (!jsonFile) return null;
    const parsed = JSON.parse(await this.drive.downloadText(jsonFile.id)) as unknown;
    if (!isCloudProjectFile(parsed)) return null;
    return { file: jsonFile, cloud: parsed };
  }

  async detectConflict(project: Project): Promise<CloudConflict | null> {
    if (!project.driveFolderId) return null;
    const remote = await this.readRemoteMeta(project.driveFolderId);
    if (!remote) return null;
    if (!remoteIsNewer(project, remote.file.modifiedTime, remote.cloud.updatedAt)) return null;
    const deviceName = remote.cloud.deviceName || "other device";
    const updatedAt = remote.cloud.updatedAt || Date.parse(remote.file.modifiedTime || "") || Date.now();
    return {
      folderId: project.driveFolderId,
      deviceName,
      updatedAt,
      modifiedTime: remote.file.modifiedTime || "",
      message: conflictPromptText(deviceName, updatedAt),
    };
  }

  async saveProject(project: Project, thumbnail?: Uint8Array | null, options?: { force?: boolean }): Promise<CloudSaveResult> {
    if (!options?.force) {
      const conflict = await this.detectConflict(project);
      if (conflict) return { status: "conflict", conflict };
    }

    const folder = await this.ensureProjectFolder(project);
    const assetsFolder = await this.drive.findOrCreateFolder(CLOUD_ASSETS_FOLDER, folder.id);
    const packed = await packProjectForCloud(project, this.deviceName);
    packed.file.project.driveFolderId = folder.id;

    const remoteAssets = await this.drive.listChildren(assetsFolder.id);
    const remoteByName = new Map(remoteAssets.map((file) => [file.name, file]));
    const needed = assetsNeedingUpload(packed.assets, project.cloudAssetHashes, new Set(remoteByName.keys()));
    const uploadedAssets: string[] = [];
    const skippedAssets: string[] = [];

    for (const asset of packed.assets) {
      if (!needed.includes(asset)) {
        skippedAssets.push(asset.filename);
        continue;
      }
      const existing = remoteByName.get(asset.filename);
      await this.drive.uploadFile({
        name: asset.filename,
        parentId: assetsFolder.id,
        mimeType: asset.mime,
        bytes: asset.bytes,
        existingId: existing?.id,
      });
      uploadedAssets.push(asset.filename);
    }

    const hashes: Record<string, string> = {};
    for (const asset of packed.assets) hashes[asset.filename] = asset.hash;

    const jsonBytes = new TextEncoder().encode(JSON.stringify({ ...packed.file, project: { ...packed.file.project, driveFolderId: folder.id } }));
    const existingJson = await this.drive.findChild(folder.id, CLOUD_PROJECT_FILE);
    const savedJson = await this.drive.uploadFile({
      name: CLOUD_PROJECT_FILE,
      parentId: folder.id,
      mimeType: "application/json",
      bytes: jsonBytes,
      existingId: existingJson?.id,
    });

    if (thumbnail && thumbnail.length) {
      const existingThumb = await this.drive.findChild(folder.id, CLOUD_THUMB_FILE);
      await this.drive.uploadFile({
        name: CLOUD_THUMB_FILE,
        parentId: folder.id,
        mimeType: "image/png",
        bytes: thumbnail,
        existingId: existingThumb?.id,
      });
    }

    const next = cloneProject(project);
    next.driveFolderId = folder.id;
    next.cloudAssetHashes = hashes;
    next.cloudModifiedTime = savedJson.modifiedTime ?? new Date().toISOString();
    next.cloudUpdatedAt = packed.file.updatedAt;
    next.deviceName = this.deviceName;
    return { status: "saved", project: next, uploadedAssets, skippedAssets };
  }

  async openProject(folderId: string): Promise<{ project: Project; thumbnailDataUrl?: string }> {
    const remote = await this.readRemoteMeta(folderId);
    if (!remote) throw new Error("That cloud project is missing its project file.");
    const assetsFolder = await this.drive.findChild(folderId, CLOUD_ASSETS_FOLDER, FOLDER_MIME);
    const blobs = new Map<string, { mime: string; bytes: Uint8Array }>();
    if (assetsFolder) {
      const files = await this.drive.listChildren(assetsFolder.id);
      for (const file of files) {
        const bytes = await this.drive.downloadBytes(file.id);
        const index = remote.cloud.assets.find((entry) => entry.filename === file.name);
        blobs.set(file.name, { mime: index?.mime || file.mimeType || "application/octet-stream", bytes });
      }
    }
    const project = unpackProjectFromCloud(remote.cloud, blobs);
    project.driveFolderId = folderId;
    project.cloudModifiedTime = remote.file.modifiedTime ?? null;
    project.cloudUpdatedAt = remote.cloud.updatedAt;
    project.deviceName = remote.cloud.deviceName;
    const hashes: Record<string, string> = {};
    for (const entry of remote.cloud.assets) hashes[entry.filename] = entry.hash;
    project.cloudAssetHashes = hashes;

    let thumbnailDataUrl: string | undefined;
    const thumb = await this.drive.findChild(folderId, CLOUD_THUMB_FILE);
    if (thumb) {
      const bytes = await this.drive.downloadBytes(thumb.id);
      thumbnailDataUrl = `data:image/png;base64,${bytesToBase64(bytes)}`;
    }
    return { project, thumbnailDataUrl };
  }

  async listProjects(): Promise<CloudProjectSummary[]> {
    const root = await this.ensureRootFolder();
    const children = await this.drive.listChildren(root.id);
    const folders = children.filter((file) => file.mimeType === FOLDER_MIME);
    const summaries: CloudProjectSummary[] = [];
    for (const folder of folders) {
      const remote = await this.readRemoteMeta(folder.id);
      if (!remote) continue;
      let thumbnailDataUrl: string | undefined;
      const thumb = await this.drive.findChild(folder.id, CLOUD_THUMB_FILE);
      if (thumb) {
        const bytes = await this.drive.downloadBytes(thumb.id);
        thumbnailDataUrl = `data:image/png;base64,${bytesToBase64(bytes)}`;
      }
      summaries.push({
        folderId: folder.id,
        projectId: remote.cloud.projectId,
        title: remote.cloud.title || folder.name,
        updatedAt: remote.cloud.updatedAt,
        deviceName: remote.cloud.deviceName || "Unknown device",
        modifiedTime: remote.file.modifiedTime || "",
        thumbnailDataUrl,
      });
    }
    return summaries.sort((a, b) => b.updatedAt - a.updatedAt);
  }

  async renameProjectFolder(project: Project): Promise<void> {
    if (!project.driveFolderId) return;
    const existing = await this.drive.getFile(project.driveFolderId);
    if (!existing) return;
    const title = safeDriveName(project.title);
    if (existing.name !== title) await this.drive.renameFile(existing.id, title);
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}
