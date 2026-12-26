export class DrawingPad {
  readonly canvas: HTMLCanvasElement;
  private view: CanvasRenderingContext2D;
  private art: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private drawing = false;
  private erasing = false;
  private lastX = 0;
  private lastY = 0;
  private undoStack: ImageData[] = [];
  private redoStack: ImageData[] = [];
  color = "#1a1a1a";
  size = 8;
  onionSrc: string | null = null;
  onionOn = false;
  lastSavedSrc: string | null = null;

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

  setTool(tool: "pen" | "eraser"): void {
    this.erasing = tool === "eraser";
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
    this.paint();
  }

  toDataUrl(): string {
    return this.art.toDataURL("image/png");
  }

  setOnion(src: string | null, on: boolean): void {
    this.onionSrc = src;
    this.onionOn = on;
    this.paint();
  }

  private paint(): void {
    this.view.clearRect(0, 0, this.canvas.width, this.canvas.height);
    if (this.onionOn && this.onionSrc) {
      const img = new Image();
      img.onload = () => {
        this.view.clearRect(0, 0, this.canvas.width, this.canvas.height);
        this.view.save();
        this.view.globalAlpha = 0.22;
        this.view.drawImage(img, 0, 0, this.canvas.width, this.canvas.height);
        this.view.restore();
        this.view.drawImage(this.art, 0, 0);
      };
      img.src = this.onionSrc;
      return;
    }
    this.view.drawImage(this.art, 0, 0);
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
      this.snapshot();
      this.drawing = true;
      const p = this.point(event);
      this.lastX = p.x;
      this.lastY = p.y;
      this.strokeTo(p.x, p.y);
    });
    this.canvas.addEventListener("pointermove", (event) => {
      if (!this.drawing) return;
      const points = event.getCoalescedEvents?.() ?? [event];
      for (const point of points) {
        const p = this.point(point);
        this.strokeTo(p.x, p.y);
      }
    });
    const end = () => {
      this.drawing = false;
    };
    this.canvas.addEventListener("pointerup", end);
    this.canvas.addEventListener("pointercancel", end);
  }

  private strokeTo(x: number, y: number): void {
    this.ctx.save();
    this.ctx.lineCap = "round";
    this.ctx.lineJoin = "round";
    this.ctx.lineWidth = this.size;
    if (this.erasing) {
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
