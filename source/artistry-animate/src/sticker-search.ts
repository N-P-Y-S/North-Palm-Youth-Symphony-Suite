export type StickerSourceId =
  | "openmoji"
  | "twemoji"
  | "noto"
  | "fluent-emoji"
  | "fluent-emoji-flat"
  | "xero-emoji"
  | "emojione"
  | "fxemoji"
  | "streamline-emojis"
  | "noto-v1"
  | "noto-animated";

export interface StickerSource {
  id: StickerSourceId;
  label: string;
  prefix?: string;
  license: string;
  credit: string;
  animated?: boolean;
}

export interface FreeStickerHit {
  id: string;
  prefix: string;
  name: string;
  label: string;
  source: StickerSourceId;
  sourceLabel: string;
  license: string;
  previewUrl: string;
  importUrl: string;
  animated?: boolean;
  codepoint?: string;
}

export interface EmojiKeyword {
  label: string;
  tags: string[];
  hexcode?: string;
}

export const STICKER_SOURCES: StickerSource[] = [
  {
    id: "openmoji",
    label: "OpenMoji",
    prefix: "openmoji",
    license: "CC BY-SA 4.0",
    credit: "All emojis designed by OpenMoji – the open-source emoji and icon project. License: CC BY-SA 4.0",
  },
  {
    id: "twemoji",
    label: "Twemoji",
    prefix: "twemoji",
    license: "CC BY 4.0",
    credit: "Twemoji by Twitter. License: CC BY 4.0. https://github.com/jdecked/twemoji",
  },
  {
    id: "noto",
    label: "Noto",
    prefix: "noto",
    license: "Apache 2.0",
    credit: "Google Noto Emoji. License: Apache 2.0. https://github.com/googlefonts/noto-emoji",
  },
  {
    id: "fluent-emoji",
    label: "Fluent 3D",
    prefix: "fluent-emoji",
    license: "MIT",
    credit: "Microsoft Fluent Emoji. License: MIT. https://github.com/microsoft/fluentui-emoji",
  },
  {
    id: "fluent-emoji-flat",
    label: "Fluent Flat",
    prefix: "fluent-emoji-flat",
    license: "MIT",
    credit: "Microsoft Fluent Emoji Flat. License: MIT. https://github.com/microsoft/fluentui-emoji",
  },
  {
    id: "xero-emoji",
    label: "Xero",
    prefix: "xero-emoji",
    license: "CC BY 4.0",
    credit: "Xero Emoji by Max Infeld. License: CC BY 4.0. https://github.com/maximusmaximus/xeroemoji",
  },
  {
    id: "emojione",
    label: "EmojiOne",
    prefix: "emojione",
    license: "CC BY 4.0",
    credit: "EmojiOne colored emoji. License: CC BY 4.0. https://github.com/EmojiTwo/emojitwo",
  },
  {
    id: "fxemoji",
    label: "Firefox",
    prefix: "fxemoji",
    license: "Apache 2.0",
    credit: "Firefox OS Emoji by Mozilla. License: Apache 2.0. https://github.com/mozilla/fxemoji",
  },
  {
    id: "streamline-emojis",
    label: "Streamline",
    prefix: "streamline-emojis",
    license: "CC BY 4.0",
    credit: "Streamline Emojis. License: CC BY 4.0. https://github.com/webalys-hq/streamline-vectors",
  },
  {
    id: "noto-v1",
    label: "Noto v1",
    prefix: "noto-v1",
    license: "Apache 2.0",
    credit: "Google Noto Emoji v1. License: Apache 2.0. https://github.com/googlefonts/noto-emoji",
  },
  {
    id: "noto-animated",
    label: "Animated",
    license: "CC BY 4.0",
    credit: "Animated Noto Emoji by Google. License: CC BY 4.0. https://googlefonts.github.io/noto-emoji-animation/",
    animated: true,
  },
];

export const ALLOWED_STICKER_PREFIXES = STICKER_SOURCES.map((source) => source.prefix).filter((prefix): prefix is string => Boolean(prefix));

export const ICONIFY_SEARCH = "https://api.iconify.design/search";
export const EMOJI_KEYWORDS_URL = "https://cdn.jsdelivr.net/npm/emojibase-data@16.0.3/en/compact.json";
export const NOTO_ANIMATION_CATALOG = "https://googlefonts.github.io/noto-emoji-animation/data/api.json";
export const STICKER_PAGE_SIZE = 24;

const QUERY_ALIASES: Record<string, string[]> = {
  happy: ["happy", "smile", "grin", "smiling", "grinning", "joy"],
  sad: ["sad", "cry", "frown", "unhappy", "tear", "disappointed"],
};

export function sourceById(id: string): StickerSource | undefined {
  return STICKER_SOURCES.find((source) => source.id === id);
}

export function sourceForPrefix(prefix: string): StickerSource | undefined {
  return STICKER_SOURCES.find((source) => source.prefix === prefix);
}

export function stickerPreviewUrl(prefix: string, name: string): string {
  return `https://api.iconify.design/${encodeURIComponent(prefix)}/${encodeURIComponent(name)}.svg`;
}

export function animatedStickerUrl(codepoint: string, kind: "webp" | "gif" = "webp"): string {
  return `https://fonts.gstatic.com/s/e/notoemoji/latest/${codepoint}/512.${kind}`;
}

export function slugLabel(label: string): string {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export function prettyStickerName(name: string): string {
  return name
    .split(/[-_]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function keywordIndex(entries: { label?: string; tags?: string[]; hexcode?: string }[]): Map<string, EmojiKeyword> {
  const index = new Map<string, EmojiKeyword>();
  for (const entry of entries) {
    const label = entry.label?.trim();
    if (!label) continue;
    const keyword = {
      label,
      tags: (entry.tags ?? []).map((tag) => tag.toLowerCase()),
      hexcode: entry.hexcode?.toLowerCase(),
    };
    index.set(slugLabel(label), keyword);
    if (keyword.hexcode) index.set(keyword.hexcode, keyword);
  }
  return index;
}

function words(value: string): string[] {
  return value
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

export function stickerMatches(name: string, query: string, keywords?: EmojiKeyword): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return false;
  const hay = [name.replace(/[-_]+/g, " "), keywords?.label ?? "", ...(keywords?.tags ?? [])].join(" ").toLowerCase();
  const tokens = new Set(words(hay));
  return words(needle).every((word) => (QUERY_ALIASES[word] ?? [word]).some((alias) => tokens.has(alias)));
}

function hitFromName(prefix: string, name: string, keywords: Map<string, EmojiKeyword>): FreeStickerHit | null {
  const source = sourceForPrefix(prefix);
  if (!source) return null;
  const url = stickerPreviewUrl(prefix, name);
  return {
    id: `${prefix}:${name}`,
    prefix,
    name,
    label: keywords.get(name)?.label ?? prettyStickerName(name),
    source: source.id,
    sourceLabel: source.label,
    license: source.license,
    previewUrl: url,
    importUrl: url,
  };
}

export function searchStickerCatalog(
  query: string,
  catalog: { prefix: string; names: string[] }[],
  keywords: Map<string, EmojiKeyword>,
  enabled: StickerSourceId[],
): FreeStickerHit[] {
  const hits: FreeStickerHit[] = [];
  const seen = new Set<string>();
  for (const group of catalog) {
    const source = sourceForPrefix(group.prefix);
    if (!source || !enabled.includes(source.id)) continue;
    for (const name of group.names) {
      const id = `${group.prefix}:${name}`;
      if (seen.has(id)) continue;
      if (!stickerMatches(name, query, keywords.get(name))) continue;
      const hit = hitFromName(group.prefix, name, keywords);
      if (!hit) continue;
      seen.add(id);
      hits.push(hit);
    }
  }
  return hits;
}

export function searchAnimatedCatalog(
  query: string,
  icons: { codepoint: string; tags?: string[]; name?: string }[],
  keywords: Map<string, EmojiKeyword>,
  enabled: StickerSourceId[],
): FreeStickerHit[] {
  if (!enabled.includes("noto-animated")) return [];
  const source = sourceById("noto-animated");
  if (!source) return [];
  const hits: FreeStickerHit[] = [];
  for (const icon of icons) {
    const codepoint = icon.codepoint.toLowerCase();
    const keyword = keywords.get(codepoint);
    const tagText = (icon.tags ?? []).join(" ").replace(/:/g, " ");
    const name = keyword?.label ? slugLabel(keyword.label) : icon.name || codepoint;
    if (!stickerMatches(`${name} ${tagText}`, query, keyword)) continue;
    const url = animatedStickerUrl(codepoint, "webp");
    hits.push({
      id: `noto-animated:${codepoint}`,
      prefix: "noto-animated",
      name,
      label: keyword?.label ?? prettyStickerName(name),
      source: source.id,
      sourceLabel: source.label,
      license: source.license,
      previewUrl: url,
      importUrl: url,
      animated: true,
      codepoint,
    });
  }
  return hits;
}

export function hitsFromIconifyIcons(icons: string[], enabled: StickerSourceId[], keywords = new Map<string, EmojiKeyword>()): FreeStickerHit[] {
  const hits: FreeStickerHit[] = [];
  for (const icon of icons) {
    const split = icon.indexOf(":");
    if (split < 1) continue;
    const prefix = icon.slice(0, split);
    const name = icon.slice(split + 1);
    const source = sourceForPrefix(prefix);
    if (!source || !enabled.includes(source.id) || !name) continue;
    const hit = hitFromName(prefix, name, keywords);
    if (hit) hits.push(hit);
  }
  return hits;
}

export function mergeStickerHits(primary: FreeStickerHit[], extra: FreeStickerHit[]): FreeStickerHit[] {
  const seen = new Set(primary.map((hit) => hit.id));
  const merged = [...primary];
  for (const hit of extra) {
    if (seen.has(hit.id)) continue;
    seen.add(hit.id);
    merged.push(hit);
  }
  return merged;
}

export function arrangeStickerHits(hits: FreeStickerHit[], query: string): FreeStickerHit[] {
  const bySource = new Map<string, FreeStickerHit[]>();
  for (const source of STICKER_SOURCES) bySource.set(source.id, []);
  for (const hit of hits) bySource.get(hit.source)?.push(hit);
  for (const list of bySource.values()) {
    list.sort((a, b) => rankLabel(a, query) - rankLabel(b, query) || a.label.localeCompare(b.label));
  }
  const ordered: FreeStickerHit[] = [];
  const seenLabels = new Set<string>();
  const take = (preferNew: boolean): boolean => {
    let added = false;
    for (const source of STICKER_SOURCES) {
      const list = bySource.get(source.id) ?? [];
      const fresh = list.findIndex((hit) => !seenLabels.has(hit.label.toLowerCase()));
      const index = preferNew ? fresh : list.length ? 0 : -1;
      if (index < 0) continue;
      const [hit] = list.splice(index, 1);
      if (!hit) continue;
      seenLabels.add(hit.label.toLowerCase());
      ordered.push(hit);
      added = true;
    }
    return added;
  };
  while (take(true)) {
    /* show a new emoji from each source before repeating a style */
  }
  while (take(false)) {
    /* remaining copies of an emoji already shown */
  }
  return ordered;
}

function rankLabel(hit: FreeStickerHit, query: string): number {
  const needle = query.trim().toLowerCase();
  const label = hit.label.toLowerCase();
  if (label === needle || hit.name === needle.replace(/\s+/g, "-")) return 0;
  if (label.startsWith(needle) || hit.name.startsWith(needle.replace(/\s+/g, "-"))) return 1;
  return 2;
}

export function pageStickerHits(hits: FreeStickerHit[], shown: number): FreeStickerHit[] {
  return hits.slice(0, Math.max(0, shown));
}

export function usedStickerSources(items: { source?: string | null }[]): StickerSource[] {
  const ids = new Set(items.map((item) => item.source).filter(Boolean));
  return STICKER_SOURCES.filter((source) => ids.has(source.id));
}

export function youtubeCreditLine(sources: StickerSource[]): string {
  return sources.map((source) => source.credit).join("\n");
}

export function prepareSvgForRaster(svg: string, size = 512): string {
  let next = svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  next = next.replace(/\swidth="[^"]*"/, "").replace(/\sheight="[^"]*"/, "");
  return next.replace("<svg", `<svg width="${size}" height="${size}"`);
}
