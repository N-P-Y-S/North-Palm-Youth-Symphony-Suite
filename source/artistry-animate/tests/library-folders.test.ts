import { describe, expect, it } from "vitest";
import { CHARACTERS_FOLDER, normalizeLibraryFolders, PROPS_FOLDER } from "../src/library-folders";
import { migrateProject } from "../src/migrate";
import type { Project } from "../src/types";

function projectWithLibrary(): Project {
  return {
    version: 3,
    id: "project_library",
    title: "Library",
    fps: 24,
    aspect: "landscape",
    width: 1280,
    height: 720,
    assets: [
      { id: "pose", name: "Hero", kind: "pose", src: "data:image/png;base64,aa" },
      { id: "prop", name: "Hat", kind: "prop", src: "data:image/png;base64,bb" },
      { id: "custom", name: "Sidekick", kind: "pose", src: "data:image/png;base64,cc", category: "Friends" },
    ],
    tracks: [],
    soundtrack: [],
    customSfx: [],
    libraryFolders: ["Friends"],
    talkSensitivity: 0.5,
    voiceover: null,
    updatedAt: 1,
    folderId: null,
  };
}

describe("library folders", () => {
  it("moves unfiled drawings into the matching folder and keeps custom folders", () => {
    const project = projectWithLibrary();
    normalizeLibraryFolders(project);
    expect(project.assets.find((asset) => asset.id === "pose")?.category).toBe(CHARACTERS_FOLDER);
    expect(project.assets.find((asset) => asset.id === "prop")?.category).toBe(PROPS_FOLDER);
    expect(project.assets.find((asset) => asset.id === "custom")?.category).toBe("Friends");
  });

  it("migrates an older project that has no library folders", () => {
    const raw = projectWithLibrary();
    delete raw.libraryFolders;
    raw.assets = raw.assets.map((asset) => ({ ...asset, category: undefined }));
    const loaded = migrateProject(raw);
    expect(loaded?.assets.find((asset) => asset.id === "pose")?.category).toBe(CHARACTERS_FOLDER);
    expect(loaded?.assets.find((asset) => asset.id === "prop")?.category).toBe(PROPS_FOLDER);
    expect(loaded?.libraryFolders).toEqual([]);
  });
});
