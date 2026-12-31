import { describe, expect, it } from "vitest";
import { snapThresholdSeconds, timelineDragDeltaSeconds, tracksCompatible } from "../src/timeline-drag";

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
});
