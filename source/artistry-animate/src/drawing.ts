import { drawMouthInRegion, mouthBox, mouthTransformOf, type MouthTransform } from "./mouth-layout";
import { coverMouthDrawing, knockoutMouthBackground, repairMouthHole } from "./mouth-cover";
import type { MouthRegion, MouthShape, MouthSoundTag } from "./types";

export type DrawTool = "pen" | "eraser" | "lasso" | "fill";

export interface PasteLayer {
  id: string;
  src: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface StudioSnapshot {
  pixels: ImageData;
  mouthRegion: MouthRegion | null;
  ghostMouthSrc: string | null;
  mouthShapes: MouthShape[];
  activeMouthIndex: number;
  editingMouthIndex: number;
  tool: DrawTool;
  layers: PasteLayer[];
  selectedLayerId: string | null;
}

interface PointerSample {
  x: number;
  y: number;
  pressure: number;
  pointerType: string;
}

const HISTORY_LIMIT = 32;
const FILL_TOLERANCE = 56;
const FILL_FRINGE = 108;
const MAX_ZOOM = 8;
const MIN_OPACITY = 0.05;

export class DrawingPad {
  readonly canvas: HTMLCanvasElement;
  readonly viewport: HTMLElement;
  private view: CanvasRenderingContext2D;
  private art: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private stroke: HTMLCanvasElement;
  private strokeCtx: CanvasRenderingContext2D;
  private preview: HTMLCanvasElement;
  private previewCtx: CanvasRenderingContext2D;
  private drawing = false;
  private stroking = false;
  private tool: DrawTool = "pen";
  private lastX = 0;
  private lastY = 0;
  private lastWidth = 8;
  private undoStack: StudioSnapshot[] = [];
  private redoStack: StudioSnapshot[] = [];
  private lasso: { x: number; y: number }[] = [];
  private ghostImage: HTMLImageElement | null = null;
  private onionImage: HTMLImageElement | null = null;
  private activePointerId: number | null = null;
  private pointers = new Map<number, { x: number; y: number; type: string }>();
  private panning = false;
  private pinching = false;
  private panLastX = 0;
  private panLastY = 0;
  private pinchStartDist = 0;
  private pinchStartZoom = 1;
  private pinchWorldX = 0;
  private pinchWorldY = 0;
  private spacePan = false;
  color = "#1a1a1a";
  size = 8;
  artRevision = 0;
  opacity = 1;
  pressureEnabled = true;
  handMode = false;
  onionSrc: string | null = null;
  onionOn = false;
  showMouthGuide = true;
  lastSavedSrc: string | null = null;
  mouthRegion: MouthRegion | null = null;
  ghostMouthSrc: string | null = null;
  mouthShapes: MouthShape[] = [];
  activeMouthIndex = -1;
  editingMouthIndex = -1;
  layers: PasteLayer[] = [];
  selectedLayerId: string | null = null;
  lockShape = false;
  private layerImages = new Map<string, HTMLImageElement>();
  private layerDrag: { mode: "move" | "resize" | "rotate"; id: string; startX: number; startY: number; orig: PasteLayer; origRotation: number } | null = null;
  onChange: (() => void) | null = null;
  onViewChange: (() => void) | null = null;
  zoom = 1;
  panX = 0;
  panY = 0;
  fitScale = 1;
  fitted = true;

  constructor(canvas: HTMLCanvasElement, viewport: HTMLElement) {
    this.canvas = canvas;
    this.viewport = viewport;
    const view = canvas.getContext("2d");
    if (!view) throw new Error("Drawing canvas unavailable");
    this.view = view;
    this.art = document.createElement("canvas");
    this.art.width = canvas.width;
    this.art.height = canvas.height;
    const ctx = this.art.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Drawing buffer unavailable");
    this.ctx = ctx;
    this.stroke = document.createElement("canvas");
    this.stroke.width = canvas.width;
    this.stroke.height = canvas.height;
    const strokeCtx = this.stroke.getContext("2d");
    if (!strokeCtx) throw new Error("Stroke buffer unavailable");
    this.strokeCtx = strokeCtx;
    this.preview = document.createElement("canvas");
    this.preview.width = canvas.width;
    this.preview.height = canvas.height;
    const previewCtx = this.preview.getContext("2d");
    if (!previewCtx) throw new Error("Preview buffer unavailable");
    this.previewCtx = previewCtx;
    this.bind();
    this.clear(false);
    this.fitView();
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

  get zoomPercent(): number {
    return Math.round(this.zoom * 100);
  }

  get canvasPixelSize(): { width: number; height: number } {
    return { width: this.art.width, height: this.art.height };
  }

  setTool(tool: DrawTool): void {
    this.tool = tool;
    this.handMode = false;
    this.updateCursor();
    this.notify();
  }

  setHandMode(on: boolean): void {
    this.handMode = on;
    this.updateCursor();
    this.notify();
  }

  setSpacePan(on: boolean): void {
    this.spacePan = on;
    this.updateCursor();
  }

  setOpacity(value: number): void {
    this.opacity = Math.max(MIN_OPACITY, Math.min(1, value));
  }

  setPressureEnabled(on: boolean): void {
    this.pressureEnabled = on;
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
    this.artRevision += 1;
    this.clearStroke();
    this.mouthRegion = null;
    this.ghostMouthSrc = null;
    this.editingMouthIndex = -1;
    this.layers = [];
    this.selectedLayerId = null;
    this.paint();
    this.notify();
  }

  toDataUrl(): string {
    this.commitStroke();
    this.flattenLayers();
    return this.art.toDataURL("image/png");
  }

  async addPasteLayer(src: string): Promise<void> {
    const img = await loadImage(src);
    img.dataset.src = src;
    this.snapshot();
    const max = Math.min(this.art.width, this.art.height) * 0.55;
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const w = Math.max(24, img.width * scale);
    const h = Math.max(24, img.height * scale);
    const layer: PasteLayer = {
      id: `layer_${Math.random().toString(36).slice(2, 9)}`,
      src,
      x: (this.art.width - w) / 2,
      y: (this.art.height - h) / 2,
      w,
      h,
    };
    this.layers.push(layer);
    this.layerImages.set(layer.id, img);
    this.selectedLayerId = layer.id;
    this.artRevision += 1;
    this.paint();
    this.notify();
  }

  selectedLayer(): PasteLayer | null {
    return this.layers.find((layer) => layer.id === this.selectedLayerId) ?? null;
  }

  async replaceSelectedLayerSrc(src: string): Promise<void> {
    const layer = this.selectedLayer();
    if (!layer) return;
    const img = await loadImage(src);
    img.dataset.src = src;
    this.snapshot();
    layer.src = src;
    this.layerImages.set(layer.id, img);
    this.artRevision += 1;
    this.paint();
    this.notify();
  }

  flattenLayers(): void {
    if (!this.layers.length) return;
    for (const layer of this.layers) {
      const img = this.layerImage(layer);
      if (img) this.ctx.drawImage(img, layer.x, layer.y, layer.w, layer.h);
    }
    this.layers = [];
    this.selectedLayerId = null;
    this.artRevision += 1;
  }

  async exportImage(kind: "jpeg" | "png" | "transparent"): Promise<Blob> {
    this.commitStroke();
    const canvas = document.createElement("canvas");
    canvas.width = this.art.width;
    canvas.height = this.art.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Could not export drawing");
    this.flattenLayers();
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
    this.artRevision += 1;
    this.mouthRegion = rig ? { ...rig.region } : null;
    this.mouthShapes = rig ? rig.shapes.map((shape) => ({ ...shape })) : [];
    this.activeMouthIndex = this.mouthShapes.length ? 0 : -1;
    this.editingMouthIndex = -1;
    this.ghostMouthSrc = null;
    this.layers = [];
    this.selectedLayerId = null;
    this.paint();
    this.notify();
  }

  extractRegion(region: MouthRegion): string {
    this.commitStroke();
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(region.w));
    canvas.height = Math.max(1, Math.round(region.h));
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return "";
    ctx.drawImage(this.art, region.x, region.y, region.w, region.h, 0, 0, canvas.width, canvas.height);
    knockoutMouthBackground(ctx);
    return canvas.toDataURL("image/png");
  }

  bodyWithoutMouth(): string {
    this.commitStroke();
    this.flattenLayers();
    if (!this.mouthRegion) return this.toDataUrl();
    const canvas = document.createElement("canvas");
    canvas.width = this.art.width;
    canvas.height = this.art.height;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return this.toDataUrl();
    ctx.drawImage(this.art, 0, 0);
    coverMouthDrawing(ctx, this.mouthRegion);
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
    this.commitStroke();
    this.snapshot();
    const src = this.extractRegion(this.mouthRegion);
    if (this.editingMouthIndex >= 0 && this.editingMouthIndex < this.mouthShapes.length) {
      const current = this.mouthShapes[this.editingMouthIndex]!;
      this.mouthShapes[this.editingMouthIndex] = { ...current, src, offsetX: 0, offsetY: 0, scale: 1, rotation: 0 };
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
        rotation: 0,
      });
      this.activeMouthIndex = this.mouthShapes.length - 1;
      this.editingMouthIndex = -1;
    }
    this.artRevision += 1;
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
        rotation: 0,
      });
      added += 1;
    }
    if (added) this.activeMouthIndex = this.mouthShapes.length - 1;
    this.editingMouthIndex = -1;
    if (added) this.artRevision += 1;
    this.paint();
    this.notify();
    return added;
  }

  setMouthSound(index: number, sound: MouthSoundTag): void {
    const shape = this.mouthShapes[index];
    if (!shape) return;
    this.snapshot();
    this.mouthShapes[index] = { ...shape, sound };
    this.artRevision += 1;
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
    this.artRevision += 1;
    if (this.editingMouthIndex === index) await this.redrawEditingMouth();
    else this.paint();
    this.notify();
  }

  async resetMouthTransform(): Promise<void> {
    await this.setMouthTransform({ offsetX: 0, offsetY: 0, scale: 1, rotation: 0 }, true);
  }

  applyMouthTransformToAll(): void {
    const current = this.currentMouthTransform();
    if (!this.mouthShapes.length) return;
    this.snapshot();
    this.mouthShapes = this.mouthShapes.map((shape) => ({ ...shape, ...current }));
    this.artRevision += 1;
    this.notify();
  }

  private async redrawEditingMouth(): Promise<void> {
    const shape = this.mouthShapes[this.editingMouthIndex];
    if (!shape || !this.mouthRegion) return;
    const img = await loadImage(shape.src);
    const current = this.mouthShapes[this.editingMouthIndex];
    if (!current || !this.mouthRegion) return;
    const region = this.mouthRegion;
    const pad = Math.ceil(Math.max(region.w, region.h) * 0.6);
    coverMouthDrawing(this.ctx, {
      x: Math.max(0, region.x - pad),
      y: Math.max(0, region.y - pad),
      w: region.w + pad * 2,
      h: region.h + pad * 2,
    });
    drawMouthInRegion(this.ctx, img, region, current);
    this.paint();
  }

  clearMouthZone(): void {
    if (!this.mouthRegion) return;
    this.snapshot();
    this.ghostMouthSrc = this.extractRegion(this.mouthRegion);
    coverMouthDrawing(this.ctx, this.mouthRegion);
    this.artRevision += 1;
    this.editingMouthIndex = -1;
    this.paint();
    this.notify();
  }

  async editMouthShape(index: number): Promise<void> {
    const shape = this.mouthShapes[index];
    if (!shape || !this.mouthRegion) return;
    const img = await loadImage(shape.src);
    const current = this.mouthShapes[index];
    if (!current || !this.mouthRegion) return;
    this.snapshot();
    const region = this.mouthRegion;
    coverMouthDrawing(this.ctx, region);
    drawMouthInRegion(this.ctx, img, region, current);
    this.artRevision += 1;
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
    this.artRevision += 1;
    this.notify();
  }

  setOnion(src: string | null, on: boolean): void {
    this.onionSrc = src;
    this.onionOn = on;
    this.paint();
  }

  fillAt(x: number, y: number): void {
    this.commitStroke();
    const px = Math.max(0, Math.min(this.art.width - 1, Math.floor(x)));
    const py = Math.max(0, Math.min(this.art.height - 1, Math.floor(y)));
    this.snapshot();
    floodFill(this.ctx, px, py, this.color, this.opacity);
    this.artRevision += 1;
    if (this.mouthRegion) repairMouthHole(this.ctx, this.mouthRegion);
    this.paint();
    this.notify();
  }

  fitView(): void {
    this.measureFit();
    this.zoom = this.fitScale;
    this.fitted = true;
    this.centerCanvas();
    this.applyView();
  }

  zoomBy(factor: number, clientX?: number, clientY?: number): void {
    const rect = this.viewport.getBoundingClientRect();
    const x = clientX ?? rect.left + rect.width / 2;
    const y = clientY ?? rect.top + rect.height / 2;
    this.zoomAt(x, y, this.zoom * factor);
  }

  zoomAt(clientX: number, clientY: number, nextZoom: number): void {
    this.measureFit();
    const rect = this.viewport.getBoundingClientRect();
    const vx = clientX - rect.left;
    const vy = clientY - rect.top;
    const worldX = (vx - this.panX) / this.zoom;
    const worldY = (vy - this.panY) / this.zoom;
    this.zoom = Math.max(this.fitScale, Math.min(MAX_ZOOM, nextZoom));
    this.fitted = Math.abs(this.zoom - this.fitScale) < 0.001;
    this.panX = vx - worldX * this.zoom;
    this.panY = vy - worldY * this.zoom;
    this.clampPan();
    this.applyView();
  }

  panBy(dx: number, dy: number): void {
    this.panX += dx;
    this.panY += dy;
    this.fitted = false;
    this.clampPan();
    this.applyView();
  }

  refreshView(): void {
    const wasFit = this.fitted;
    this.measureFit();
    if (wasFit) this.fitView();
    else {
      this.zoom = Math.max(this.fitScale, Math.min(MAX_ZOOM, this.zoom));
      this.clampPan();
      this.applyView();
    }
  }

  paint(): void {
    const onion = this.onionOn ? this.cachedImage(this.onionSrc, "onion") : null;
    const ghost = this.ghostMouthSrc ? this.cachedImage(this.ghostMouthSrc, "ghost") : null;
    this.previewCtx.clearRect(0, 0, this.preview.width, this.preview.height);
    if (onion) {
      this.previewCtx.save();
      this.previewCtx.globalAlpha = 0.22;
      const scale = Math.min(this.preview.width / onion.width, this.preview.height / onion.height);
      const w = onion.width * scale;
      const h = onion.height * scale;
      this.previewCtx.drawImage(onion, (this.preview.width - w) / 2, (this.preview.height - h) / 2, w, h);
      this.previewCtx.restore();
    }
    this.previewCtx.drawImage(this.art, 0, 0);
    this.paintLayers(this.previewCtx);
    if (this.stroking) {
      this.previewCtx.save();
      if (this.tool === "eraser") {
        this.previewCtx.globalCompositeOperation = "destination-out";
        this.previewCtx.globalAlpha = 1;
      } else {
        this.previewCtx.globalCompositeOperation = "source-over";
        this.previewCtx.globalAlpha = this.opacity;
      }
      this.previewCtx.drawImage(this.stroke, 0, 0);
      this.previewCtx.restore();
    }
    if (ghost && this.mouthRegion) {
      this.previewCtx.save();
      this.previewCtx.globalAlpha = 0.28;
      this.previewCtx.drawImage(ghost, this.mouthRegion.x, this.mouthRegion.y, this.mouthRegion.w, this.mouthRegion.h);
      this.previewCtx.restore();
    }
    this.view.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.view.drawImage(this.preview, 0, 0);
    this.drawMouthOverlay();
  }

  sampleArtPixel(x: number, y: number): [number, number, number, number] {
    this.commitStroke();
    const px = Math.max(0, Math.min(this.art.width - 1, Math.floor(x)));
    const py = Math.max(0, Math.min(this.art.height - 1, Math.floor(y)));
    const data = this.ctx.getImageData(px, py, 1, 1).data;
    return [data[0]!, data[1]!, data[2]!, data[3]!];
  }

  canvasPointFromClient(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / Math.max(1, rect.width)) * this.canvas.width,
      y: ((clientY - rect.top) / Math.max(1, rect.height)) * this.canvas.height,
    };
  }

  private capture(): StudioSnapshot {
    this.commitStroke();
    return {
      pixels: this.ctx.getImageData(0, 0, this.art.width, this.art.height),
      mouthRegion: this.mouthRegion ? { ...this.mouthRegion } : null,
      ghostMouthSrc: this.ghostMouthSrc,
      mouthShapes: this.mouthShapes.map((shape) => ({ ...shape })),
      activeMouthIndex: this.activeMouthIndex,
      editingMouthIndex: this.editingMouthIndex,
      tool: this.tool,
      layers: this.layers.map((layer) => ({ ...layer })),
      selectedLayerId: this.selectedLayerId,
    };
  }

  private restore(snapshot: StudioSnapshot): void {
    this.ctx.putImageData(snapshot.pixels, 0, 0);
    this.artRevision += 1;
    this.mouthRegion = snapshot.mouthRegion ? { ...snapshot.mouthRegion } : null;
    this.ghostMouthSrc = snapshot.ghostMouthSrc;
    this.mouthShapes = snapshot.mouthShapes.map((shape) => ({ ...shape }));
    this.activeMouthIndex = snapshot.activeMouthIndex;
    this.editingMouthIndex = snapshot.editingMouthIndex;
    this.tool = snapshot.tool;
    this.layers = snapshot.layers.map((layer) => ({ ...layer }));
    this.selectedLayerId = snapshot.selectedLayerId;
    this.lasso = [];
    this.drawing = false;
    this.clearStroke();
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

  private layerImage(layer: PasteLayer): HTMLImageElement | null {
    const cached = this.layerImages.get(layer.id);
    if (cached && cached.dataset.src === layer.src) {
      return cached.complete && cached.naturalWidth > 0 ? cached : null;
    }
    const img = new Image();
    img.dataset.src = layer.src;
    img.onload = () => this.paint();
    img.src = layer.src;
    this.layerImages.set(layer.id, img);
    return img.complete && img.naturalWidth > 0 ? img : null;
  }

  private paintLayers(ctx: CanvasRenderingContext2D): void {
    for (const layer of this.layers) {
      const img = this.layerImage(layer);
      if (img) ctx.drawImage(img, layer.x, layer.y, layer.w, layer.h);
    }
  }

  private selectedMouthShape(): MouthShape | null {
    const index = this.editingMouthIndex >= 0 ? this.editingMouthIndex : this.activeMouthIndex;
    return index >= 0 ? this.mouthShapes[index] ?? null : null;
  }

  mouthRotateHandle(): { x: number; y: number } | null {
    if (!this.mouthRegion || !this.showMouthGuide || !this.selectedMouthShape()) return null;
    const box = mouthBox(this.mouthRegion, this.selectedMouthShape() ?? undefined);
    const rad = (box.rotation * Math.PI) / 180;
    const reach = box.h / 2 + 22;
    return {
      x: box.cx + Math.sin(rad) * reach,
      y: box.cy - Math.cos(rad) * reach,
    };
  }

  private hitMouthRotate(x: number, y: number): boolean {
    const handle = this.mouthRotateHandle();
    return Boolean(handle && Math.hypot(x - handle.x, y - handle.y) <= 16);
  }

  private layerAt(x: number, y: number): PasteLayer | null {
    for (let i = this.layers.length - 1; i >= 0; i -= 1) {
      const layer = this.layers[i]!;
      if (x >= layer.x && x <= layer.x + layer.w && y >= layer.y && y <= layer.y + layer.h) return layer;
    }
    return null;
  }

  private hitLayerResize(layer: PasteLayer, x: number, y: number): boolean {
    return Math.hypot(x - (layer.x + layer.w), y - (layer.y + layer.h)) <= 16;
  }

  layerLockHandle(layer: PasteLayer): { x: number; y: number } {
    return { x: layer.x + layer.w, y: Math.max(14, layer.y) };
  }

  private hitLayerLock(x: number, y: number): boolean {
    const layer = this.selectedLayer();
    if (!layer) return false;
    const handle = this.layerLockHandle(layer);
    return Math.hypot(x - handle.x, y - handle.y) <= 18;
  }

  private drawMouthOverlay(): void {
    const shape = this.selectedMouthShape();
    if (this.mouthRegion && this.showMouthGuide) {
      this.view.save();
      this.view.strokeStyle = "#e23b3b";
      this.view.lineWidth = 2;
      this.view.setLineDash([6, 4]);
      if (shape) {
        const box = mouthBox(this.mouthRegion, shape);
        this.view.translate(box.cx, box.cy);
        this.view.rotate((box.rotation * Math.PI) / 180);
        this.view.strokeRect(-box.w / 2, -box.h / 2, box.w, box.h);
        const handle = this.mouthRotateHandle();
        if (handle) {
          this.view.setTransform(1, 0, 0, 1, 0, 0);
          this.view.setLineDash([]);
          this.view.fillStyle = "#e23b3b";
          this.view.beginPath();
          this.view.arc(handle.x, handle.y, 8, 0, Math.PI * 2);
          this.view.fill();
        }
      } else {
        this.view.strokeRect(this.mouthRegion.x, this.mouthRegion.y, this.mouthRegion.w, this.mouthRegion.h);
      }
      this.view.restore();
    }
    const layer = this.selectedLayer();
    if (layer) {
      this.view.save();
      this.view.strokeStyle = "#1f6feb";
      this.view.lineWidth = 2;
      this.view.setLineDash([5, 4]);
      this.view.strokeRect(layer.x, layer.y, layer.w, layer.h);
      this.view.setLineDash([]);
      this.view.fillStyle = "#1f6feb";
      this.view.fillRect(layer.x + layer.w - 7, layer.y + layer.h - 7, 14, 14);
      const lock = this.layerLockHandle(layer);
      this.view.fillStyle = this.lockShape ? "#1f6feb" : "#ffffff";
      this.view.strokeStyle = "#1f6feb";
      this.view.lineWidth = 2;
      this.view.beginPath();
      this.view.arc(lock.x, lock.y, 13, 0, Math.PI * 2);
      this.view.fill();
      this.view.stroke();
      this.view.strokeStyle = this.lockShape ? "#ffffff" : "#1f6feb";
      this.view.fillStyle = this.lockShape ? "#ffffff" : "#1f6feb";
      this.view.lineWidth = 1.6;
      this.view.beginPath();
      this.view.roundRect(lock.x - 5, lock.y - 1, 10, 8, 1.5);
      if (this.lockShape) this.view.fill();
      else this.view.stroke();
      this.view.beginPath();
      this.view.moveTo(lock.x - 3.2, lock.y - 1);
      this.view.lineTo(lock.x - 3.2, lock.y - 4);
      this.view.arc(lock.x, lock.y - 4, 3.2, Math.PI, 0);
      this.view.lineTo(lock.x + 3.2, lock.y - 1);
      this.view.stroke();
      this.view.fillStyle = "#1f6feb";
      this.view.font = "12px sans-serif";
      this.view.textAlign = "right";
      this.view.fillText("Lock shape", lock.x - 18, lock.y + 4);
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

  private point(event: PointerEvent): PointerSample {
    const mapped = this.canvasPointFromClient(event.clientX, event.clientY);
    return {
      x: mapped.x,
      y: mapped.y,
      pressure: event.pressure,
      pointerType: event.pointerType,
    };
  }

  private bind(): void {
    this.canvas.style.touchAction = "none";
    this.viewport.style.touchAction = "none";
    this.updateCursor();
    this.canvas.style.width = `${this.canvas.width}px`;
    this.canvas.style.height = `${this.canvas.height}px`;

    const onDown = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && event.button !== 0 && event.button !== 1) return;
      event.preventDefault();
      this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, type: event.pointerType });
      try {
        this.viewport.setPointerCapture(event.pointerId);
      } catch {
        try {
          this.canvas.setPointerCapture(event.pointerId);
        } catch {
          /* Some Android WebView builds reject capture for pen/touch. */
        }
      }

      if (this.pointers.size >= 2) {
        this.cancelStroke();
        this.beginPinch();
        return;
      }

      const p = this.point(event);
      const selectedForHit = this.selectedLayer();
      const layerUnderPointer = Boolean(
        this.hitLayerLock(p.x, p.y) ||
        (selectedForHit && this.hitLayerResize(selectedForHit, p.x, p.y)) ||
        this.layerAt(p.x, p.y),
      );
      if (this.wantsPan(event) && !layerUnderPointer) {
        this.panning = true;
        this.panLastX = event.clientX;
        this.panLastY = event.clientY;
        this.canvas.style.cursor = "grabbing";
        return;
      }

      this.activePointerId = event.pointerId;
      if (this.hitMouthRotate(p.x, p.y)) {
        const shape = this.selectedMouthShape();
        this.snapshot();
        this.layerDrag = {
          mode: "rotate",
          id: shape?.id ?? "",
          startX: p.x,
          startY: p.y,
          orig: { id: "", src: "", x: 0, y: 0, w: 0, h: 0 },
          origRotation: mouthTransformOf(shape ?? undefined).rotation,
        };
        this.drawing = true;
        return;
      }
      if (this.hitLayerLock(p.x, p.y)) {
        this.lockShape = !this.lockShape;
        this.paint();
        this.notify();
        return;
      }
      const selected = this.selectedLayer();
      const hitLayer = selected && this.hitLayerResize(selected, p.x, p.y) ? selected : this.layerAt(p.x, p.y);
      if (hitLayer) {
        this.snapshot();
        this.selectedLayerId = hitLayer.id;
        this.layerDrag = {
          mode: selected && this.hitLayerResize(hitLayer, p.x, p.y) ? "resize" : "move",
          id: hitLayer.id,
          startX: p.x,
          startY: p.y,
          orig: { ...hitLayer },
          origRotation: 0,
        };
        this.drawing = true;
        this.paint();
        this.notify();
        return;
      }
      this.selectedLayerId = null;
      if (this.tool === "fill") {
        this.fillAt(p.x, p.y);
        return;
      }
      if (this.tool === "lasso") {
        this.snapshot();
        this.lasso = [{ x: p.x, y: p.y }];
        this.drawing = true;
        this.paint();
        return;
      }
      this.snapshot();
      this.drawing = true;
      this.beginStroke(p);
    };

    const onMove = (event: PointerEvent) => {
      if (this.pointers.has(event.pointerId)) {
        this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY, type: event.pointerType });
      }
      if (this.pinching && this.pointers.size >= 2) {
        event.preventDefault();
        this.updatePinch();
        return;
      }
      if (this.panning) {
        event.preventDefault();
        this.panBy(event.clientX - this.panLastX, event.clientY - this.panLastY);
        this.panLastX = event.clientX;
        this.panLastY = event.clientY;
        return;
      }
      if (!this.drawing) return;
      if (this.activePointerId !== null && event.pointerId !== this.activePointerId) return;
      event.preventDefault();
      if (this.layerDrag) {
        const p = this.point(event);
        if (this.layerDrag.mode === "rotate" && this.mouthRegion) {
          const box = mouthBox(this.mouthRegion, this.selectedMouthShape() ?? undefined);
          const angle = (Math.atan2(p.x - box.cx, box.cy - p.y) * 180) / Math.PI;
          void this.setMouthTransform({ rotation: angle }, false);
        } else {
          const layer = this.layers.find((item) => item.id === this.layerDrag?.id);
          if (layer) {
            const dx = p.x - this.layerDrag.startX;
            const dy = p.y - this.layerDrag.startY;
            if (this.layerDrag.mode === "move") {
              layer.x = this.layerDrag.orig.x + dx;
              layer.y = this.layerDrag.orig.y + dy;
            } else {
              const lock = this.lockShape || event.shiftKey || event.ctrlKey;
              let w = Math.max(16, this.layerDrag.orig.w + dx);
              let h = Math.max(16, this.layerDrag.orig.h + dy);
              if (lock) {
                const aspect = this.layerDrag.orig.w / Math.max(1, this.layerDrag.orig.h);
                if (Math.abs(dx) >= Math.abs(dy)) h = Math.max(16, w / aspect);
                else w = Math.max(16, h * aspect);
                if (w <= 16) h = Math.max(16, w / aspect);
                if (h <= 16) w = Math.max(16, h * aspect);
              }
              layer.w = w;
              layer.h = h;
            }
            this.artRevision += 1;
            this.paint();
          }
        }
        return;
      }
      if (this.tool === "lasso") {
        const p = this.point(event);
        this.lasso.push({ x: p.x, y: p.y });
        this.paint();
        return;
      }
      if (this.tool === "fill") return;
      const coalesced = event.getCoalescedEvents?.() ?? [];
      const points = coalesced.length ? coalesced : [event];
      for (const point of points) this.strokeTo(this.point(point));
    };

    const onEnd = (event: PointerEvent) => {
      this.pointers.delete(event.pointerId);
      if (this.pinching) {
        if (this.pointers.size < 2) this.pinching = false;
        if (this.pointers.size === 1) {
          const remaining = [...this.pointers.values()][0];
          if (remaining) {
            this.panning = true;
            this.panLastX = remaining.x;
            this.panLastY = remaining.y;
          }
        }
        return;
      }
      if (this.panning) {
        this.panning = false;
        this.updateCursor();
        return;
      }
      if (this.activePointerId !== null && event.pointerId !== this.activePointerId) return;
      if (this.layerDrag) {
        this.layerDrag = null;
        this.drawing = false;
        this.activePointerId = null;
        this.paint();
        this.notify();
        return;
      }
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
        if (w > 6 && h > 6) {
          this.mouthRegion = { x, y, w, h };
          this.artRevision += 1;
        }
      }
      this.lasso = [];
      this.drawing = false;
      this.activePointerId = null;
      this.commitStroke();
      this.paint();
      this.notify();
    };

    this.viewport.addEventListener("pointerdown", onDown);
    this.viewport.addEventListener("pointermove", onMove);
    this.viewport.addEventListener("pointerup", onEnd);
    this.viewport.addEventListener("pointercancel", onEnd);
    this.viewport.addEventListener("lostpointercapture", onEnd);
    this.viewport.addEventListener(
      "wheel",
      (event) => {
        event.preventDefault();
        const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
        this.zoomAt(event.clientX, event.clientY, this.zoom * factor);
      },
      { passive: false },
    );
    this.viewport.addEventListener("contextmenu", (event) => event.preventDefault());
    const observer = new ResizeObserver(() => this.refreshView());
    observer.observe(this.viewport);
  }

  private wantsPan(event: PointerEvent): boolean {
    if (this.handMode || this.spacePan) return true;
    if (event.pointerType === "mouse" && event.button === 1) return true;
    return false;
  }

  private beginPinch(): void {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return;
    const a = pts[0]!;
    const b = pts[1]!;
    this.pinching = true;
    this.panning = false;
    this.drawing = false;
    this.pinchStartDist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    this.pinchStartZoom = this.zoom;
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    const rect = this.viewport.getBoundingClientRect();
    this.pinchWorldX = (midX - rect.left - this.panX) / this.zoom;
    this.pinchWorldY = (midY - rect.top - this.panY) / this.zoom;
  }

  private updatePinch(): void {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return;
    const a = pts[0]!;
    const b = pts[1]!;
    const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const midX = (a.x + b.x) / 2;
    const midY = (a.y + b.y) / 2;
    this.measureFit();
    this.zoom = Math.max(this.fitScale, Math.min(MAX_ZOOM, this.pinchStartZoom * (dist / this.pinchStartDist)));
    this.fitted = Math.abs(this.zoom - this.fitScale) < 0.001;
    const rect = this.viewport.getBoundingClientRect();
    this.panX = midX - rect.left - this.pinchWorldX * this.zoom;
    this.panY = midY - rect.top - this.pinchWorldY * this.zoom;
    this.clampPan();
    this.applyView();
  }

  private cancelStroke(): void {
    if (!this.drawing && !this.stroking) return;
    if (this.drawing && this.tool !== "fill") {
      const prev = this.undoStack.pop();
      if (prev) this.restore(prev);
    }
    this.drawing = false;
    this.lasso = [];
    this.clearStroke();
    this.activePointerId = null;
    this.paint();
  }

  private beginStroke(sample: PointerSample): void {
    this.clearStroke();
    this.stroking = true;
    this.lastX = sample.x;
    this.lastY = sample.y;
    this.lastWidth = this.widthFor(sample, true);
    this.stamp(sample.x, sample.y, this.lastWidth);
    this.paint();
  }

  private strokeTo(sample: PointerSample): void {
    const width = this.widthFor(sample, false);
    this.strokeCtx.save();
    this.strokeCtx.lineCap = "round";
    this.strokeCtx.lineJoin = "round";
    this.strokeCtx.lineWidth = (this.lastWidth + width) / 2;
    this.strokeCtx.globalCompositeOperation = "source-over";
    this.strokeCtx.strokeStyle = this.tool === "eraser" ? "#000000" : this.color;
    this.strokeCtx.beginPath();
    this.strokeCtx.moveTo(this.lastX, this.lastY);
    this.strokeCtx.lineTo(sample.x, sample.y);
    this.strokeCtx.stroke();
    this.strokeCtx.restore();
    this.stamp(sample.x, sample.y, width);
    this.lastX = sample.x;
    this.lastY = sample.y;
    this.lastWidth = width;
    this.paint();
  }

  private stamp(x: number, y: number, width: number): void {
    this.strokeCtx.save();
    this.strokeCtx.fillStyle = this.tool === "eraser" ? "#000000" : this.color;
    this.strokeCtx.beginPath();
    this.strokeCtx.arc(x, y, Math.max(0.4, width / 2), 0, Math.PI * 2);
    this.strokeCtx.fill();
    this.strokeCtx.restore();
  }

  private widthFor(sample: PointerSample, reset: boolean): number {
    if (!this.pressureEnabled || sample.pointerType !== "pen") {
      this.lastWidth = this.size;
      return this.size;
    }
    const pressure = sample.pressure > 0.01 ? sample.pressure : 0.5;
    const minW = Math.max(0.6, this.size * 0.28);
    const maxW = this.size * 1.85;
    const target = minW + (maxW - minW) * Math.max(0, Math.min(1, pressure));
    if (reset) return target;
    return this.lastWidth * 0.62 + target * 0.38;
  }

  private commitStroke(): void {
    if (!this.stroking) return;
    this.ctx.save();
    if (this.tool === "eraser") {
      this.ctx.globalCompositeOperation = "destination-out";
      this.ctx.globalAlpha = 1;
    } else {
      this.ctx.globalCompositeOperation = "source-over";
      this.ctx.globalAlpha = this.opacity;
    }
    this.ctx.drawImage(this.stroke, 0, 0);
    this.ctx.restore();
    this.artRevision += 1;
    this.clearStroke();
  }

  private clearStroke(): void {
    this.strokeCtx.clearRect(0, 0, this.stroke.width, this.stroke.height);
    this.stroking = false;
  }

  private measureFit(): void {
    const rect = this.viewport.getBoundingClientRect();
    const width = Math.max(1, rect.width);
    const height = Math.max(1, rect.height);
    this.fitScale = Math.min(width / this.canvas.width, height / this.canvas.height);
  }

  private centerCanvas(): void {
    const rect = this.viewport.getBoundingClientRect();
    this.panX = (rect.width - this.canvas.width * this.zoom) / 2;
    this.panY = (rect.height - this.canvas.height * this.zoom) / 2;
  }

  private clampPan(): void {
    const rect = this.viewport.getBoundingClientRect();
    const dispW = this.canvas.width * this.zoom;
    const dispH = this.canvas.height * this.zoom;
    if (dispW <= rect.width + 0.5) this.panX = (rect.width - dispW) / 2;
    else this.panX = Math.max(rect.width - dispW, Math.min(0, this.panX));
    if (dispH <= rect.height + 0.5) this.panY = (rect.height - dispH) / 2;
    else this.panY = Math.max(rect.height - dispH, Math.min(0, this.panY));
  }

  private applyView(): void {
    this.canvas.style.transformOrigin = "0 0";
    this.canvas.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    this.onViewChange?.();
  }

  private updateCursor(): void {
    if (this.handMode || this.spacePan) this.canvas.style.cursor = "grab";
    else if (this.tool === "fill") this.canvas.style.cursor = "cell";
    else this.canvas.style.cursor = "crosshair";
  }
}

function parseColor(color: string): [number, number, number] {
  const hex = color.trim();
  if (hex.startsWith("#") && (hex.length === 7 || hex.length === 4)) {
    if (hex.length === 4) {
      const r = Number.parseInt(hex[1]! + hex[1]!, 16);
      const g = Number.parseInt(hex[2]! + hex[2]!, 16);
      const b = Number.parseInt(hex[3]! + hex[3]!, 16);
      return [r, g, b];
    }
    return [
      Number.parseInt(hex.slice(1, 3), 16),
      Number.parseInt(hex.slice(3, 5), 16),
      Number.parseInt(hex.slice(5, 7), 16),
    ];
  }
  return [26, 26, 26];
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

function blendPixel(
  data: Uint8ClampedArray,
  index: number,
  r: number,
  g: number,
  b: number,
  opacity: number,
): void {
  const srcA = Math.max(MIN_OPACITY, Math.min(1, opacity));
  const dstA = data[index + 3]! / 255;
  const outA = srcA + dstA * (1 - srcA);
  if (outA <= 0) {
    data[index] = r;
    data[index + 1] = g;
    data[index + 2] = b;
    data[index + 3] = 0;
    return;
  }
  data[index] = Math.round((r * srcA + data[index]! * dstA * (1 - srcA)) / outA);
  data[index + 1] = Math.round((g * srcA + data[index + 1]! * dstA * (1 - srcA)) / outA);
  data[index + 2] = Math.round((b * srcA + data[index + 2]! * dstA * (1 - srcA)) / outA);
  data[index + 3] = Math.round(outA * 255);
}

function floodFill(ctx: CanvasRenderingContext2D, sx: number, sy: number, color: string, opacity: number): void {
  const { width, height } = ctx.canvas;
  const image = ctx.getImageData(0, 0, width, height);
  const data = image.data;
  const start = (sy * width + sx) * 4;
  const sr = data[start]!;
  const sg = data[start + 1]!;
  const sb = data[start + 2]!;
  const sa = data[start + 3]!;
  const [fr, fg, fb] = parseColor(color);
  const fa = Math.round(Math.max(MIN_OPACITY, Math.min(1, opacity)) * 255);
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
      blendPixel(data, id * 4, fr, fg, fb, opacity);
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
        blendPixel(data, p, fr, fg, fb, opacity * t);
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
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return "";
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const scale = Math.min(canvas.width / Math.max(1, img.width), canvas.height / Math.max(1, img.height));
  const w = img.width * scale;
  const h = img.height * scale;
  ctx.drawImage(img, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  knockoutMouthBackground(ctx);
  return canvas.toDataURL("image/png");
}
