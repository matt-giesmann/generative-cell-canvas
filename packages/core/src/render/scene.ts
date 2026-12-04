import type { Grid } from "../grid/types";
import type { EvaluatedScene } from "../scene";
import type { Ctx2D } from "./canvas";
import { hsla } from "./color";
import { planShape, polygonVertices, type Geometry } from "./geometry";

/**
 * The Canvas 2D calls the scene renderer uses: `Ctx2D` plus strokes, paths and
 * transforms. A browser CanvasRenderingContext2D and a Node canvas context both
 * satisfy it. Style properties use the same write-only accessor pattern as
 * `Ctx2D.fillStyle`, so core never names CanvasGradient or CanvasPattern.
 */
export interface ShapeCtx2D extends Ctx2D {
  get strokeStyle(): unknown;
  set strokeStyle(value: string);
  lineWidth: number;
  lineJoin: string;
  miterLimit: number;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(radians: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  fill(): void;
  stroke(): void;
}

function checkSize(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number, got ${value}`);
  }
}

/** Trace the shape's outline at `radius`, centered on the origin (the caller has translated and rotated). */
function tracePath(ctx: ShapeCtx2D, g: Geometry, radius: number): void {
  ctx.beginPath();
  if (g.kind === "circle") {
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    return;
  }
  polygonVertices(g.sides, radius).forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

/** Options for `renderScene`. */
export interface RenderSceneOptions {
  /**
   * Leave out the background fill. On a fresh (transparent) canvas the image then has alpha 0 wherever no
   * shape is drawn. Default false: the scene background fills the whole canvas.
   */
  skipBackground?: boolean;
}

/**
 * Draw an evaluated scene: the background (unless `skipBackground`), then each layer in order, one shape
 * per cell (fill first, then stroke). `pixelWidth` x `pixelHeight` is the
 * canvas size. Throws RangeError for a non-positive or non-finite size.
 */
export function renderScene(
  ctx: ShapeCtx2D,
  grid: Grid,
  scene: EvaluatedScene,
  pixelWidth: number,
  pixelHeight: number,
  options: RenderSceneOptions = {}
): void {
  checkSize("pixelWidth", pixelWidth);
  checkSize("pixelHeight", pixelHeight);
  const sx = pixelWidth / grid.width;
  const sy = pixelHeight / grid.height;

  if (!options.skipBackground) {
    const bg = scene.background;
    ctx.fillStyle = hsla(bg.hue, bg.saturation, bg.lightness, 1);
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
  }

  for (const layer of scene.layers) {
    for (const { cell, values } of layer.records) {
      const plan = planShape(layer.shape, values, cell, sx, sy);
      if (!plan) continue;
      const { geometry: g, fillOn, strokeOn } = plan;

      ctx.save();
      ctx.translate(g.cx, g.cy);
      ctx.rotate(g.rotation);
      if (fillOn) {
        ctx.fillStyle = hsla(values.fillHue, values.fillSat, values.fillLight, values.fillAlpha);
        tracePath(ctx, g, g.fillRadius);
        ctx.fill();
      }
      if (strokeOn) {
        ctx.strokeStyle = hsla(values.strokeHue, values.strokeSat, values.strokeLight, values.strokeAlpha);
        ctx.lineWidth = g.strokeWidth;
        ctx.lineJoin = "miter";
        ctx.miterLimit = 10;
        tracePath(ctx, g, g.strokeRadius);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
