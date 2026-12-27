import {
  ALLOWED_STICKER_PREFIXES,
  EMOJI_KEYWORDS_URL,
  ICONIFY_SEARCH,
  NOTO_ANIMATION_CATALOG,
  arrangeStickerHits,
  hitsFromIconifyIcons,
  keywordIndex,
  mergeStickerHits,
  prepareSvgForRaster,
  searchAnimatedCatalog,
  searchStickerCatalog,
  type EmojiKeyword,
  type FreeStickerHit,
  type StickerSourceId,
} from "./sticker-search";

const CACHE_KEY = "artistry_animate_sticker_catalog_v2";

export interface StickerCatalog {
  collections: { prefix: string; names: string[] }[];
  keywords: Map<string, EmojiKeyword>;
  animated: { codepoint: string; tags?: string[]; name?: string }[];
}

interface CachedCatalog {
  collections: { prefix: string; names: string[] }[];
  keywords: { label?: string; tags?: string[]; hexcode?: string }[];
  animated: { codepoint: string; tags?: string[]; name?: string }[];
}

function readCache(): StickerCatalog | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const cached = JSON.parse(raw) as CachedCatalog;
    if (!cached.collections?.length) return null;
    return {
      collections: cached.collections,
      keywords: keywordIndex(cached.keywords ?? []),
      animated: cached.animated ?? [],
    };
  } catch {
    return null;
  }
}

function writeCache(catalog: StickerCatalog, keywordEntries: { label?: string; tags?: string[]; hexcode?: string }[]): void {
  try {
    const payload: CachedCatalog = {
      collections: catalog.collections,
      keywords: keywordEntries,
      animated: catalog.animated,
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    /* catalog cache is optional */
  }
}

async function fetchJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Could not load ${url}`);
  return (await response.json()) as T;
}

function collectionNames(data: { uncategorized?: string[]; categories?: Record<string, string[]>; aliases?: Record<string, string> }): string[] {
  const names = [...(data.uncategorized ?? [])];
  for (const list of Object.values(data.categories ?? {})) names.push(...list);
  return [...new Set(names)];
}

export async function loadStickerCatalog(): Promise<StickerCatalog> {
  const cached = readCache();
  if (!navigator.onLine && cached) return cached;
  try {
    const collections = (
      await Promise.all(
        ALLOWED_STICKER_PREFIXES.map(async (prefix) => {
          for (let attempt = 0; attempt < 2; attempt += 1) {
            try {
              const data = await fetchJson<{ uncategorized?: string[]; categories?: Record<string, string[]> }>(
                `https://api.iconify.design/collection?prefix=${encodeURIComponent(prefix)}`,
              );
              return { prefix, names: collectionNames(data) };
            } catch {
              if (attempt === 1) return { prefix, names: [] as string[] };
            }
          }
          return { prefix, names: [] as string[] };
        }),
      )
    );
    let keywordEntries: { label?: string; tags?: string[]; hexcode?: string }[] = [];
    try {
      keywordEntries = await fetchJson(EMOJI_KEYWORDS_URL);
    } catch {
      keywordEntries = [];
    }
    let animated: { codepoint: string; tags?: string[]; name?: string }[] = [];
    try {
      const catalog = await fetchJson<{ icons?: { codepoint: string; tags?: string[]; name?: string }[] }>(NOTO_ANIMATION_CATALOG);
      animated = catalog.icons ?? [];
    } catch {
      animated = [];
    }
    const loaded = {
      collections: collections.filter((group) => group.names.length > 0),
      keywords: keywordIndex(keywordEntries),
      animated,
    };
    if (!loaded.collections.length) throw new Error("No sticker sets loaded");
    writeCache(loaded, keywordEntries);
    return loaded;
  } catch (error) {
    if (cached) return cached;
    throw error;
  }
}

export async function searchFreeStickers(
  query: string,
  enabled: StickerSourceId[],
  catalog: StickerCatalog,
): Promise<FreeStickerHit[]> {
  const local = searchStickerCatalog(query, catalog.collections, catalog.keywords, enabled);
  const animated = searchAnimatedCatalog(query, catalog.animated, catalog.keywords, enabled);
  let remote: FreeStickerHit[] = [];
  const prefixes = enabled.filter((id) => id !== "noto-animated");
  if (prefixes.length && navigator.onLine) {
    try {
      const url = `${ICONIFY_SEARCH}?query=${encodeURIComponent(query)}&prefixes=${encodeURIComponent(prefixes.join(","))}&limit=64`;
      const data = await fetchJson<{ icons?: string[] }>(url);
      remote = hitsFromIconifyIcons(data.icons ?? [], enabled, catalog.keywords);
    } catch {
      remote = [];
    }
  }
  return arrangeStickerHits(mergeStickerHits(mergeStickerHits(local, animated), remote), query);
}

export async function svgToPngDataUrl(svg: string, size = 512): Promise<string> {
  const prepared = prepareSvgForRaster(svg, size);
  const url = URL.createObjectURL(new Blob([prepared], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not draw that sticker");
    ctx.clearRect(0, 0, size, size);
    ctx.drawImage(image, 0, 0, size, size);
    return canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function blobToDataUrl(blob: Blob): Promise<string> {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read that sticker"));
    reader.readAsDataURL(blob);
  });
}

interface DecodedFrame {
  image: CanvasImageSource & { close?: () => void; displayWidth?: number; displayHeight?: number };
  duration?: number;
}

interface ImageDecoderLike {
  tracks: { ready: Promise<void>; selectedTrack?: { frameCount: number } | null };
  decode(options: { frameIndex: number }): Promise<{ image: DecodedFrame["image"] & { duration?: number } }>;
  close(): void;
}

export async function decodeAnimatedFrames(blob: Blob, size = 256, maxFrames = 16): Promise<{ frames: string[]; fps: number }> {
  const Decoder = (globalThis as unknown as { ImageDecoder?: new (init: { data: BufferSource; type: string }) => ImageDecoderLike }).ImageDecoder;
  if (!Decoder) throw new Error("This browser cannot unpack animated stickers");
  const buffer = await blob.arrayBuffer();
  const decoder = new Decoder({ data: buffer, type: blob.type || "image/webp" });
  try {
    await decoder.tracks.ready;
    const frameCount = decoder.tracks.selectedTrack?.frameCount ?? 1;
    const step = Math.max(1, Math.ceil(frameCount / maxFrames));
    const frames: string[] = [];
    let durationMs = 0;
    let sampled = 0;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not draw that sticker");
    for (let index = 0; index < frameCount; index += step) {
      const { image } = await decoder.decode({ frameIndex: index });
      ctx.clearRect(0, 0, size, size);
      ctx.drawImage(image, 0, 0, size, size);
      frames.push(canvas.toDataURL("image/png"));
      durationMs += (image.duration ?? 100000) / 1000;
      sampled += 1;
      image.close?.();
    }
    const fps = sampled > 0 && durationMs > 0 ? Math.max(4, Math.min(16, Math.round((sampled * 1000) / durationMs))) : 8;
    return { frames, fps };
  } finally {
    decoder.close();
  }
}
