const MEDIAPIPE_VERSION = "0.10.21";
const VISION_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/vision_bundle.mjs`;
const WASM_URL = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MEDIAPIPE_VERSION}/wasm`;
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite";

export const BACKGROUND_REMOVAL_CREDIT =
  "Background removal uses Google MediaPipe Selfie Segmenter (Apache License 2.0) when it can load, and a built-in color-key fallback otherwise.";

type Segmenter = {
  segment: (image: HTMLCanvasElement) => { categoryMask?: { getAsUint8Array: () => Uint8Array; width: number; height: number } };
};

let segmenterPromise: Promise<Segmenter | null> | null = null;

async function loadSegmenter(): Promise<Segmenter | null> {
  if (!segmenterPromise) {
    segmenterPromise = (async () => {
      try {
        const vision = (await import(/* @vite-ignore */ VISION_URL)) as {
          FilesetResolver: { forVisionTasks: (path: string) => Promise<unknown> };
          ImageSegmenter: {
            createFromOptions: (
              files: unknown,
              options: Record<string, unknown>,
            ) => Promise<Segmenter>;
          };
        };
        const files = await vision.FilesetResolver.forVisionTasks(WASM_URL);
        return await vision.ImageSegmenter.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL_URL },
          runningMode: "IMAGE",
          outputCategoryMask: true,
          outputConfidenceMasks: false,
        });
      } catch {
        return null;
      }
    })();
  }
  return segmenterPromise;
}

function colorDistance(a: Uint8ClampedArray, index: number, r: number, g: number, b: number): number {
  const dr = a[index]! - r;
  const dg = a[index + 1]! - g;
  const db = a[index + 2]! - b;
  return Math.hypot(dr, dg, db);
}

export function floodFillRemoveBackground(canvas: HTMLCanvasElement, tolerance = 42): void {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const { width, height } = canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const seen = new Uint8Array(width * height);
  const stack: number[] = [];
  const sample = (x: number, y: number) => {
    const i = (y * width + x) * 4;
    return [data[i]!, data[i + 1]!, data[i + 2]!] as const;
  };
  const corners = [sample(0, 0), sample(width - 1, 0), sample(0, height - 1), sample(width - 1, height - 1)];
  const pushEdge = (x: number, y: number) => {
    const id = y * width + x;
    if (seen[id]) return;
    seen[id] = 1;
    stack.push(id);
  };
  for (let x = 0; x < width; x += 1) {
    pushEdge(x, 0);
    pushEdge(x, height - 1);
  }
  for (let y = 0; y < height; y += 1) {
    pushEdge(0, y);
    pushEdge(width - 1, y);
  }
  while (stack.length) {
    const id = stack.pop()!;
    const x = id % width;
    const y = Math.floor(id / width);
    const i = id * 4;
    const matches = corners.some(([r, g, b]) => colorDistance(data, i, r, g, b) <= tolerance);
    if (!matches || data[i + 3] === 0) continue;
    data[i + 3] = 0;
    if (x > 0) pushEdge(x - 1, y);
    if (x + 1 < width) pushEdge(x + 1, y);
    if (y > 0) pushEdge(x, y - 1);
    if (y + 1 < height) pushEdge(x, y + 1);
  }
  ctx.putImageData(image, 0, 0);
}

function cornersStillOpaque(canvas: HTMLCanvasElement): boolean {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return false;
  const points = [
    [0, 0],
    [canvas.width - 1, 0],
    [0, canvas.height - 1],
    [canvas.width - 1, canvas.height - 1],
  ];
  return points.some(([x, y]) => (ctx.getImageData(x!, y!, 1, 1).data[3] ?? 0) > 16);
}

function applyCategoryMask(canvas: HTMLCanvasElement, mask: Uint8Array, maskW: number, maskH: number): void {
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return;
  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  for (let y = 0; y < canvas.height; y += 1) {
    const my = Math.min(maskH - 1, Math.floor((y / canvas.height) * maskH));
    for (let x = 0; x < canvas.width; x += 1) {
      const mx = Math.min(maskW - 1, Math.floor((x / canvas.width) * maskW));
      const category = mask[my * maskW + mx] ?? 0;
      if (category === 0) data[(y * canvas.width + x) * 4 + 3] = 0;
    }
  }
  ctx.putImageData(image, 0, 0);
}

export async function removeImageBackground(src: string): Promise<{ src: string; method: "mediapipe" | "flood-fill" }> {
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read that image"));
    img.src = src;
  });
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth || image.width;
  canvas.height = image.naturalHeight || image.height;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not prepare background removal");
  ctx.drawImage(image, 0, 0);
  const segmenter = await loadSegmenter();
  if (segmenter) {
    try {
      const result = segmenter.segment(canvas);
      const mask = result.categoryMask;
      if (mask) {
        applyCategoryMask(canvas, mask.getAsUint8Array(), mask.width, mask.height);
        if (cornersStillOpaque(canvas)) floodFillRemoveBackground(canvas);
        return { src: canvas.toDataURL("image/png"), method: "mediapipe" };
      }
    } catch {
      /* Fall through to the built-in color key. */
    }
  }
  floodFillRemoveBackground(canvas);
  return { src: canvas.toDataURL("image/png"), method: "flood-fill" };
}
