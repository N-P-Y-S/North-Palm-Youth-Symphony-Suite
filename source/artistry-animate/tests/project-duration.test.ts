import { describe, expect, it } from "vitest";
import { makeClip } from "../src/project";
import { projectDuration } from "../src/render";
import type { Project, Track } from "../src/types";

function projectWith(tracks: Track[], voiceover: Project["voiceover"] = null): Project {
  return {
    version: 3,
    id: "project_end",
    title: "End",
    fps: 24,
    aspect: "landscape",
    width: 1280,
    height: 720,
    assets: [],
    tracks,
    soundtrack: [{ id: "lib", name: "Unused library sound", src: "data:audio/wav;base64,aa", duration: 30, kind: "music" }],
    customSfx: [],
    talkSensitivity: 0.5,
    voiceover,
    updatedAt: 1,
    folderId: null,
  };
}

describe("project end time", () => {
  it("is zero when the timeline is empty", () => {
    expect(projectDuration(projectWith([]))).toBe(0);
  });

  it("uses the latest end across tracks, keyframes, and voiceover", () => {
    const tracks: Track[] = [
      {
        id: "voice",
        name: "Soundtrack",
        kind: "voice",
        clips: [makeClip({ name: "Voice", start: 0, duration: 2.2 })],
      },
      {
        id: "char",
        name: "Character",
        kind: "character",
        clips: [
          makeClip({
            name: "Hero",
            start: 1,
            duration: 3,
            keyframes: [
              { t: 0, transform: { x: 10, y: 10, scale: 1, rotation: 0 }, interp: "smooth" },
              { t: 3, transform: { x: 40, y: 10, scale: 1, rotation: 0 }, interp: "smooth" },
            ],
          }),
        ],
      },
      {
        id: "sfx",
        name: "Sound Effects",
        kind: "sfx",
        clips: [makeClip({ name: "Honk", start: 4.5, duration: 1.25 })],
      },
      {
        id: "cam",
        name: "Camera",
        kind: "camera",
        clips: [
          makeClip({
            name: "Camera",
            start: 0,
            duration: 5,
            cameraKeyframes: [{ t: 5.5, camera: { zoom: 1, panX: 0, panY: 0, rotation: 0 }, interp: "smooth" }],
          }),
        ],
      },
    ];
    expect(projectDuration(projectWith(tracks, { name: "Voice", src: "x", duration: 2.2 }))).toBeCloseTo(5.75);
  });
});
