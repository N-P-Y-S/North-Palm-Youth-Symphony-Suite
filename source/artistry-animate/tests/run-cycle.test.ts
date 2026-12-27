import { describe, expect, it } from "vitest";
import { packProjectForCloud, unpackProjectFromCloud } from "../src/cloud-pack";
import { makeClip } from "../src/project";
import { transformAt } from "../src/keyframes";
import {
  applyRunDrag,
  clipPoseTransform,
  runEndTransform,
  runPoseIndex,
  runStartTransform,
  runTransformAt,
  splitRunCycle,
  syncTouchingStarts,
} from "../src/run";
import type { Clip, Project, Track } from "../src/types";

const PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const PNG_B =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

function runClip(overrides: Partial<Clip> = {}): Clip {
  return makeClip({
    name: "Run",
    start: 1,
    duration: 2,
    assetId: "hero",
    transform: { x: 100, y: 200, scale: 1, rotation: 0 },
    keyframes: [{ t: 0, transform: { x: 100, y: 200, scale: 1, rotation: 0 }, interp: "smooth" }],
    run: {
      enabled: true,
      speed: "frantic",
      bounce: false,
      poses: [
        { id: "p1", src: PNG },
        { id: "p2", src: PNG_B },
      ],
      endTransform: { x: 500, y: 200, scale: 0.4, rotation: 0 },
    },
    ...overrides,
  });
}

describe("run cycle", () => {
  it("flips a new pose every frame when Frantic", () => {
    const clip = runClip();
    expect(runPoseIndex(clip, 1)).toBe(0);
    expect(runPoseIndex(clip, 1 + 1 / 24)).toBe(1);
    expect(runPoseIndex(clip, 1 + 2 / 24)).toBe(0);
  });

  it("holds each pose longer for Fast and Jog", () => {
    const fast = runClip({ run: { ...runClip().run!, speed: "fast" } });
    const jog = runClip({ run: { ...runClip().run!, speed: "jog" } });
    expect(runPoseIndex(fast, 1 + 1 / 24)).toBe(0);
    expect(runPoseIndex(fast, 1 + 2 / 24)).toBe(1);
    expect(runPoseIndex(jog, 1 + 3 / 24)).toBe(0);
    expect(runPoseIndex(jog, 1 + 4 / 24)).toBe(1);
  });

  it("follows keyframes instead of gliding to the stored run end", () => {
    const clip = runClip({
      start: 1.5,
      duration: 6,
      keyframes: [
        { t: 0, transform: { x: 100, y: 200, scale: 1, rotation: 0 }, interp: "smooth" },
        { t: 2, transform: { x: 260, y: 240, scale: 1.1, rotation: 8 }, interp: "smooth" },
        { t: 4, transform: { x: 420, y: 180, scale: 0.9, rotation: -6 }, interp: "smooth" },
        { t: 6, transform: { x: 640, y: 220, scale: 1, rotation: 0 }, interp: "smooth" },
      ],
    });
    for (const at of [1.5, 2.4, 3.5, 4.7, 6.1, 7.5]) {
      const posed = clipPoseTransform(clip, at);
      const keyed = transformAt(clip, at);
      expect(posed.x).toBeCloseTo(keyed.x);
      expect(posed.y).toBeCloseTo(keyed.y);
      expect(posed.scale).toBeCloseTo(keyed.scale);
      expect(posed.rotation).toBeCloseTo(keyed.rotation);
    }
    expect(clipPoseTransform(clip, 4.5).x).not.toBeCloseTo(100);
  });

  it("keeps the keyframed path when the end pose is unchanged", () => {
    const clip = runClip({
      start: 0,
      duration: 6,
      keyframes: [
        { t: 0, transform: { x: 80, y: 160, scale: 1, rotation: 0 }, interp: "smooth" },
        { t: 3, transform: { x: 300, y: 190, scale: 1, rotation: 0 }, interp: "smooth" },
        { t: 6, transform: { x: 520, y: 150, scale: 1, rotation: 0 }, interp: "smooth" },
      ],
      run: {
        enabled: true,
        speed: "fast",
        bounce: false,
        poses: [
          { id: "p1", src: PNG },
          { id: "p2", src: PNG_B },
        ],
      },
    });
    expect(clipPoseTransform(clip, 3).x).toBeCloseTo(transformAt(clip, 3).x);
    expect(clipPoseTransform(clip, 5).x).toBeCloseTo(transformAt(clip, 5).x);
    expect(clipPoseTransform(clip, 5).x).toBeGreaterThan(300);
  });

  it("bobs up and down when Bounce is on", () => {
    const clip = runClip({ run: { ...runClip().run!, bounce: true } });
    const a = runTransformAt(clip, 1, true);
    const b = runTransformAt(clip, 1 + 1 / 24, true);
    expect(a.y).not.toBeCloseTo(b.y);
    expect(a.x).toBeCloseTo(transformAt(clip, 1).x);
  });

  it("leaves a later touching piece on its own keyframes", () => {
    const first = runClip({ start: 0, duration: 1 });
    const second = makeClip({
      name: "Stand",
      start: 1,
      duration: 1,
      transform: { x: 100, y: 200, scale: 1, rotation: 0 },
    });
    const track: Track = { id: "t", name: "Character", kind: "character", clips: [first, second] };
    const before = second.keyframes.map((key) => ({ ...key, transform: { ...key.transform } }));
    syncTouchingStarts(track);
    expect(second.keyframes).toEqual(before);
  });

  it("keeps split run pieces on the clip keyframes", () => {
    const clip = runClip({
      start: 0,
      duration: 2,
      keyframes: [
        { t: 0, transform: { x: 100, y: 200, scale: 1, rotation: 0 }, interp: "smooth" },
        { t: 2, transform: { x: 500, y: 200, scale: 0.4, rotation: 0 }, interp: "smooth" },
      ],
    });
    expect(clipPoseTransform(clip, 1).x).toBeCloseTo(transformAt(clip, 1).x);
    const parts = splitRunCycle(clip, 1);
    expect(parts.left?.poses).toHaveLength(2);
    expect(parts.right?.poses).toHaveLength(2);
  });

  it("keeps playback on the keyframes even if an old run end pose is stored", () => {
    const clip = runClip();
    applyRunDrag(clip, 3, { x: 640, y: 180, scale: 0.35, rotation: 0 });
    expect(clipPoseTransform(clip, 2).x).toBeCloseTo(transformAt(clip, 2).x);
    expect(clipPoseTransform(clip, 3).x).toBeCloseTo(transformAt(clip, 3).x);
  });

  it("packs run poses as separate cloud drawing files", async () => {
    const project: Project = {
      version: 3,
      id: "project_run",
      title: "Run Save",
      fps: 24,
      aspect: "landscape",
      width: 1280,
      height: 720,
      assets: [{ id: "hero", name: "Hero", kind: "pose", src: PNG }],
      tracks: [
        {
          id: "char",
          name: "Character",
          kind: "character",
          clips: [runClip({ start: 0 })],
        },
      ],
      soundtrack: [],
      customSfx: [],
      talkSensitivity: 0.045,
      voiceover: null,
      updatedAt: 1,
      folderId: null,
    };
    const packed = await packProjectForCloud(project, "Tablet");
    expect(packed.assets.some((asset) => asset.filename.startsWith("run-"))).toBe(true);
    const blobs = new Map(packed.assets.map((asset) => [asset.filename, { mime: asset.mime, bytes: asset.bytes }]));
    const unpacked = unpackProjectFromCloud(packed.file, blobs);
    expect(unpacked.tracks[0]?.clips[0]?.run?.poses[0]?.src.startsWith("data:image/png")).toBe(true);
    expect(unpacked.tracks[0]?.clips[0]?.run?.endTransform?.scale).toBeCloseTo(0.4);
  });
});
