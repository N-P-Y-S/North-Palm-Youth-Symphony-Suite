import { describe, expect, it } from "vitest";
import {
  coverMouthDrawingPixels,
  knockoutMouthBackgroundPixels,
  repairMouthHolePixels,
  sampleSurroundingFill,
  type PixelBuffer,
} from "../src/mouth-cover";

function blank(width: number, height: number): PixelBuffer {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function fillRect(
  buffer: PixelBuffer,
  x: number,
  y: number,
  w: number,
  h: number,
  color: [number, number, number, number],
): void {
  for (let py = y; py < y + h; py += 1) {
    for (let px = x; px < x + w; px += 1) {
      const index = (py * buffer.width + px) * 4;
      buffer.data[index] = color[0];
      buffer.data[index + 1] = color[1];
      buffer.data[index + 2] = color[2];
      buffer.data[index + 3] = color[3];
    }
  }
}

function pixel(buffer: PixelBuffer, x: number, y: number): number[] {
  const index = (y * buffer.width + x) * 4;
  return [buffer.data[index]!, buffer.data[index + 1]!, buffer.data[index + 2]!, buffer.data[index + 3]!];
}

describe("mouth cover", () => {
  const region = { x: 4, y: 4, w: 4, h: 4 };

  it("samples the filled face color around the mouth box", () => {
    const buffer = blank(12, 12);
    fillRect(buffer, 1, 1, 10, 10, [224, 154, 90, 255]);
    expect(sampleSurroundingFill(buffer, region)).toEqual({ r: 224, g: 154, b: 90 });
  });

  it("leaves an unfilled face unfilled", () => {
    const buffer = blank(12, 12);
    expect(sampleSurroundingFill(buffer, region)).toBeNull();
    coverMouthDrawingPixels(buffer, region);
    expect(pixel(buffer, 5, 5)[3]).toBe(0);
  });

  it("repairs a transparent mouth hole with the surrounding face fill", () => {
    const buffer = blank(12, 12);
    fillRect(buffer, 1, 1, 10, 10, [224, 154, 90, 255]);
    fillRect(buffer, 4, 4, 4, 4, [0, 0, 0, 0]);
    expect(repairMouthHolePixels(buffer, region)).toBe(true);
    expect(pixel(buffer, 5, 5)).toEqual([224, 154, 90, 255]);
    expect(pixel(buffer, 0, 0)[3]).toBe(0);
  });

  it("covers a drawn mouth with the face fill and keeps the outside transparent", () => {
    const buffer = blank(12, 12);
    fillRect(buffer, 1, 1, 10, 10, [224, 154, 90, 255]);
    fillRect(buffer, 5, 5, 2, 2, [20, 20, 20, 255]);
    coverMouthDrawingPixels(buffer, region);
    expect(pixel(buffer, 5, 5)).toEqual([224, 154, 90, 255]);
    expect(pixel(buffer, 0, 0)[3]).toBe(0);
  });

  it("knocks a white mouth-card background out to transparency", () => {
    const buffer = blank(8, 8);
    fillRect(buffer, 0, 0, 8, 8, [255, 255, 255, 255]);
    fillRect(buffer, 2, 3, 4, 2, [20, 20, 20, 255]);
    expect(knockoutMouthBackgroundPixels(buffer)).toBe(true);
    expect(pixel(buffer, 0, 0)[3]).toBe(0);
    expect(pixel(buffer, 3, 3)).toEqual([20, 20, 20, 255]);
  });

  it("knocks out a white mouth card that sits inside transparent padding", () => {
    const buffer = blank(10, 10);
    fillRect(buffer, 2, 2, 6, 6, [255, 255, 255, 255]);
    fillRect(buffer, 4, 4, 2, 2, [20, 20, 20, 255]);
    expect(knockoutMouthBackgroundPixels(buffer)).toBe(true);
    expect(pixel(buffer, 2, 2)[3]).toBe(0);
    expect(pixel(buffer, 4, 4)).toEqual([20, 20, 20, 255]);
  });
});
