import {
  createHexGrid, createSquareGrid, evaluateScene,
  type EvaluatedScene, type Grid, type Preset,
} from "@gcc/core";
import { createCanvas, loadImage } from "@napi-rs/canvas";

/** A 1 x 1 square grid, dark green background, one red full-cell circle. Override any field. */
export function makePreset(overrides: Partial<Preset> = {}): Preset {
  return {
    version: 1,
    name: "Test preset",
    grid: { kind: "square", cols: 1, rows: 1 },
    seed: 1,
    background: { hue: 120, saturation: 1, lightness: 0.25 },
    layers: [{ shape: "circle", formulas: { size: "1", fillHue: "0", fillSat: "1", fillLight: "0.5" } }],
    sliders: [],
    ...overrides,
  };
}

/**
 * The grid and scene built straight from core's functions, WITHOUT @gcc/node's `buildFrame`: an independent
 * oracle for tests that compare the library's output with what core produces.
 */
export function evaluateDirect(preset: Preset, seed: number = preset.seed): { grid: Grid; scene: EvaluatedScene } {
  const { kind, cols, rows } = preset.grid;
  const grid = kind === "square" ? createSquareGrid(cols, rows) : createHexGrid(cols, rows, kind === "hex-pointy" ? "pointy" : "flat");
  const scene = evaluateScene(
    grid,
    {
      background: { ...preset.background },
      layers: preset.layers.map((l) => ({ shape: l.shape, ...(l.polygon !== undefined ? { polygon: l.polygon } : {}), ...(l.hidden === true ? { hidden: true } : {}), formulas: { ...l.formulas } })),
      polygons: preset.polygons,
    },
    { seed, sliders: Object.fromEntries(preset.sliders.map((s) => [s.name, s.value])) }
  );
  return { grid, scene };
}

export interface DecodedImage {
  width: number;
  height: number;
  /** RGBA, not premultiplied, row by row. */
  data: Uint8ClampedArray;
}

/** Decode PNG bytes to pixels with the native canvas. */
export async function decodePng(bytes: Uint8Array): Promise<DecodedImage> {
  const image = await loadImage(Buffer.from(bytes));
  const canvas = createCanvas(image.width, image.height);
  const ctx = canvas.getContext("2d");
  ctx.drawImage(image, 0, 0);
  return { width: image.width, height: image.height, data: ctx.getImageData(0, 0, image.width, image.height).data };
}

export function pixelAt(image: DecodedImage, x: number, y: number): [number, number, number, number] {
  const i = (y * image.width + x) * 4;
  return [image.data[i], image.data[i + 1], image.data[i + 2], image.data[i + 3]];
}

/** How many different colours (including alpha) the image has. */
export function countColors(image: DecodedImage): number {
  const seen = new Set<number>();
  const view = new DataView(image.data.buffer, image.data.byteOffset, image.data.byteLength);
  for (let i = 0; i < image.data.length; i += 4) seen.add(view.getUint32(i));
  return seen.size;
}

/** The CSS hsl to sRGB conversion (hue in degrees, saturation and lightness 0-1), channels 0-255 unrounded. */
export function hslToRgb(hue: number, saturation: number, lightness: number): [number, number, number] {
  const h = ((hue % 360) + 360) % 360;
  const a = saturation * Math.min(lightness, 1 - lightness);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    return 255 * (lightness - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)));
  };
  return [channel(0), channel(8), channel(4)];
}

/** Every component of `actual` is within `tolerance` of `expected`. */
export function closeTo(actual: readonly number[], expected: readonly number[], tolerance: number): boolean {
  return actual.length === expected.length && actual.every((v, i) => Math.abs(v - expected[i]) <= tolerance);
}
