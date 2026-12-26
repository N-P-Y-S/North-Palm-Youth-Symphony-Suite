import { describe, expect, it } from "vitest";
import { packProjectForCloud, unpackProjectFromCloud } from "../src/cloud-pack";
import { makeClip } from "../src/project";
import {
  applyRunDrag,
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

  it("glides linearly from the start pose to the end pose", () => {
    const clip = runClip();
    const mid = runTransformAt(clip, 2, false);
    expect(mid.x).toBeCloseTo(300);
    expect(mid.scale).toBeCloseTo(0.7);
    expect(runTransformAt(clip, 1, false).x).toBeCloseTo(100);
    expect(runTransformAt(clip, 3, false).x).toBeCloseTo(500);
  });

  it("runs in place when the end pose is unchanged", () => {
    const clip = runClip({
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
    const mid = runTransformAt(clip, 2, false);
    expect(mid.x).toBeCloseTo(runStartTransform(clip).x);
    expect(mid.y).toBeCloseTo(runStartTransform(clip).y);
  });

  it("bobs up and down when Bounce is on", () => {
    const clip = runClip({ run: { ...runClip().run!, bounce: true } });
    const a = runTransformAt(clip, 1, true);
    const b = runTransformAt(clip, 1 + 1 / 24, true);
    expect(a.y).not.toBeCloseTo(b.y);
  });

  it("lets a later touching piece start where the run ended", () => {
    const first = runClip({ start: 0, duration: 1 });
    const second = makeClip({
      name: "Stand",
      start: 1,
      duration: 1,
      transform: { x: 100, y: 200, scale: 1, rotation: 0 },
    });
    const track: Track = { id: "t", name: "Character", kind: "character", clips: [first, second] };
    syncTouchingStarts(track);
    expect(second.keyframes[0]?.transform.x).toBeCloseTo(runEndTransform(first).x);
    expect(second.keyframes[0]?.transform.scale).toBeCloseTo(0.4);
  });

  it("keeps the glide continuous when a run piece is split", () => {
    const clip = runClip({ start: 0, duration: 2 });
    const parts = splitRunCycle(clip, 1);
    expect(parts.left?.endTransform?.x).toBeCloseTo(300);
    expect(parts.right?.endTransform?.x).toBeCloseTo(500);
  });

  it("records a new end pose when the character is dragged at the end", () => {
    const clip = runClip();
    applyRunDrag(clip, 3, { x: 640, y: 180, scale: 0.35, rotation: 0 });
    expect(clip.run?.endTransform?.x).toBeCloseTo(640);
    expect(clip.run?.endTransform?.scale).toBeCloseTo(0.35);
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
