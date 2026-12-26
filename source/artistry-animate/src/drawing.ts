import { drawMouthInRegion, mouthTransformOf, type MouthTransform } from "./mouth-layout";
import type { MouthRegion, MouthShape, MouthSoundTag } from "./types";

export type DrawTool = "pen" | "eraser" | "lasso" | "fill";

interface StudioSnapshot {
  pixels: ImageData;
  mouthRegion: MouthRegion | null;
  ghostMouthSrc: string | null;
  mouthShapes: MouthShape[];
  activeMouthIndex: number;
  editingMouthIndex: number;
  tool: DrawTool;
}

const HISTORY_LIMIT = 32;
const FILL_TOLERANCE = 56;
const FILL_FRINGE = 108;

export class DrawingPad {
  readonly canvas: HTMLCanvasElement;
  private view: CanvasRenderingContext2D;
  private art: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private drawing = false;
  private tool: DrawTool = "pen";
  private lastX = 0;
  private lastY = 0;
  private undoStack: StudioSnapshot[] = [];
  private redoStack: StudioSnapshot[] = [];
  private lasso: { x: number; y: number }[] = [];
  private ghostImage: HTMLImageElement | null = null;
  private onionImage: HTMLImageElement | null = null;
  private activePointerId: number | null = null;
  color = "#1a1a1a";
  size = 8;
  onionSrc: string | null = null;
  onionOn = false;
  lastSavedSrc: string | null = null;
  mouthRegion: MouthRegion | null = null;
  ghostMouthSrc: string | null = null;
  mouthShapes: MouthShape[] = [];
  activeMouthIndex = -1;
  editingMouthIndex = -1;
  onChange: (() => void) | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const view = canvas.getContext("2d");
    if (!view) throw new Error("Drawing canvas unavailable");
    this.view = view;
    this.art = document.createElement("canvas");
    this.art.width = canvas.width;
    this.art.height = canvas.height;
    const ctx = this.art.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Drawing buffer unavailable");
    this.ctx = ctx;
    this.bind();
    this.clear(false);
  }

  get currentTool(): DrawTool {
    return this.tool;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  setTool(tool: DrawTool): void {
    this.tool = tool;
    this.canvas.style.cursor = tool === "fill" ? "cell" : "crosshair";
    this.notify();
  }

  snapshot(): void {
    this.undoStack.push(this.capture());
    if (this.undoStack.length > HISTORY_LIMIT) this.undoStack.shift();
    this.redoStack = [];
    this.notify();
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.capture());
    this.restore(prev);
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.capture());
    this.restore(next);
  }

  clear(record = true): void {
    if (record) this.snapshot();
    this.ctx.clearRect(0, 0, this.art.width, this.art.height);
    this.mouthRegion = null;
    this.ghostMouthSrc = null;
    this.editingMouthIndex = -1;
    this.paint();
    this.notify();
  }

  toDataUrl(): string {
    return this.art.toDataURL("image/png");
  }

  async exportImage(kind: "jpeg" | "png" | "transparent"): Promise<Blob> {
    const canvas = document.createElement("canvas");
    canvas.width = this.art.width;
    canvas.height = this.art.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not export drawing");
    if (kind !== "transparent") {
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, canvas.width, canvas.height);
    }
    if (this.ghostMouthSrc && this.mouthRegion) {
      const ghost = await loadImage(this.ghostMouthSrc);
      ctx.drawImage(ghost, this.mouthRegion.x, this.mouthRegion.y, this.mouthRegion.w, this.mouthRegion.h);
    } else if (this.mouthRegion && this.mouthShapes.length && this.activeMouthIndex >= 0) {
      const shape = this.mouthShapes[this.activeMouthIndex];
      if (shape && this.editingMouthIndex < 0) {
        const mouth = await loadImage(shape.src);
        drawMouthInRegion(ctx, mouth, this.mouthRegion, shape);
      }
    }
    ctx.drawImage(this.art, 0, 0);
    const mime = kind === "jpeg" ? "image/jpeg" : "image/png";
    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((value) => (value ? resolve(value) : reject(new Error("Could not export drawing"))), mime, 0.92);
    });
    return blob;
  }

  async loadFromSrc(
    src: string,
    rig?: { region: MouthRegion; shapes: MouthShape[] } | null,
  ): Promise<void> {
    const img = await loadImage(src);
    this.snapshot();
    this.ctx.clearRect(0, 0, this.art.width, this.art.height);
    const scale = Math.min(this.art.width / img.width, this.art.height / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    this.ctx.drawImage(img, (this.art.width - w) / 2, (this.art.height - h) / 2, w, h);
    this.mouthRegion = rig ? { ...rig.region } : null;
    this.mouthShapes = rig ? rig.shapes.map((shape) => ({ ...shape })) : [];
    this.activeMouthIndex = this.mouthShapes.length ? 0 : -1;
    this.editingMouthIndex = -1;
    this.ghostMouthSrc = null;
    this.paint();
    this.notify();
  }

  extractRegion(region: MouthRegion): string {
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(region.w));
    canvas.height = Math.max(1, Math.round(region.h));
    const ctx = canvas.getContext("2d");
    if (!ctx) return "";
    ctx.drawImage(this.art, region.x, region.y, region.w, region.h, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  }

  bodyWithoutMouth(): string {
    if (!this.mouthRegion) return this.toDataUrl();
    const canvas = document.createElement("canvas");
    canvas.width = this.art.width;
    canvas.height = this.art.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return this.toDataUrl();
    ctx.drawImage(this.art, 0, 0);
    ctx.clearRect(this.mouthRegion.x, this.mouthRegion.y, this.mouthRegion.w, this.mouthRegion.h);
    return canvas.toDataURL("image/png");
  }

  ensureMouthRegion(): MouthRegion {
    if (this.mouthRegion) return this.mouthRegion;
    const w = Math.round(this.art.width * 0.28);
    const h = Math.round(this.art.height * 0.16);
    this.mouthRegion = {
      x: Math.round((this.art.width - w) / 2),
      y: Math.round(this.art.height * 0.58),
      w,
      h,
    };
    return this.mouthRegion;
  }

  saveMouthShape(): boolean {
    if (!this.mouthRegion) return false;
    this.snapshot();
    const src = this.extractRegion(this.mouthRegion);
    if (this.editingMouthIndex >= 0 && this.editingMouthIndex < this.mouthShapes.length) {
      const current = this.mouthShapes[this.editingMouthIndex]!;
      this.mouthShapes[this.editingMouthIndex] = { ...current, src, offsetX: 0, offsetY: 0, scale: 1 };
      this.activeMouthIndex = this.editingMouthIndex;
    } else {
      this.mouthShapes.push({
        id: `mouth_${Math.random().toString(36).slice(2, 9)}`,
        name: `Mouth ${this.mouthShapes.length + 1}`,
        src,
        sound: "auto",
        offsetX: 0,
        offsetY: 0,
        scale: 1,
      });
      this.activeMouthIndex = this.mouthShapes.length - 1;
      this.editingMouthIndex = -1;
    }
    this.notify();
    return true;
  }

  async importMouthShapes(files: File[]): Promise<number> {
    const images = files.filter((file) => file.type.startsWith("image/") || /\.(png|webp|svg|jpe?g|gif)$/i.test(file.name));
    if (!images.length) return 0;
    this.snapshot();
    const region = this.ensureMouthRegion();
    let added = 0;
    for (const file of images) {
      const src = await fitMouthImage(file, region);
      if (!src) continue;
      const base = file.name.replace(/\.[^.]+$/, "").trim() || `Mouth ${this.mouthShapes.length + 1}`;
      this.mouthShapes.push({
        id: `mouth_${Math.random().toString(36).slice(2, 9)}`,
        name: base.slice(0, 40),
        src,
        sound: "auto",
        offsetX: 0,
        offsetY: 0,
        scale: 1,
      });
      added += 1;
    }
    if (added) this.activeMouthIndex = this.mouthShapes.length - 1;
    this.editingMouthIndex = -1;
    this.paint();
    this.notify();
    return added;
  }

  setMouthSound(index: number, sound: MouthSoundTag): void {
    const shape = this.mouthShapes[index];
    if (!shape) return;
    this.snapshot();
    this.mouthShapes[index] = { ...shape, sound };
    this.notify();
  }

  currentMouthTransform(): MouthTransform {
    const index = this.editingMouthIndex >= 0 ? this.editingMouthIndex : this.activeMouthIndex;
    return mouthTransformOf(this.mouthShapes[index]);
  }

  async setMouthTransform(partial: Partial<MouthTransform>, record = true): Promise<void> {
    const index = this.editingMouthIndex >= 0 ? this.editingMouthIndex : this.activeMouthIndex;
    const shape = this.mouthShapes[index];
    if (!shape) return;
    if (record) this.snapshot();
    const next = { ...mouthTransformOf(shape), ...partial };
    this.mouthShapes[index] = { ...shape, ...next };
    if (this.editingMouthIndex === index) await this.redrawEditingMouth();
    this.notify();
  }

  async resetMouthTransform(): Promise<void> {
    await this.setMouthTransform({ offsetX: 0, offsetY: 0, scale: 1 }, true);
  }

  applyMouthTransformToAll(): void {
    const current = this.currentMouthTransform();
    if (!this.mouthShapes.length) return;
    this.snapshot();
    this.mouthShapes = this.mouthShapes.map((shape) => ({ ...shape, ...current }));
    this.notify();
  }

  private async redrawEditingMouth(): Promise<void> {
    const shape = this.mouthShapes[this.editingMouthIndex];
    if (!shape || !this.mouthRegion) return;
    const img = await loadImage(shape.src);
    const region = this.mouthRegion;
    this.ctx.clearRect(region.x, region.y, region.w, region.h);
    drawMouthInRegion(this.ctx, img, region, shape);
    this.paint();
  }

  clearMouthZone(): void {
    if (!this.mouthRegion) return;
    this.snapshot();
    this.ghostMouthSrc = this.extractRegion(this.mouthRegion);
    this.ctx.clearRect(this.mouthRegion.x, this.mouthRegion.y, this.mouthRegion.w, this.mouthRegion.h);
    this.editingMouthIndex = -1;
    this.paint();
    this.notify();
  }

  async editMouthShape(index: number): Promise<void> {
    const shape = this.mouthShapes[index];
    if (!shape || !this.mouthRegion) return;
    const img = await loadImage(shape.src);
    this.snapshot();
    const region = this.mouthRegion;
    this.ctx.clearRect(region.x, region.y, region.w, region.h);
    drawMouthInRegion(this.ctx, img, region, shape);
    this.activeMouthIndex = index;
    this.editingMouthIndex = index;
    this.ghostMouthSrc = null;
    this.setTool("pen");
    this.paint();
    this.notify();
  }

  selectMouthShape(index: number): void {
    void this.editMouthShape(index);
  }

  deleteMouthShape(index: number): void {
    if (index < 0 || index >= this.mouthShapes.length) return;
    this.snapshot();
    this.mouthShapes.splice(index, 1);
    if (this.mouthShapes.length === 0) {
      this.activeMouthIndex = -1;
      this.editingMouthIndex = -1;
    } else {
      this.activeMouthIndex = Math.min(index, this.mouthShapes.length - 1);
      if (this.editingMouthIndex === index) this.editingMouthIndex = -1;
      else if (this.editingMouthIndex > index) this.editingMouthIndex -= 1;
    }
    this.notify();
  }

  setOnion(src: string | null, on: boolean): void {
    this.onionSrc = src;
    this.onionOn = on;
    this.paint();
  }

  fillAt(x: number, y: number): void {
    const px = Math.max(0, Math.min(this.art.width - 1, Math.floor(x)));
    const py = Math.max(0, Math.min(this.art.height - 1, Math.floor(y)));
    this.snapshot();
    floodFill(this.ctx, px, py, this.color);
    this.paint();
    this.notify();
  }

  paint(): void {
    const onion = this.onionOn ? this.cachedImage(this.onionSrc, "onion") : null;
    const ghost = this.ghostMouthSrc ? this.cachedImage(this.ghostMouthSrc, "ghost") : null;
    this.view.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (onion) {
      this.view.save();
      this.view.globalAlpha = 0.22;
      this.view.drawImage(onion, 0, 0, this.canvas.width, this.canvas.height);
      this.view.restore();
    }
    this.view.drawImage(this.art, 0, 0);
    if (ghost && this.mouthRegion) {
      this.view.save();
      this.view.globalAlpha = 0.28;
      this.view.drawImage(ghost, this.mouthRegion.x, this.mouthRegion.y, this.mouthRegion.w, this.mouthRegion.h);
      this.view.restore();
    }
    this.drawMouthOverlay();
  }

  private capture(): StudioSnapshot {
    return {
      pixels: this.ctx.getImageData(0, 0, this.art.width, this.art.height),
      mouthRegion: this.mouthRegion ? { ...this.mouthRegion } : null,
      ghostMouthSrc: this.ghostMouthSrc,
      mouthShapes: this.mouthShapes.map((shape) => ({ ...shape })),
      activeMouthIndex: this.activeMouthIndex,
      editingMouthIndex: this.editingMouthIndex,
      tool: this.tool,
    };
  }

  private restore(snapshot: StudioSnapshot): void {
    this.ctx.putImageData(snapshot.pixels, 0, 0);
    this.mouthRegion = snapshot.mouthRegion ? { ...snapshot.mouthRegion } : null;
    this.ghostMouthSrc = snapshot.ghostMouthSrc;
    this.mouthShapes = snapshot.mouthShapes.map((shape) => ({ ...shape }));
    this.activeMouthIndex = snapshot.activeMouthIndex;
    this.editingMouthIndex = snapshot.editingMouthIndex;
    this.tool = snapshot.tool;
    this.lasso = [];
    this.drawing = false;
    this.paint();
    this.notify();
  }

  private notify(): void {
    this.onChange?.();
  }

  private cachedImage(src: string | null, kind: "ghost" | "onion"): HTMLImageElement | null {
    if (!src) {
      if (kind === "ghost") this.ghostImage = null;
      else this.onionImage = null;
      return null;
    }
    const current = kind === "ghost" ? this.ghostImage : this.onionImage;
    if (current && current.dataset.src === src) {
      return current.complete && current.naturalWidth > 0 ? current : null;
    }
    const img = new Image();
    img.dataset.src = src;
    img.onload = () => this.paint();
    img.src = src;
    if (kind === "ghost") this.ghostImage = img;
    else this.onionImage = img;
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  private drawMouthOverlay(): void {
    if (this.mouthRegion) {
      this.view.save();
      this.view.strokeStyle = "#e23b3b";
      this.view.lineWidth = 2;
      this.view.setLineDash([6, 4]);
      this.view.strokeRect(this.mouthRegion.x, this.mouthRegion.y, this.mouthRegion.w, this.mouthRegion.h);
      this.view.restore();
    }
    if (this.lasso.length > 1) {
      this.view.save();
      this.view.strokeStyle = "#e23b3b";
      this.view.lineWidth = 2;
      this.view.beginPath();
      this.view.moveTo(this.lasso[0]!.x, this.lasso[0]!.y);
      for (const point of this.lasso) this.view.lineTo(point.x, point.y);
      this.view.stroke();
      this.view.restore();
    }
  }

  private point(event: PointerEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * this.canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * this.canvas.height,
    };
  }

  private bind(): void {
    this.canvas.style.touchAction = "none";
    this.canvas.style.cursor = "crosshair";
    this.canvas.addEventListener("pointerdown", (event) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.preventDefault();
      this.activePointerId = event.pointerId;
      try {
        this.canvas.setPointerCapture(event.pointerId);
      } catch {
        /* Some Android WebView builds reject capture for pen/touch. */
      }
      const p = this.point(event);
      if (this.tool === "fill") {
        this.fillAt(p.x, p.y);
        return;
      }
      if (this.tool === "lasso") {
        this.snapshot();
        this.lasso = [p];
        this.drawing = true;
        this.paint();
        return;
      }
      this.snapshot();
      this.drawing = true;
      this.lastX = p.x;
      this.lastY = p.y;
      this.strokeTo(p.x, p.y);
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (!this.drawing) return;
      if (this.activePointerId !== null && event.pointerId !== this.activePointerId) return;
      event.preventDefault();
      if (this.tool === "lasso") {
        this.lasso.push(this.point(event));
        this.paint();
        return;
      }
      if (this.tool === "fill") return;
      const points = event.getCoalescedEvents?.() ?? [event];
      for (const point of points) {
        const p = this.point(point);
        this.strokeTo(p.x, p.y);
      }
    });
    const end = (event: PointerEvent) => {
      if (this.activePointerId !== null && event.pointerId !== this.activePointerId) return;
      if (!this.drawing) {
        this.activePointerId = null;
        return;
      }
      if (this.tool === "lasso" && this.lasso.length > 2) {
        const xs = this.lasso.map((p) => p.x);
        const ys = this.lasso.map((p) => p.y);
        const x = Math.max(0, Math.min(...xs));
        const y = Math.max(0, Math.min(...ys));
        const w = Math.min(this.art.width - x, Math.max(...xs) - x);
        const h = Math.min(this.art.height - y, Math.max(...ys) - y);
        if (w > 6 && h > 6) this.mouthRegion = { x, y, w, h };
      }
      this.lasso = [];
      this.drawing = false;
      this.activePointerId = null;
      this.paint();
      this.notify();
    };
    this.canvas.addEventListener("pointerup", end);
    this.canvas.addEventListener("pointercancel", end);
    this.canvas.addEventListener("lostpointercapture", end);
  }

  private strokeTo(x: number, y: number): void {
    this.ctx.save();
    this.ctx.lineCap = "round";
    this.ctx.lineJoin = "round";
    this.ctx.lineWidth = this.size;
    if (this.tool === "eraser") {
      this.ctx.globalCompositeOperation = "destination-out";
      this.ctx.strokeStyle = "rgba(0,0,0,1)";
    } else {
      this.ctx.globalCompositeOperation = "source-over";
      this.ctx.strokeStyle = this.color;
    }
    this.ctx.beginPath();
    this.ctx.moveTo(this.lastX, this.lastY);
    this.ctx.lineTo(x, y);
    this.ctx.stroke();
    this.ctx.restore();
    this.lastX = x;
    this.lastY = y;
    this.paint();
  }
}

function parseColor(color: string): [number, number, number, number] {
  const hex = color.trim();
  if (hex.startsWith("#") && (hex.length === 7 || hex.length === 4)) {
    if (hex.length === 4) {
      const r = Number.parseInt(hex[1]! + hex[1]!, 16);
      const g = Number.parseInt(hex[2]! + hex[2]!, 16);
      const b = Number.parseInt(hex[3]! + hex[3]!, 16);
      return [r, g, b, 255];
    }
    return [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
      255,
    ];
  }
  return [26, 26, 26, 255];
}

function colorDistance(
  data: Uint8ClampedArray,
  index: number,
  r: number,
  g: number,
  b: number,
  a: number,
): number {
  const dr = data[index]! - r;
  const dg = data[index + 1]! - g;
  const db = data[index + 2]! - b;
  const da = data[index + 3]! - a;
  return Math.sqrt(dr * dr + dg * dg + db * db + da * da);
}

function isTransparent(data: Uint8ClampedArray, index: number): boolean {
  return data[index + 3]! < 12;
}

function matchesSeed(
  data: Uint8ClampedArray,
  index: number,
  sr: number,
  sg: number,
  sb: number,
  sa: number,
): boolean {
  if (sa < 12 && isTransparent(data, index)) return true;
  return colorDistance(data, index, sr, sg, sb, sa) <= FILL_TOLERANCE;
}

function isOutlinePixel(data: Uint8ClampedArray, index: number): boolean {
  const a = data[index + 3]!;
  if (a < 140) return false;
  const lum = 0.2126 * data[index]! + 0.7152 * data[index + 1]! + 0.0722 * data[index + 2]!;
  return lum < 70;
}

function floodFill(ctx: CanvasRenderingContext2D, sx: number, sy: number, color: string): void {
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const start = (sy * width + sx) * 4;
  const sr = data[start]!;
  const sg = data[start + 1]!;
  const sb = data[start + 2]!;
  const sa = data[start + 3]!;
  const [fr, fg, fb, fa] = parseColor(color);
  if (sa >= 12 && colorDistance(data, start, fr, fg, fb, fa) <= 4) return;

  const filled = new Uint8Array(width * height);
  const stack: number[] = [sx, sy];

  const tryPush = (x: number, y: number) => {
    if (x < 0 || y < 0 || x >= width || y >= height) return;
    const id = y * width + x;
    if (filled[id]) return;
    if (!matchesSeed(data, id * 4, sr, sg, sb, sa)) return;
    stack.push(x, y);
  };

  while (stack.length) {
    const y = stack.pop()!;
    let x = stack.pop()!;
    let left = x;
    while (left >= 0 && !filled[y * width + left] && matchesSeed(data, (y * width + left) * 4, sr, sg, sb, sa)) {
      left -= 1;
    }
    left += 1;
    let right = x;
    while (right < width && !filled[y * width + right] && matchesSeed(data, (y * width + right) * 4, sr, sg, sb, sa)) {
      right += 1;
    }
    right -= 1;
    for (let i = left; i <= right; i += 1) {
      const id = y * width + i;
      filled[id] = 1;
      const p = id * 4;
      data[p] = fr;
      data[p + 1] = fg;
      data[p + 2] = fb;
      data[p + 3] = fa;
      tryPush(i, y - 1);
      tryPush(i, y + 1);
    }
  }

  for (let pass = 0; pass < 2; pass += 1) {
    const next = filled.slice();
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const id = y * width + x;
        if (filled[id]) continue;
        const neighbors = [
          x > 0 ? filled[id - 1] : 0,
          x < width - 1 ? filled[id + 1] : 0,
          y > 0 ? filled[id - width] : 0,
          y < height - 1 ? filled[id + width] : 0,
        ];
        if (!neighbors.some(Boolean)) continue;
        const p = id * 4;
        if (isOutlinePixel(data, p)) continue;
        const dist = sa < 12 && isTransparent(data, p) ? 0 : colorDistance(data, p, sr, sg, sb, sa);
        if (dist > FILL_FRINGE && data[p + 3]! > 40) continue;
        const t = Math.max(0.35, 1 - dist / FILL_FRINGE);
        data[p] = Math.round(data[p]! * (1 - t) + fr * t);
        data[p + 1] = Math.round(data[p + 1]! * (1 - t) + fg * t);
        data[p + 2] = Math.round(data[p + 2]! * (1 - t) + fb * t);
        data[p + 3] = Math.max(data[p + 3]!, Math.round(fa * t));
        next[id] = 1;
      }
    }
    filled.set(next);
  }

  ctx.putImageData(image, 0, 0);
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load drawing"));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read image"));
    reader.readAsDataURL(file);
  });
}

async function fitMouthImage(file: File, region: MouthRegion): Promise<string> {
  const src = await readFileAsDataUrl(file);
  const img = await loadImage(src);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(region.w));
  canvas.height = Math.max(1, Math.round(region.h));
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / Math.max(1, img.width), canvas.height / Math.max(1, img.height));
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  return canvas.toDataURL("image/png");
}
