import { describe, expect, it } from "vitest";
import { aacLcConfig, splitAdtsFrames } from "../src/export";
import { isRemoteSrc, looksAnimatedSrc } from "../src/sticker-media";

describe("export media helpers", () => {
  it("detects remote and animated sticker sources", () => {
    expect(isRemoteSrc("https://api.iconify.design/twemoji/smiling-face-with-heart-eyes.svg")).toBe(true);
    expect(isRemoteSrc("data:image/png;base64,abc")).toBe(false);
    expect(looksAnimatedSrc("data:image/webp;base64,abc")).toBe(true);
  });

  it("strips ADTS headers and builds an AAC-LC config", () => {
    const frame = new Uint8Array([0xff, 0xf1, 0x50, 0x00, 0x01, 0x20, 0xfc, 0x11, 0x22]);
    expect(Array.from(splitAdtsFrames(frame)[0] ?? [])).toEqual([0x11, 0x22]);
    expect(Array.from(aacLcConfig(48000, 2))).toEqual([0x11, 0x90]);
  });
});
