import { exportSize } from "../export/size";
import type { Grid } from "../grid/types";
import type { EvaluatedScene } from "../scene";
import { hslaParts, hslPartsToHex } from "./color";
import { planShape, polygonVertices, type Geometry } from "./geometry";

/** Nominal width in pixels when `SvgOptions.width` is not given. */
export const SVG_DEFAULT_WIDTH = 1000;

/** The writer refuses to produce more than this many characters (about 400 MB), whatever else was checked. */
export const SVG_MAX_CHARS = 400_000_000;

export interface SvgOptions {
  /** Nominal width in pixels (the SVG scales to any size); the height follows the grid aspect. Default 1000. */
  width?: number;
  /** Leave out the background rectangle. Default false: the scene background fills the image. */
  transparent?: boolean;
  /** Decimals printed for coordinates (0 to 6). Default 3. */
  precision?: number;
  /** Text for a `<title>` element (escaped). Omitted when empty. */
  title?: string;
  /** Throw a RangeError if the output would pass this many characters. Default `SVG_MAX_CHARS`. */
  maxChars?: number;
}

/** Escape text for XML content and attributes, dropping characters XML 1.0 cannot contain. */
export function xmlEscape(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatNumber(n: number, precision: number): string {
  const r = Number(n.toFixed(precision));
  return String(r === 0 ? 0 : r); // folds -0 into 0
}

/** `fill="#rrggbb"` plus `fill-opacity` when the alpha is below 1 (same for `stroke`). */
function paintAttrs(kind: "fill" | "stroke", hue: number, saturation: number, lightness: number, alpha: number): string {
  const p = hslaParts(hue, saturation, lightness, alpha);
  return `${kind}="${hslPartsToHex(p)}"${p.alpha < 1 ? ` ${kind}-opacity="${p.alpha}"` : ""}`;
}

/**
 * Write an evaluated scene as an SVG document that looks like what `renderScene` draws.
 *
 * Coordinates are pixels of the nominal size (`viewBox` = `width` x `height`, the height from the grid aspect),
 * so every number equals what the canvas renderer would use at that size. Per cell the shared `planShape`
 * decides what is painted; the fill is a polygon or circle at the fill radius, the stroke a second shape at the
 * stroke radius (the centre line of the stroke band, which is how inward, centred and outward alignment work:
 * no clipping is needed) with the same width, and `miter` joins with limit 10 like the canvas. When both radii
 * print identically (centred stroke) they share one element. Rotation is applied to polygon vertices.
 * Output is deterministic. Throws RangeError for a bad width (not finite, below 1, or 1e15 and above, so numbers
 * never print in exponent form) or precision, or output over `maxChars`. Callers should check
 * `estimateSvgBytes` / `describeSvgRisk` first: this function does not refuse a huge scene until it has written
 * `maxChars` characters.
 */
export function renderSceneToSvg(grid: Grid, scene: EvaluatedScene, opts: SvgOptions = {}): string {
  const precision = opts.precision ?? 3;
  if (!Number.isInteger(precision) || precision < 0 || precision > 6) {
    throw new RangeError(`precision must be a whole number from 0 to 6, got ${precision}`);
  }
  const maxChars = opts.maxChars ?? SVG_MAX_CHARS;
  const width = opts.width ?? SVG_DEFAULT_WIDTH;
  if (!Number.isFinite(width) || width >= 1e15) {
    throw new RangeError(`width must be a finite number below 1e15, got ${width}`);
  }
  const size = exportSize(grid, width);
  const sx = size.width / grid.width;
  const sy = size.height / grid.height;
  const num = (n: number) => formatNumber(n, precision);

  const lines: string[] = [];
  let chars = 0;
  const push = (line: string) => {
    chars += line.length + 1;
    if (chars > maxChars) throw new RangeError(`The SVG is too large: more than ${maxChars.toLocaleString("en-US")} characters`);
    lines.push(line);
  };

  /** The shape's outline attributes at `radius`: points for a polygon, cx cy r for a circle. */
  const outline = (g: Geometry, radius: number): string => {
    if (g.kind === "circle") return `cx="${num(g.cx)}" cy="${num(g.cy)}" r="${num(radius)}"`;
    const cos = Math.cos(g.rotation);
    const sin = Math.sin(g.rotation);
    const points = polygonVertices(g.sides, radius).map((p) => `${num(g.cx + p.x * cos - p.y * sin)},${num(g.cy + p.x * sin + p.y * cos)}`);
    return `points="${points.join(" ")}"`;
  };

  push('<?xml version="1.0" encoding="UTF-8"?>');
  push(`<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}">`);
  const title = opts.title?.trim();
  if (title) push(`<title>${xmlEscape(title)}</title>`);
  if (!opts.transparent) {
    const bg = scene.background;
    push(`<rect width="${size.width}" height="${size.height}" ${paintAttrs("fill", bg.hue, bg.saturation, bg.lightness, 1)}/>`);
  }

  scene.layers.forEach((layer, index) => {
    push(`<g data-layer="${index + 1}" data-shape="${xmlEscape(layer.shape)}" stroke-linejoin="miter" stroke-miterlimit="10">`);
    for (const { cell, values } of layer.records) {
      const plan = planShape(layer.shape, values, cell, sx, sy);
      if (!plan) continue;
      const { geometry: g, fillOn, strokeOn } = plan;
      const tag = g.kind === "circle" ? "circle" : "polygon";
      const fill = fillOn ? paintAttrs("fill", values.fillHue, values.fillSat, values.fillLight, values.fillAlpha) : "";
      const stroke = strokeOn
        ? `${paintAttrs("stroke", values.strokeHue, values.strokeSat, values.strokeLight, values.strokeAlpha)} stroke-width="${num(g.strokeWidth)}"`
        : "";
      const fillOutline = fillOn ? outline(g, g.fillRadius) : "";
      const strokeOutline = strokeOn ? outline(g, g.strokeRadius) : "";
      if (fillOn && strokeOn && fillOutline === strokeOutline) {
        push(`<${tag} ${fillOutline} ${fill} ${stroke}/>`);
        continue;
      }
      if (fillOn) push(`<${tag} ${fillOutline} ${fill}/>`);
      if (strokeOn) push(`<${tag} ${strokeOutline} fill="none" ${stroke}/>`);
    }
    push("</g>");
  });
  push("</svg>");
  return `${lines.join("\n")}\n`;
}
