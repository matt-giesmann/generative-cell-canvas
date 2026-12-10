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
 * decides what is painted; the fill is the shape's outline (polygon, circle, ellipse, rect with rx, star or custom polygon (`fill-rule="evenodd"` only when the polygon says so), or a ring path with two
 * circles and `fill-rule="evenodd"`), the stroke a second outline along the stroke path (the centre line of the stroke band, which is how inward, centred and outward alignment work:
 * no clipping is needed) with the same width, and `miter` joins with limit 10 like the canvas. When both radii
 * print identically (centred stroke) they share one element. Rotation is applied to polygon and star vertices and written as a `transform` on ellipses and rects.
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

  /** `transform="rotate(...)"` about the cell centre for shapes whose elements cannot carry a rotation themselves (empty for 0). */
  const rotateAttr = (g: Geometry): string => {
    const deg = formatNumber((g.rotation * 180) / Math.PI, 6);
    return deg === "0" ? "" : ` transform="rotate(${deg} ${num(g.cx)} ${num(g.cy)})"`;
  };

  /** Rotate `points` (relative to the centre, unrotated) about the centre and print them as an SVG points list. */
  const pointsAttr = (g: Geometry, pts: { x: number; y: number }[]): string => {
    const cos = Math.cos(g.rotation);
    const sin = Math.sin(g.rotation);
    return `points="${pts.map((p) => `${num(g.cx + p.x * cos - p.y * sin)},${num(g.cy + p.x * sin + p.y * cos)}`).join(" ")}"`;
  };

  /** One full circle as path data (two half-turn arcs, which an SVG arc cannot do in one piece). */
  const circlePath = (cx: number, cy: number, r: number): string =>
    `M${num(cx + r)} ${num(cy)}A${num(r)} ${num(r)} 0 1 1 ${num(cx - r)} ${num(cy)}A${num(r)} ${num(r)} 0 1 1 ${num(cx + r)} ${num(cy)}Z`;

  /**
   * The element tag and geometry attributes of the shape's fill (`stroke` false) or of the path its stroke follows
   * (`stroke` true): the same numbers the canvas traces in `traceOutline` / `tracePath`.
   */
  const outline = (g: Geometry, stroke: boolean): { tag: string; attrs: string } => {
    const radius = stroke ? g.strokeRadius : g.fillRadius;
    switch (g.kind) {
      case "circle":
        return { tag: "circle", attrs: `cx="${num(g.cx)}" cy="${num(g.cy)}" r="${num(radius)}"` };
      case "oval": {
        const rx = stroke ? g.strokeHalfWidth : g.halfWidth;
        const ry = stroke ? g.strokeHalfHeight : g.halfHeight;
        return { tag: "ellipse", attrs: `cx="${num(g.cx)}" cy="${num(g.cy)}" rx="${num(rx)}" ry="${num(ry)}"${rotateAttr(g)}` };
      }
      case "roundrect": {
        const hw = stroke ? g.strokeHalfWidth : g.halfWidth;
        const hh = stroke ? g.strokeHalfHeight : g.halfHeight;
        const cr = Math.min(stroke ? g.strokeCornerRadius : g.cornerRadius, hw, hh);
        const corner = cr > 0 ? ` rx="${num(cr)}" ry="${num(cr)}"` : "";
        return {
          tag: "rect",
          attrs: `x="${num(g.cx - hw)}" y="${num(g.cy - hh)}" width="${num(2 * hw)}" height="${num(2 * hh)}"${corner}${rotateAttr(g)}`,
        };
      }
      case "star":
      case "custom":
        return { tag: "polygon", attrs: pointsAttr(g, stroke ? g.strokePoints : g.fillPoints) };
      case "ring": {
        const hole = stroke ? g.strokeHoleRadius : g.holeRadius;
        return { tag: "path", attrs: `d="${circlePath(g.cx, g.cy, radius)}${hole > 0 ? circlePath(g.cx, g.cy, hole) : ""}"` };
      }
      default:
        return { tag: "polygon", attrs: pointsAttr(g, polygonVertices(g.sides, radius)) };
    }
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
    if (!layer.drawn) return; // data-layer stays the layer's position, so the numbers of the others do not shift
    push(`<g data-layer="${index + 1}" data-shape="${xmlEscape(layer.shape)}" stroke-linejoin="miter" stroke-miterlimit="10">`);
    for (const { cell, values } of layer.records) {
      const plan = planShape(layer.shape, values, cell, sx, sy, layer.polygon);
      if (!plan) continue;
      const { geometry: g, fillOn, strokeOn } = plan;
      const evenodd = g.fillRule === "evenodd" ? ' fill-rule="evenodd"' : "";
      const fill = fillOn ? paintAttrs("fill", values.fillHue, values.fillSat, values.fillLight, values.fillAlpha) : "";
      const stroke = strokeOn
        ? `${paintAttrs("stroke", values.strokeHue, values.strokeSat, values.strokeLight, values.strokeAlpha)} stroke-width="${num(g.strokeWidth)}"`
        : "";
      const fillShape = fillOn ? outline(g, false) : null;
      const strokeShape = strokeOn ? outline(g, true) : null;
      if (fillShape && strokeShape && fillShape.attrs === strokeShape.attrs) {
        push(`<${fillShape.tag} ${fillShape.attrs} ${fill}${evenodd} ${stroke}/>`);
        continue;
      }
      if (fillShape) push(`<${fillShape.tag} ${fillShape.attrs} ${fill}${evenodd}/>`);
      if (strokeShape) push(`<${strokeShape.tag} ${strokeShape.attrs} fill="none" ${stroke}/>`);
    }
    push("</g>");
  });
  push("</svg>");
  return `${lines.join("\n")}\n`;
}
