import type { Grid } from "../grid/types";
import type { CellRecord } from "../pipeline";

/**
 * The slice of the Canvas 2D API the renderer uses. A browser
 * CanvasRenderingContext2D and a Node canvas context both satisfy it, which
 * keeps core free of DOM types.
 *
 * `fillStyle` is write-only as far as the renderer is concerned: it assigns a
 * CSS color string and never reads it back. The getter is typed `unknown` so
 * that real contexts, whose fillStyle also admits CanvasGradient and
 * CanvasPattern, are assignable without core naming those DOM types.
 */
export interface Ctx2D {
  get fillStyle(): unknown;
  set fillStyle(value: string);
  fillRect(x: number, y: number, w: number, h: number): void;
}

function checkSize(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number, got ${value}`);
  }
}

export function renderCanvas(
  ctx: Ctx2D,
  grid: Grid,
  records: CellRecord[],
  pixelWidth: number,
  pixelHeight: number
): void {
  checkSize("pixelWidth", pixelWidth);
  checkSize("pixelHeight", pixelHeight);
  const sx = pixelWidth / grid.width;
  const sy = pixelHeight / grid.height;
  for (const { cell, values } of records) {
    // Floor the near edge and ceil the far edge so neighbors overlap by at
    // most a pixel instead of leaving seams.
    const x0 = Math.floor((cell.cx - cell.width / 2) * sx);
    const x1 = Math.ceil((cell.cx + cell.width / 2) * sx);
    const y0 = Math.floor((cell.cy - cell.height / 2) * sy);
    const y1 = Math.ceil((cell.cy + cell.height / 2) * sy);
    // The hue goes into the CSS string unchanged: hsl() accepts fractional,
    // negative and over-360 hues and wraps them itself.
    ctx.fillStyle = `hsl(${values.fillHue} 70% 50%)`;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
  }
}
