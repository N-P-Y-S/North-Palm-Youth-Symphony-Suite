import { describe, expect, it } from "vitest";
import { migrateProject } from "../src/migrate";
import { LIBRARY_SOUNDS, remapOldSfxId } from "../src/sound-library";
import type { Project } from "../src/types";

function oldProject(): Project {
  return {
    version: 3,
    id: "project_sounds",
    title: "Old sounds",
    fps: 24,
    aspect: "landscape",
    width: 1280,
    height: 720,
    assets: [],
    tracks: [
      {
        id: "sfx",
        name: "Sound Effects",
        kind: "sfx",
        clips: [
          {
            id: "whoosh",
            name: "Whoosh",
            start: 0,
            duration: 0.4,
            sfxId: "whoosh",
            transform: { x: 0, y: 0, scale: 1, rotation: 0 },
            keyframes: [],
          },
          {
            id: "typing",
            name: "Typing",
            start: 1,
            duration: 0.5,
            sfxId: "typing",
            transform: { x: 0, y: 0, scale: 1, rotation: 0 },
            keyframes: [],
          },
        ],
      },
    ],
    soundtrack: [],
    customSfx: [{ id: "old", name: "Door", src: "data:audio/wav;base64,AA==", duration: 1 }],
    talkSensitivity: 0.045,
    voiceover: null,
    updatedAt: 1,
    folderId: null,
  };
}

describe("sound library", () => {
  it("includes all 45 built-in sounds", () => {
    expect(LIBRARY_SOUNDS).toHaveLength(45);
  });

  it("maps old built-in sounds and drops ones with no close match", () => {
    expect(remapOldSfxId("whoosh")).toBe("comical-whoosh");
    expect(remapOldSfxId("typing")).toBeNull();
    const loaded = migrateProject(oldProject());
    const clips = loaded?.tracks.find((track) => track.kind === "sfx")?.clips ?? [];
    const whoosh = clips.find((clip) => clip.id === "whoosh");
    const typing = clips.find((clip) => clip.id === "typing");
    expect(whoosh?.sfxId).toBe("comical-whoosh");
    expect(whoosh?.audioSrc).toBe("./sounds/cartoon-moves/comical-whoosh.mp3");
    expect(typing?.sfxId).toBeUndefined();
    expect(loaded?.customSfx[0]?.category).toBe("My Sounds");
  });
});
