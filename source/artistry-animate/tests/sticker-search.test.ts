import { describe, expect, it } from "vitest";
import {
  ALLOWED_STICKER_PREFIXES,
  arrangeStickerHits,
  hitsFromIconifyIcons,
  keywordIndex,
  pageStickerHits,
  prepareSvgForRaster,
  searchAnimatedCatalog,
  searchStickerCatalog,
  STICKER_SOURCES,
  usedStickerSources,
  youtubeCreditLine,
} from "../src/sticker-search";

const keywords = keywordIndex([
  { label: "grinning face", tags: ["happy", "smile", "grin"], hexcode: "1F600" },
  { label: "ambulance", tags: ["vehicle", "emergency"], hexcode: "1F691" },
  { label: "sad but relieved face", tags: ["sad", "disappointed"], hexcode: "1F625" },
]);

const catalog = [
  { prefix: "openmoji", names: ["grinning-face", "ambulance", "sad-but-relieved-face", "red-apple"] },
  { prefix: "fluent-emoji", names: ["grinning-face", "ambulance"] },
  { prefix: "fluent-emoji-flat", names: ["grinning-face"] },
  { prefix: "noto", names: ["grinning-face", "ambulance"] },
  { prefix: "twemoji", names: ["grinning-face", "ambulance"] },
  { prefix: "xero-emoji", names: ["grinning-face"] },
  { prefix: "emojione", names: ["grinning-face"] },
  { prefix: "fxemoji", names: ["grin"] },
  { prefix: "streamline-emojis", names: ["grinning-face"] },
  { prefix: "noto-v1", names: ["grinning-face"] },
  { prefix: "emojione-monotone", names: ["grinning-face"] },
];

const allSources = STICKER_SOURCES.map((source) => source.id);

describe("free sticker search", () => {
  it("finds happy faces across the open sets, including Firefox grin names", () => {
    const hits = searchStickerCatalog("happy", catalog, keywords, allSources);
    expect(hits.some((hit) => hit.prefix === "fxemoji" && hit.name === "grin")).toBe(true);
    expect(hits.every((hit) => ALLOWED_STICKER_PREFIXES.includes(hit.prefix))).toBe(true);
    expect(hits.some((hit) => hit.prefix === "emojione-monotone")).toBe(false);
    expect(new Set(hits.map((hit) => hit.sourceLabel)).size).toBeGreaterThanOrEqual(8);
  });

  it("filters by source and matches ambulance by name", () => {
    const hits = searchStickerCatalog("ambulance", catalog, keywords, ["noto"]);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.prefix).toBe("noto");
  });

  it("shows one style of each emoji before repeating the same emoji", () => {
    const hits = arrangeStickerHits(searchStickerCatalog("happy", catalog, keywords, allSources), "happy");
    const distinct = new Set(hits.map((hit) => hit.label)).size;
    const firstLabels = hits.slice(0, distinct).map((hit) => hit.label);
    expect(new Set(firstLabels).size).toBe(distinct);
    expect(hits.slice(distinct).some((hit) => firstLabels.includes(hit.label))).toBe(true);
    const page = pageStickerHits(hits, 4);
    expect(page).toHaveLength(4);
    expect(hits.length).toBeGreaterThan(page.length);
  });

  it("finds animated Noto emoji from keyword tags", () => {
    const hits = searchAnimatedCatalog("happy", [{ codepoint: "1f600", tags: [":smile:"] }], keywords, ["noto-animated"]);
    expect(hits).toHaveLength(1);
    expect(hits[0]?.animated).toBe(true);
    expect(hits[0]?.sourceLabel).toBe("Animated");
    expect(hits[0]?.previewUrl).toContain("/1f600/512.webp");
  });

  it("drops Iconify results that are not in the allowed sets", () => {
    const hits = hitsFromIconifyIcons(
      ["openmoji:ambulance", "twemoji:ambulance", "emojione-monotone:ambulance", "fxemoji:ambulance"],
      allSources,
    );
    expect(hits.map((hit) => hit.id)).toEqual(["openmoji:ambulance", "twemoji:ambulance", "fxemoji:ambulance"]);
  });

  it("builds a YouTube credit line for sources used in the project", () => {
    const used = usedStickerSources([{ source: "openmoji" }, { source: "noto-animated" }, { source: null }]);
    expect(used.map((source) => source.id)).toEqual(["openmoji", "noto-animated"]);
    const line = youtubeCreditLine(used);
    expect(line).toContain("All emojis designed by OpenMoji – the open-source emoji and icon project. License: CC BY-SA 4.0");
    expect(line).toContain("Animated Noto Emoji by Google. License: CC BY 4.0");
    expect(line).not.toContain("Twemoji");
  });

  it("gives an SVG a square size before it is turned into a PNG", () => {
    const svg = prepareSvgForRaster('<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 72 72"></svg>');
    expect(svg).toContain('width="512"');
    expect(svg).toContain('height="512"');
    expect(svg).not.toContain('width="1em"');
  });
});
