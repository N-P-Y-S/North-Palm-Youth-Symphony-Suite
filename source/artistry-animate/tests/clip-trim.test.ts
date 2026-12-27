import { describe, expect, it } from "vitest";
import { trimBounds, trimClipEnd, trimClipStart } from "../src/clip-trim";
import { makeClip } from "../src/project";
import type { Track } from "../src/types";

function trackWith(clips: Track["clips"]): Track {
  return { id: "char", name: "Character", kind: "character", clips };
}

describe("clip trim", () => {
  it("lets a split piece extend into the empty gap without crossing the next piece", () => {
    const left = makeClip({ name: "A", start: 0, duration: 7.5 });
    const right = makeClip({ name: "B", start: 9, duration: 3 });
    const track = trackWith([left, right]);
    expect(trimBounds(track, left.id, 0, 7.5).maxEnd).toBeCloseTo(9);
    trimClipEnd(left, track, 8.4, 0, 7.5, 60);
    expect(left.duration).toBeCloseTo(8.4);
    trimClipEnd(left, track, 12, 0, 7.5, 60);
    expect(left.start + left.duration).toBeCloseTo(9);
    expect(right.start).toBeCloseTo(9);
  });

  it("lets the right edge of a later piece shorten and extend", () => {
    const left = makeClip({ name: "A", start: 0, duration: 4 });
    const right = makeClip({ name: "B", start: 4, duration: 3 });
    const track = trackWith([left, right]);
    trimClipStart(right, track, 5, 4, 3, 0);
    expect(right.start).toBeCloseTo(5);
    expect(right.duration).toBeCloseTo(2);
    trimClipStart(right, track, 4.2, 5, 2, 0);
    expect(right.start).toBeCloseTo(4.2);
    trimClipStart(right, track, 1, 4.2, 2.8, 0);
    expect(right.start).toBeCloseTo(4);
  });

  it("keeps run settings when a run piece is resized", () => {
    const clip = makeClip({
      name: "Run",
      start: 1,
      duration: 3,
      run: {
        enabled: true,
        speed: "jog",
        bounce: true,
        poses: [{ id: "p1", src: "data:image/png;base64,aaa" }],
        endTransform: { x: 400, y: 200, scale: 0.5, rotation: 0 },
      },
    });
    const track = trackWith([clip]);
    trimClipEnd(clip, track, 5.5, 1, 3, 60);
    expect(clip.duration).toBeCloseTo(4.5);
    expect(clip.run?.enabled).toBe(true);
    expect(clip.run?.speed).toBe("jog");
    expect(clip.run?.bounce).toBe(true);
    expect(clip.run?.poses).toHaveLength(1);
    expect(clip.run?.endTransform?.x).toBeCloseTo(400);
  });
});
