import type { Grid } from "../grid/types";
import type { EvaluatedScene } from "../scene";
import { formatBytes } from "./format";
import type { ExportRisk } from "./size";

/** An SVG of more cells than this (150 x 150) gets a warning. It is still exported. */
export const SVG_COMFORT_CELLS = 22_500;

/** An SVG estimated above this many bytes (20 MB) gets a warning. */
export const SVG_WARN_BYTES = 20_000_000;

/**
 * An SVG estimated above this many bytes (200 MB, about 1,000,000 elements) is refused. The writer works in one
 * synchronous pass, so this bounds how long a page can be frozen; no browser or editor opens such a file anyway.
 * For the shipped presets the estimate is 1.0 to 1.8 x the real size at width 1000, and it is not below the real
 * size for a heavy 64-sided 100 x 100 scene at 1080, 2160, 3840 and 8192 (all tested), far below the JavaScript
 * string limit.
 */
export const SVG_MAX_BYTES = 200_000_000;

// Byte costs per element at 3 decimals, rounded up a little. A polygon is its tag and colour attributes plus
// about 16 bytes per vertex ("1234.567,1234.567 "); a stroke element adds the stroke attributes.
const FIXED = 400;
const GROUP = 90;
const POLYGON_FILL = 60;
const POLYGON_STROKE = 95;
const CIRCLE_FILL = 70;
const CIRCLE_STROKE = 110;
const PER_VERTEX = 18;
// Oval (ellipse), roundrect (rect with rx, ry and perhaps a transform) and ring (a path of two circles) elements.
const ELLIPSE_FILL = 100;
const ELLIPSE_STROKE = 140;
const RECT_FILL = 150;
const RECT_STROKE = 190;
const RING_FILL = 240;
const RING_STROKE = 280;

/**
 * Estimate the size of the SVG `renderSceneToSvg` would write, in bytes, without writing it. It walks the
 * records once (no geometry), so it takes a few milliseconds even for hundreds of thousands of records. It counts
 * a fill element and a stroke element per cell whenever the properties say they would show, so it errs high for
 * the shipped presets and the tested widths (a centred stroke is really one element, and a clamped stroke may
 * vanish). It does not take a width: it assumes coordinates of up to about 4 digits before the decimal point
 * (widths up to the web's 8192); wider exports of heavy scenes can exceed it.
 */
export function estimateSvgBytes(scene: EvaluatedScene): number {
  let total = FIXED + scene.layers.filter((l) => l.drawn).length * GROUP;
  for (const layer of scene.layers) {
    if (!layer.drawn) continue;
    // Fixed bytes of the fill and stroke elements of this shape, and how many vertices a star or polygon prints.
    let fillBytes = CIRCLE_FILL;
    let strokeBytes = CIRCLE_STROKE;
    let perCount = 0;
    let fixedVertices = 0; // a custom polygon prints its own points, whatever `sides` says
    switch (layer.shape) {
      case "custom":
        fillBytes = POLYGON_FILL;
        strokeBytes = POLYGON_STROKE;
        fixedVertices = layer.polygon?.points.length ?? 0;
        break;
      case "polygon":
      case "star":
        fillBytes = POLYGON_FILL;
        strokeBytes = POLYGON_STROKE;
        perCount = layer.shape === "star" ? 2 : 1;
        break;
      case "oval":
        fillBytes = ELLIPSE_FILL;
        strokeBytes = ELLIPSE_STROKE;
        break;
      case "roundrect":
        fillBytes = RECT_FILL;
        strokeBytes = RECT_STROKE;
        break;
      case "ring":
        fillBytes = RING_FILL;
        strokeBytes = RING_STROKE;
        break;
    }
    for (const { values } of layer.records) {
      if (!(values.visible > 0.5) || !(values.size > 0)) continue;
      const fill = values.fillAlpha > 0;
      const stroke = values.strokeAlpha > 0 && values.strokeWidth > 0;
      if (!fill && !stroke) continue;
      const sides = Number.isFinite(values.sides) ? Math.min(Math.max(Math.round(values.sides), 3), 64) : 6;
      const vertices = (fixedVertices > 0 ? fixedVertices : perCount * sides) * PER_VERTEX;
      if (fill) total += fillBytes + vertices;
      if (stroke) total += strokeBytes + vertices;
    }
  }
  return total;
}

/** Judge an SVG estimate: warn for a large cell count or size, block above the hard ceiling. */
export function describeSvgRisk(grid: Pick<Grid, "cols" | "rows">, estimatedBytes: number): ExportRisk {
  const cells = grid.cols * grid.rows;
  const size = formatBytes(estimatedBytes);
  const summary = `about ${size} (${cells.toLocaleString("en-US")} cells)`;
  if (estimatedBytes > SVG_MAX_BYTES) {
    return {
      level: "blocked",
      summary,
      message: `This SVG would be about ${size}, over the ${formatBytes(SVG_MAX_BYTES)} limit, so it will not be created (it would take very long and could freeze the page). Use fewer cells or layers, or export a PNG.`,
    };
  }
  if (cells > SVG_COMFORT_CELLS || estimatedBytes > SVG_WARN_BYTES) {
    return {
      level: "warn",
      summary,
      message: `Large SVG: about ${size}. It may take a while to create and may be slow to open in a browser or an editor. A PNG is much lighter at this size.`,
    };
  }
  return { level: "ok", summary, message: null };
}
