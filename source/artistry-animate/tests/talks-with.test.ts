import { describe, expect, it } from "vitest";
import { migrateProject } from "../src/migrate";
import {
  charactersTalkingWith,
  fallbackTalksWithAfterVoiceDelete,
  normalizeTalksWith,
  TALKS_WITH_ALL,
  TALKS_WITH_NONE,
  voiceTracksForLipSync,
} from "../src/talks-with";
import type { Project, Track } from "../src/types";

function track(partial: Pick<Track, "id" | "name" | "kind"> & Partial<Track>): Track {
  return { clips: [], locked: false, ...partial };
}

function projectWith(tracks: Track[]): Project {
  return {
    version: 3,
    id: "project_talks",
    title: "Talks",
    fps: 24,
    aspect: "landscape",
    width: 1280,
    height: 720,
    assets: [],
    tracks,
    soundtrack: [],
    customSfx: [],
    talkSensitivity: 0.045,
    voiceover: null,
    updatedAt: 1,
    folderId: null,
  };
}

describe("talks with", () => {
  it("loads old projects as all soundtracks", () => {
    const loaded = migrateProject(
      projectWith([
        track({ id: "voice1", name: "Soundtrack", kind: "voice" }),
        track({ id: "char1", name: "Character", kind: "character" }),
      ]),
    );
    expect(loaded?.tracks.find((item) => item.kind === "character")?.talksWith).toBe(TALKS_WITH_ALL);
  });

  it("falls back to all soundtracks when the chosen voice track is gone", () => {
    const project = projectWith([
      track({ id: "voice1", name: "Soundtrack", kind: "voice" }),
      track({ id: "char1", name: "Bob", kind: "character", talksWith: "voice-missing" }),
    ]);
    normalizeTalksWith(project);
    expect(project.tracks.find((item) => item.id === "char1")?.talksWith).toBe(TALKS_WITH_ALL);
  });

  it("limits lip sync to the chosen soundtrack, or to nobody", () => {
    const project = projectWith([
      track({ id: "voice1", name: "Soundtrack", kind: "voice" }),
      track({ id: "voice2", name: "Soundtrack 2", kind: "voice" }),
      track({ id: "char1", name: "Bob", kind: "character", talksWith: "voice2" }),
    ]);
    const character = project.tracks.find((item) => item.id === "char1")!;
    expect(voiceTracksForLipSync(project, character).map((item) => item.id)).toEqual(["voice2"]);
    expect(charactersTalkingWith(project, "voice2")).toEqual(["Bob"]);
    expect(charactersTalkingWith(project, "voice1")).toEqual([]);
    character.talksWith = TALKS_WITH_NONE;
    expect(voiceTracksForLipSync(project, character)).toEqual([]);
    character.talksWith = TALKS_WITH_ALL;
    expect(charactersTalkingWith(project, "voice1")).toEqual(["Bob"]);
  });

  it("resets characters when their soundtrack is deleted", () => {
    const project = projectWith([
      track({ id: "voice1", name: "Soundtrack", kind: "voice" }),
      track({ id: "char1", name: "Bob", kind: "character", talksWith: "voice1" }),
    ]);
    project.tracks = project.tracks.filter((item) => item.id !== "voice1");
    fallbackTalksWithAfterVoiceDelete(project, "voice1");
    expect(project.tracks.find((item) => item.id === "char1")?.talksWith).toBe(TALKS_WITH_ALL);
  });
});
