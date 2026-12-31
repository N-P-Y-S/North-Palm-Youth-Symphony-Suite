import { describe, expect, it } from "vitest";
import { mouthBox, mouthTransformOf } from "../src/mouth-layout";

describe("mouth layout", () => {
  it("defaults missing rotation to zero", () => {
    expect(mouthTransformOf({ id: "m", name: "Mouth", src: "x" }).rotation).toBe(0);
  });

  it("places the mouth box from offset, scale, and rotation", () => {
    const box = mouthBox(
      { x: 100, y: 40, w: 40, h: 20 },
      { id: "m", name: "Mouth", src: "x", offsetX: 6, offsetY: -4, scale: 1.5, rotation: 25 },
    );
    expect(box).toEqual({ cx: 126, cy: 46, w: 60, h: 30, rotation: 25 });
  });
});
