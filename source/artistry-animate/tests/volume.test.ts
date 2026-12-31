import { describe, expect, it } from "vitest";
import { makeClip } from "../src/project";
import { resetVolume, upsertVolumeKeyframe, volumeAt } from "../src/volume";

describe("volume keyframes", () => {
  it("stays at 100% when a clip has no volume dots", () => {
    const clip = makeClip({ name: "Voice", start: 0, duration: 2 });
    expect(volumeAt(clip, 1)).toBe(1);
  });

  it("holds one dot across the whole clip and ramps between two dots", () => {
    const clip = makeClip({ name: "Voice", start: 0, duration: 2 });
    upsertVolumeKeyframe(clip, 0.5, 0.5);
    expect(volumeAt(clip, 0)).toBe(0.5);
    expect(volumeAt(clip, 2)).toBe(0.5);
    upsertVolumeKeyframe(clip, 1.5, 1.5);
    expect(volumeAt(clip, 1)).toBeCloseTo(1);
  });

  it("clears dots back to 100%", () => {
    const clip = makeClip({ name: "Voice", start: 0, duration: 2 });
    upsertVolumeKeyframe(clip, 0, 0.2);
    resetVolume(clip);
    expect(volumeAt(clip, 0.4)).toBe(1);
  });
});
