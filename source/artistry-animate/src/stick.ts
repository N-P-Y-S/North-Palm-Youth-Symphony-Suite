import { uid } from "./ids";
import type { Asset } from "./types";

type PoseName =
  | "Neutral"
  | "Talking"
  | "Hands on Hips"
  | "Arms Up / Shocked"
  | "Shrugging";

type MouthName = "Closed" | "Small" | "Wide" | "O" | "none";

interface PoseSpec {
  name: PoseName;
  leftArm: [number, number, number, number];
  rightArm: [number, number, number, number];
  leftLeg: [number, number, number, number];
  rightLeg: [number, number, number, number];
  mouth: MouthName;
  eyes: "dot" | "wide";
}

const POSES: PoseSpec[] = [
  {
    name: "Neutral",
    leftArm: [168, 168, 142, 250],
    rightArm: [232, 168, 258, 250],
    leftLeg: [186, 292, 168, 400],
    rightLeg: [214, 292, 232, 400],
    mouth: "Closed",
    eyes: "dot",
  },
  {
    name: "Talking",
    leftArm: [168, 168, 128, 214],
    rightArm: [232, 168, 286, 150],
    leftLeg: [186, 292, 170, 400],
    rightLeg: [214, 292, 236, 400],
    mouth: "Wide",
    eyes: "dot",
  },
  {
    name: "Hands on Hips",
    leftArm: [168, 168, 132, 230],
    rightArm: [232, 168, 268, 230],
    leftLeg: [186, 292, 164, 400],
    rightLeg: [214, 292, 236, 400],
    mouth: "Closed",
    eyes: "dot",
  },
  {
    name: "Arms Up / Shocked",
    leftArm: [168, 168, 128, 92],
    rightArm: [232, 168, 272, 92],
    leftLeg: [186, 292, 160, 400],
    rightLeg: [214, 292, 240, 400],
    mouth: "O",
    eyes: "wide",
  },
  {
    name: "Shrugging",
    leftArm: [168, 168, 118, 188],
    rightArm: [232, 168, 282, 188],
    leftLeg: [186, 292, 172, 400],
    rightLeg: [214, 292, 228, 400],
    mouth: "Small",
    eyes: "dot",
  },
];

function jitter(seed: number, n: number): number {
  return Math.sin(seed * 12.9898 + n * 78.233) * 1.6;
}

function drawMouth(ctx: CanvasRenderingContext2D, mouth: MouthName, cx: number, cy: number): void {
  if (mouth === "none") return;
  ctx.strokeStyle = "#1a1a1a";
  ctx.fillStyle = "#1a1a1a";
  ctx.lineWidth = 4.2;
  ctx.lineCap = "round";
  if (mouth === "Closed") {
    ctx.beginPath();
    ctx.moveTo(cx - 10, cy + 16);
    ctx.quadraticCurveTo(cx, cy + 20, cx + 10, cy + 16);
    ctx.stroke();
    return;
  }
  if (mouth === "Small") {
    ctx.beginPath();
    ctx.ellipse(cx, cy + 18, 5, 4, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  if (mouth === "Wide") {
    ctx.beginPath();
    ctx.ellipse(cx, cy + 18, 11, 8, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 16, 7, 3.2, 0, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.beginPath();
  ctx.ellipse(cx, cy + 18, 7, 9, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawStick(
  ctx: CanvasRenderingContext2D,
  pose: PoseSpec,
  seed: number,
  mouthOverride?: MouthName,
): void {
  const j = (n: number) => (seed === 0 ? 0 : jitter(seed, n));
  ctx.clearRect(0, 0, 400, 520);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#1a1a1a";
  ctx.fillStyle = "#ffffff";
  ctx.lineWidth = 7;

  const hx = 200 + j(1);
  const hy = 92 + j(2);
  ctx.beginPath();
  ctx.arc(hx, hy, 46, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#1a1a1a";
  if (pose.eyes === "wide") {
    ctx.beginPath();
    ctx.arc(hx - 14, hy - 4, 6, 0, Math.PI * 2);
    ctx.arc(hx + 14, hy - 4, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(hx - 12, hy - 6, 2, 0, Math.PI * 2);
    ctx.arc(hx + 16, hy - 6, 2, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.beginPath();
    ctx.arc(hx - 14, hy - 2, 4.2, 0, Math.PI * 2);
    ctx.arc(hx + 14, hy - 2, 4.2, 0, Math.PI * 2);
    ctx.fill();
  }
  const mouth = mouthOverride ?? pose.mouth;
  if (mouth !== "none") drawMouth(ctx, mouth, hx, hy);

  ctx.fillStyle = "#2f6fed";
  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 6;
  roundRect(ctx, 164 + j(3), 142 + j(4), 72, 78, 16);
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "#1a1a1a";
  ctx.lineWidth = 7;
  const limb = (pts: [number, number, number, number], n: number) => {
    ctx.beginPath();
    ctx.moveTo(pts[0] + j(n), pts[1] + j(n + 1));
    ctx.lineTo(pts[2] + j(n + 2), pts[3] + j(n + 3));
    ctx.stroke();
  };
  limb(pose.leftArm, 10);
  limb(pose.rightArm, 20);
  limb([200, 220, 200, 292], 30);
  limb(pose.leftLeg, 40);
  limb(pose.rightLeg, 50);
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function canvasToPng(draw: (ctx: CanvasRenderingContext2D) => void, w: number, h: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  draw(ctx);
  return canvas.toDataURL("image/png");
}

const MOUTH_REGION = { x: 176, y: 96, w: 48, h: 40 };

function mouthPatch(mouth: MouthName): string {
  return canvasToPng((ctx) => {
    ctx.clearRect(0, 0, MOUTH_REGION.w, MOUTH_REGION.h);
    drawMouth(ctx, mouth, MOUTH_REGION.w / 2, MOUTH_REGION.h / 2 - 16);
  }, MOUTH_REGION.w, MOUTH_REGION.h);
}

function poseBody(pose: PoseSpec, seed: number): string {
  return canvasToPng((ctx) => drawStick(ctx, pose, seed, "none"), 400, 520);
}

function poseComposite(pose: PoseSpec, seed: number, mouth: MouthName): string {
  return canvasToPng((ctx) => drawStick(ctx, pose, seed, mouth), 400, 520);
}

function poseAsset(pose: PoseSpec, wiggle: boolean): Asset {
  const src = poseComposite(pose, 0, pose.mouth);
  const frames = wiggle
    ? [1, 2, 3].map((seed) => poseComposite(pose, seed, pose.mouth))
    : undefined;
  const talking = pose.name === "Neutral" || pose.name === "Talking";
  return {
    id: uid("pose"),
    name: pose.name,
    kind: "pose",
    src,
    frames,
    mouthRig: talking
      ? {
          region: { ...MOUTH_REGION },
          bodySrc: poseBody(pose, 0),
          shapes: [
            { id: uid("mouth"), name: "Mouth 1 closed", src: mouthPatch("Closed"), sound: "closed" },
            { id: uid("mouth"), name: "Mouth 2 Ee", src: mouthPatch("Small"), sound: "ee" },
            { id: uid("mouth"), name: "Mouth 3 Ah", src: mouthPatch("Wide"), sound: "ah" },
            { id: uid("mouth"), name: "Mouth 4 O", src: mouthPatch("O"), sound: "oh" },
          ],
        }
      : undefined,
  };
}

function mouthAsset(name: Exclude<MouthName, "none">): Asset {
  const src = canvasToPng((ctx) => {
    ctx.clearRect(0, 0, 160, 160);
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(80, 80, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#1a1a1a";
    ctx.beginPath();
    ctx.arc(64, 70, 4.5, 0, Math.PI * 2);
    ctx.arc(96, 70, 4.5, 0, Math.PI * 2);
    ctx.fill();
    drawMouth(ctx, name, 80, 72);
  }, 160, 160);
  return { id: uid("mouth"), name: `Mouth: ${name}`, kind: "mouth", src };
}

function propAsset(name: string, draw: (ctx: CanvasRenderingContext2D) => void): Asset {
  return {
    id: uid("prop"),
    name,
    kind: "prop",
    src: canvasToPng(draw, 180, 180),
  };
}

export function createStarterLibrary(wiggle = false): Asset[] {
  const poses = POSES.map((pose) => poseAsset(pose, wiggle));
  const mouths = (["Closed", "Small", "Wide", "O"] as const).map(mouthAsset);
  const sweat = propAsset("Sweat Drop", (ctx) => {
    ctx.clearRect(0, 0, 180, 180);
    ctx.fillStyle = "#7ec8ff";
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(90, 28);
    ctx.quadraticCurveTo(132, 92, 90, 148);
    ctx.quadraticCurveTo(48, 92, 90, 28);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.ellipse(78, 78, 8, 14, -0.4, 0, Math.PI * 2);
    ctx.fill();
  });
  const sparkle = propAsset("Sparkle", (ctx) => {
    ctx.clearRect(0, 0, 180, 180);
    ctx.fillStyle = "#ffd84d";
    ctx.strokeStyle = "#1a1a1a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(90, 18);
    ctx.lineTo(104, 74);
    ctx.lineTo(162, 90);
    ctx.lineTo(104, 106);
    ctx.lineTo(90, 162);
    ctx.lineTo(76, 106);
    ctx.lineTo(18, 90);
    ctx.lineTo(76, 74);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  });
  return [...poses, ...mouths, sweat, sparkle];
}

export function findAsset(assets: Asset[], name: string): Asset {
  const found = assets.find((asset) => asset.name === name);
  if (!found) throw new Error(`Missing starter asset: ${name}`);
  return found;
}

export function makeWiggleFrames(src: string): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const frames = [1, 2, 3].map((seed) =>
        canvasToPng((ctx) => {
          ctx.clearRect(0, 0, img.width, img.height);
          ctx.save();
          ctx.translate(jitter(seed, 1), jitter(seed, 2));
          ctx.rotate((jitter(seed, 3) * Math.PI) / 360);
          ctx.drawImage(img, 0, 0);
          ctx.restore();
        }, img.width, img.height),
      );
      resolve(frames);
    };
    img.onerror = () => reject(new Error("Could not make wiggle frames"));
    img.src = src;
  });
}
