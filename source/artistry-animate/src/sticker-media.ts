import { blobToDataUrl, decodeAnimatedFrames, svgToPngDataUrl } from "./sticker-catalog";
import type { LibrarySticker } from "./sticker-library";
import type { Asset, Project } from "./types";

export function isRemoteSrc(src: string | undefined): boolean {
  return Boolean(src && /^https?:\/\//i.test(src));
}

export function looksAnimatedSrc(src: string | undefined): boolean {
  if (!src) return false;
  return src.startsWith("data:image/webp") || src.startsWith("data:image/gif") || /\.(webp|gif)(\?|$)/i.test(src);
}

export async function localizeRemoteSrc(src: string): Promise<string> {
  if (!isRemoteSrc(src)) return src;
  const response = await fetch(src, { mode: "cors" });
  if (!response.ok) throw new Error("Could not download that sticker");
  const blob = await response.blob();
  const type = blob.type.toLowerCase();
  if (type.includes("svg") || /\.svg(\?|$)/i.test(src)) {
    return svgToPngDataUrl(await blob.text(), 512);
  }
  return blobToDataUrl(blob);
}

async function decodeFramesFromSrc(src: string): Promise<{ frames: string[]; fps: number } | null> {
  try {
    const response = await fetch(src);
    const blob = await response.blob();
    const decoded = await decodeAnimatedFrames(blob);
    return decoded.frames.length > 1 ? decoded : null;
  } catch {
    return null;
  }
}

export async function prepareAssetMedia(asset: Asset): Promise<boolean> {
  let changed = false;
  if (isRemoteSrc(asset.src)) {
    asset.src = await localizeRemoteSrc(asset.src);
    changed = true;
  }
  if (asset.frames?.length) {
    const frames: string[] = [];
    for (const frame of asset.frames) {
      const next = isRemoteSrc(frame) ? await localizeRemoteSrc(frame) : frame;
      if (next !== frame) changed = true;
      frames.push(next);
    }
    asset.frames = frames;
  }
  if ((!asset.frames || asset.frames.length < 2) && (asset.animated || looksAnimatedSrc(asset.src))) {
    const decoded = await decodeFramesFromSrc(asset.src);
    if (decoded) {
      asset.frames = decoded.frames;
      asset.frameFps = decoded.fps;
      asset.animated = true;
      changed = true;
    }
  }
  return changed;
}

export async function prepareLibrarySticker(sticker: LibrarySticker): Promise<boolean> {
  const asset: Asset = {
    id: sticker.id,
    name: sticker.name,
    kind: "sticker",
    src: sticker.src,
    frames: sticker.frames,
    frameFps: sticker.frameFps,
    animated: sticker.animated,
  };
  const changed = await prepareAssetMedia(asset);
  sticker.src = asset.src;
  sticker.frames = asset.frames;
  sticker.frameFps = asset.frameFps;
  sticker.animated = asset.animated;
  return changed;
}

export async function prepareProjectMedia(project: Project): Promise<void> {
  for (const asset of project.assets) {
    try {
      await prepareAssetMedia(asset);
    } catch {
      /* A sticker that cannot be downloaded is skipped later instead of stopping export. */
    }
  }
  for (const track of project.tracks) {
    for (const clip of track.clips) {
      for (const pose of clip.run?.poses ?? []) {
        if (!isRemoteSrc(pose.src)) continue;
        try {
          pose.src = await localizeRemoteSrc(pose.src);
        } catch {
          /* Keep going so one bad pose cannot stop the video. */
        }
      }
    }
  }
}
