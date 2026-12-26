import { describe, expect, it } from "vitest";
import { conflictPromptText } from "../src/cloud-device";
import { DriveClient } from "../src/cloud-drive";
import { packProjectForCloud, unpackProjectFromCloud } from "../src/cloud-pack";
import { CloudSync } from "../src/cloud-sync";
import type { Project } from "../src/types";
import { MockDrive } from "./mock-drive";

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_B =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";
const WAV = "data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=";
const PNG_C =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function sampleProject(overrides: Partial<Project> = {}): Project {
  return {
    version: 3,
    id: "project_alpha",
    title: "Bedtime Dragon",
    fps: 24,
    aspect: "landscape",
    width: 1280,
    height: 720,
    assets: [
      { id: "pose1", name: "Wave", kind: "pose", src: PNG },
      {
        id: "hero",
        name: "Hero",
        kind: "pose",
        src: PNG,
        mouthRig: {
          region: { x: 0, y: 0, w: 10, h: 10 },
          bodySrc: PNG,
          shapes: [{ id: "m1", name: "Ah", src: PNG_B }],
        },
      },
    ],
    tracks: [
      {
        id: "t1",
        name: "Soundtrack",
        kind: "voice",
        clips: [{ id: "c1", name: "Line", start: 0, duration: 1, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, keyframes: [], audioSrc: WAV }],
      },
    ],
    soundtrack: [{ id: "s1", name: "Voice", src: WAV, duration: 1, kind: "voice" }],
    customSfx: [],
    talkSensitivity: 0.045,
    voiceover: { name: "Voice", src: WAV, duration: 1 },
    updatedAt: 1_700_000_000_000,
    folderId: null,
    ...overrides,
  };
}

function makeSync(mock: MockDrive, deviceName: string): CloudSync {
  return new CloudSync({
    drive: new DriveClient({
      fetch: mock.fetch,
      getToken: async () => "test-token",
    }),
    deviceName,
  });
}

describe("Google Drive cloud save", () => {
  it("finds or creates the Artistry Animate folder once", async () => {
    const mock = new MockDrive();
    const sync = makeSync(mock, "Tablet");
    const first = await sync.ensureRootFolder();
    const second = await sync.ensureRootFolder();
    expect(first.id).toBe(second.id);
    expect(mock.listByName("Artistry Animate")).toHaveLength(1);
  });

  it("uploads project.json and separate asset files", async () => {
    const mock = new MockDrive();
    const sync = makeSync(mock, "Tablet");
    const result = await sync.saveProject(sampleProject(), new Uint8Array([1, 2, 3, 4]));
    expect(result.status).toBe("saved");
    if (result.status !== "saved") return;
    expect(mock.listByName("project.json")).toHaveLength(1);
    expect(mock.listByName("thumbnail.png")).toHaveLength(1);
    expect(mock.listByName("assets")).toHaveLength(1);
    const packed = await packProjectForCloud(sampleProject(), "Tablet");
    expect(packed.json.includes("data:image")).toBe(false);
    expect(packed.assets.length).toBeGreaterThan(1);
    expect(result.uploadedAssets.length).toBe(packed.assets.length);
    const jsonFile = mock.listByName("project.json")[0];
    const stored = JSON.parse(new TextDecoder().decode(jsonFile.bytes)) as { project: Project; deviceName: string };
    expect(stored.deviceName).toBe("Tablet");
    expect(stored.project.assets[0].src.startsWith("cloud-asset:")).toBe(true);
  });

  it("uploads only assets whose content hash changed", async () => {
    const mock = new MockDrive();
    const sync = makeSync(mock, "Tablet");
    const first = await sync.saveProject(sampleProject());
    expect(first.status).toBe("saved");
    if (first.status !== "saved") return;
    const uploadsAfterFirst = mock.uploadCount;
    const unchanged = await sync.saveProject(first.project);
    expect(unchanged.status).toBe("saved");
    if (unchanged.status !== "saved") return;
    expect(unchanged.uploadedAssets).toEqual([]);
    expect(unchanged.skippedAssets.length).toBeGreaterThan(0);

    const edited = sampleProject({
      driveFolderId: unchanged.project.driveFolderId,
      cloudModifiedTime: unchanged.project.cloudModifiedTime,
      cloudUpdatedAt: unchanged.project.cloudUpdatedAt,
      cloudAssetHashes: unchanged.project.cloudAssetHashes,
    });
    edited.assets[1].mouthRig!.shapes[0].src = PNG_C;
    const changed = await sync.saveProject(edited);
    expect(changed.status).toBe("saved");
    if (changed.status !== "saved") return;
    expect(changed.uploadedAssets).toEqual(["mouth-m1.png"]);
    expect(changed.skippedAssets.length).toBeGreaterThan(0);
    expect(mock.uploadCount).toBeGreaterThan(uploadsAfterFirst);
  });

  it("round-trips a project through open-from-cloud", async () => {
    const mock = new MockDrive();
    const sync = makeSync(mock, "Computer");
    const original = sampleProject();
    const saved = await sync.saveProject(original);
    expect(saved.status).toBe("saved");
    if (saved.status !== "saved") return;
    const opened = await sync.openProject(saved.project.driveFolderId!);
    expect(opened.project.title).toBe("Bedtime Dragon");
    expect(opened.project.assets[0].src.startsWith("data:image/png")).toBe(true);
    expect(opened.project.soundtrack[0].src.startsWith("data:audio/wav")).toBe(true);
    expect(opened.project.assets[1].mouthRig?.shapes[0].src.startsWith("data:image/png")).toBe(true);

    const packed = await packProjectForCloud(original, "Computer");
    const blobs = new Map(packed.assets.map((asset) => [asset.filename, { mime: asset.mime, bytes: asset.bytes }]));
    const unpacked = unpackProjectFromCloud(packed.file, blobs);
    expect(unpacked.assets[0].src).toBe(PNG);
  });

  it("renames the Drive folder when the project title changes", async () => {
    const mock = new MockDrive();
    const sync = makeSync(mock, "Tablet");
    const saved = await sync.saveProject(sampleProject());
    expect(saved.status).toBe("saved");
    if (saved.status !== "saved") return;
    const folderId = saved.project.driveFolderId!;
    saved.project.title = "Dragon Remix";
    await sync.renameProjectFolder(saved.project);
    const folder = [...mock.files.values()].find((file) => file.id === folderId);
    expect(folder?.name).toBe("Dragon Remix");
    const again = await sync.saveProject(saved.project);
    expect(again.status).toBe("saved");
    if (again.status !== "saved") return;
    expect(again.project.driveFolderId).toBe(folderId);
    expect(mock.listByName("Bedtime Dragon")).toHaveLength(0);
    expect(mock.listByName("Dragon Remix")).toHaveLength(1);
  });

  it("detects a newer Drive copy and builds the plain conflict prompt", async () => {
    const mock = new MockDrive();
    const tablet = makeSync(mock, "Tablet");
    const computer = makeSync(mock, "Computer");
    const first = await tablet.saveProject(sampleProject());
    expect(first.status).toBe("saved");
    if (first.status !== "saved") return;

    const opened = await computer.openProject(first.project.driveFolderId!);
    mock.bumpClock(120_000);
    const tabletEdit = {
      ...first.project,
      title: "Bedtime Dragon",
      updatedAt: first.project.updatedAt + 5_000,
      assets: [{ id: "pose1", name: "Wave", kind: "pose" as const, src: PNG_B }, first.project.assets[1]],
    };
    const tabletSave = await tablet.saveProject(tabletEdit);
    expect(tabletSave.status).toBe("saved");

    const conflict = await computer.detectConflict(opened.project);
    expect(conflict).not.toBeNull();
    expect(conflict?.deviceName).toBe("Tablet");
    expect(conflict?.message.startsWith("A newer version was saved from your Tablet at ")).toBe(true);
    expect(conflictPromptText("Tablet", conflict!.updatedAt)).toBe(conflict?.message);

    const blocked = await computer.saveProject({ ...opened.project, updatedAt: opened.project.updatedAt + 1 });
    expect(blocked.status).toBe("conflict");
  });
});
