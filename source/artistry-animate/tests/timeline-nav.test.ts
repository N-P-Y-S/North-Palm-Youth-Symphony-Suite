import { describe, expect, it } from "vitest";
import { makeClip } from "../src/project";
import { clipAtTrackTime, nextTrackStop, trackNavStops } from "../src/timeline-nav";
import type { Track } from "../src/types";

function characterTrack(): Track {
  const left = makeClip({
    name: "A",
    start: 0,
    duration: 2,
    keyframes: [
      { t: 0, transform: { x: 0, y: 0, scale: 1, rotation: 0 }, interp: "smooth" },
      { t: 1, transform: { x: 40, y: 0, scale: 1, rotation: 0 }, interp: "smooth" },
    ],
  });
  const right = makeClip({
    name: "B",
    start: 2,
    duration: 2,
    keyframes: [
      { t: 0, transform: { x: 80, y: 0, scale: 1, rotation: 0 }, interp: "smooth" },
      { t: 1.2, transform: { x: 120, y: 0, scale: 1, rotation: 0 }, interp: "smooth" },
    ],
  });
  return { id: "char", name: "Character", kind: "character", clips: [left, right] };
}

describe("track keyframe navigation", () => {
  it("includes keyframes and piece edges across split pieces", () => {
    const stops = trackNavStops(characterTrack());
    expect(stops).toEqual([0, 1, 2, 3.2, 4]);
  });

  it("jumps forward across a split boundary and selects the piece that owns that time", () => {
    const track = characterTrack();
    const stops = trackNavStops(track);
    const next = nextTrackStop(stops, 1, 1);
    expect(next).toBe(2);
    expect(clipAtTrackTime(track, next!)?.name).toBe("B");
  });

  it("lands on the last piece when the stop is that piece's end", () => {
    const track = characterTrack();
    expect(clipAtTrackTime(track, 4)?.name).toBe("B");
  });
});
