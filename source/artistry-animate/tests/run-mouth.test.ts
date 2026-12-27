import { describe, expect, it } from "vitest";
import { shiftMouthRegion } from "../src/run-mouth";

describe("run mouth anchor", () => {
  it("moves the mouth region with the pose head", () => {
    const region = { x: 176, y: 96, w: 48, h: 40 };
    expect(shiftMouthRegion(region, { x: 200, y: 90 }, { x: 214, y: 118 })).toEqual({
      x: 190,
      y: 124,
      w: 48,
      h: 40,
    });
  });

  it("keeps the original mouth region when a head cannot be found", () => {
    const region = { x: 176, y: 96, w: 48, h: 40 };
    expect(shiftMouthRegion(region, null, { x: 210, y: 100 })).toEqual(region);
  });
});
