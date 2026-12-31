import { describe, expect, it } from "vitest";
import { snapThresholdSeconds, timelineDragDeltaSeconds, timelineZoomRange, tracksCompatible, volumeDotDrawX } from "../src/timeline-drag";

describe("timeline drag", () => {
  it("moves one second when the pointer travels one zoom-scaled second", () => {
    expect(timelineDragDeltaSeconds(200, 360, 160)).toBe(1);
    expect(timelineDragDeltaSeconds(200, 240, 40)).toBe(1);
  });

  it("shrinks the snap window as zoom increases", () => {
    expect(snapThresholdSeconds(9, 40)).toBeCloseTo(0.225);
    expect(snapThresholdSeconds(9, 160)).toBeCloseTo(0.05625);
  });

  it("keeps clips on compatible tracks", () => {
    expect(tracksCompatible("character", "character")).toBe(true);
    expect(tracksCompatible("character", "prop")).toBe(false);
    expect(tracksCompatible("sfx", "sfx")).toBe(true);
    expect(tracksCompatible("sfx", "voice")).toBe(true);
    expect(tracksCompatible("voice", "sfx")).toBe(true);
    expect(tracksCompatible("voice", "voice")).toBe(true);
  });

  it("zooms from about 50 seconds out to about 5 seconds in", () => {
    const range = timelineZoomRange(1000);
    expect(1000 / range.min).toBeCloseTo(50);
    expect(1000 / range.max).toBeCloseTo(5);
  });

  it("insets a frame-0 volume dot so it stays off the clip edge", () => {
    expect(volumeDotDrawX(176, 160, 0, 2, 80)).toBe(186);
    expect(volumeDotDrawX(176, 160, 1, 2, 80)).toBe(256);
  });
});
