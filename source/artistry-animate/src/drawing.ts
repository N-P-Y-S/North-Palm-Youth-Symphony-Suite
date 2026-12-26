import type { MouthRegion } from "./types";

export type DrawTool = "pen" | "eraser" | "lasso";

export class DrawingPad {
  readonly canvas: HTMLCanvasElement;
  private view: CanvasRenderingContext2D;
  private art: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private drawing = false;
  private tool: DrawTool = "pen";
  private lastX = 0;
  private lastY = 0;
  private undoStack: ImageData[] = [];
  private redoStack: ImageData[] = [];
  private lasso: { x: number; y: number }[] = [];
  color = "#1a1a1a";
  size = 8;
  onionSrc: string | null = null;
  onionOn = false;
  lastSavedSrc: string | null = null;
  mouthRegion: MouthRegion | null = null;
  ghostMouthSrc: string | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const view = canvas.getContext("2d");
    if (!view) throw new Error("Drawing canvas unavailable");
    this.view = view;
    this.art = document.createElement("canvas");
    this.art.width = canvas.width;
    this.art.height = canvas.height;
    const ctx = this.art.getContext("2d");
    if (!ctx) throw new Error("Drawing buffer unavailable");
    this.ctx = ctx;
    this.bind();
    this.clear(false);
  }

  setTool(tool: DrawTool): void {
    this.tool = tool;
  }

  snapshot(): void {
    this.undoStack.push(this.ctx.getImageData(0, 0, this.art.width, this.art.height));
    if (this.undoStack.length > 40) this.undoStack.shift();
    this.redoStack = [];
  }

  undo(): void {
    const prev = this.undoStack.pop();
    if (!prev) return;
    this.redoStack.push(this.ctx.getImageData(0, 0, this.art.width, this.art.height));
    this.ctx.putImageData(prev, 0, 0);
    this.paint();
  }

  redo(): void {
    const next = this.redoStack.pop();
    if (!next) return;
    this.undoStack.push(this.ctx.getImageData(0, 0, this.art.width, this.art.height));
    this.ctx.putImageData(next, 0, 0);
    this.paint();
  }

  clear(record = true): void {
    if (record) this.snapshot();
    this.ctx.clearRect(0, 0, this.art.width, this.art.height);
    this.mouthRegion = null;
    this.ghostMouthSrc = null;
    this.paint();
  }

  toDataUrl(): string {
    return this.art.toDataURL("image/png");
  }

  async loadFromSrc(src: string): Promise<void> {
    const img = await loadImage(src);
    this.snapshot();
    this.ctx.clearRect(0, 0, this.art.width, this.art.height);
    const scale = Math.min(this.art.width / img.width, this.art.height / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    this.ctx.drawImage(img, (this.art.width - w) / 2, (this.art.height - h) / 2, w, h);
    this.paint();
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

  clearMouthZone(): void {
    if (!this.mouthRegion) return;
    this.snapshot();
    this.ghostMouthSrc = this.extractRegion(this.mouthRegion);
    this.ctx.clearRect(this.mouthRegion.x, this.mouthRegion.y, this.mouthRegion.w, this.mouthRegion.h);
    this.paint();
  }

  setOnion(src: string | null, on: boolean): void {
    this.onionSrc = src;
    this.onionOn = on;
    this.paint();
  }

  paint(): void {
    this.view.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const finish = () => {
      this.view.drawImage(this.art, 0, 0);
      if (this.ghostMouthSrc && this.mouthRegion) {
        const img = new Image();
        img.onload = () => {
          this.view.save();
          this.view.globalAlpha = 0.28;
          this.view.drawImage(img, this.mouthRegion!.x, this.mouthRegion!.y, this.mouthRegion!.w, this.mouthRegion!.h);
          this.view.restore();
          this.drawMouthOverlay();
        };
        img.src = this.ghostMouthSrc;
        return;
      }
      this.drawMouthOverlay();
    };
    if (this.onionOn && this.onionSrc) {
      const img = new Image();
      img.onload = () => {
        this.view.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.view.save();
        this.view.globalAlpha = 0.22;
        this.view.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
        this.view.restore();
        finish();
      };
      img.src = this.onionSrc;
      return;
    }
    finish();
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
    this.canvas.addEventListener("pointerdown", (event) => {
      this.canvas.setPointerCapture(event.pointerId);
      const p = this.point(event);
      if (this.tool === "lasso") {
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
      if (this.tool === "lasso") {
        this.lasso.push(this.point(event));
        this.paint();
        return;
      }
      const points = event.getCoalescedEvents?.() ?? [event];
      for (const point of points) {
        const p = this.point(point);
        this.strokeTo(p.x, p.y);
      }
    });
    const end = () => {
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
      this.paint();
    };
    this.canvas.addEventListener("pointerup", end);
    this.canvas.addEventListener("pointercancel", end);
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

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not load drawing"));
    img.src = src;
  });
}
