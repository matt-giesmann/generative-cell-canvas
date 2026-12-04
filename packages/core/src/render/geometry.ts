import type { Cell } from "../grid/types";

export interface Geometry {
  kind: "polygon" | "circle";
  /** Polygon side count (clamped to 3..64); 0 for circles. */
  sides: number;
  /** Cell center in pixels. */
  cx: number;
  cy: number;
  /** Circumradius (polygon) or radius (circle) of the filled shape, in pixels. */
  fillRadius: number;
  /** Radius of the path the stroke is drawn along, in pixels. */
  strokeRadius: number;
  /** Stroke line width in pixels, after clamping. */
  strokeWidth: number;
  /** Radians, applied about the cell center. */
  rotation: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);
const finite = (x: number | undefined, fallback: number): number =>
  typeof x === "number" && Number.isFinite(x) ? x : fallback;

/**
 * Turn one cell's property values into pixel geometry. `sx` and `sy` convert
 * grid units to pixels. Sizes are fractions of the cell's unit: its smaller
 * pixel side for square cells, or its `fit` diameter (times the smaller scale,
 * so shapes are never stretched) for hex cells, where `size` 1 makes a
 * 6-sided polygon fill the cell edge to edge.
 *
 * The stroke band lies between `apothem - w * (1 - align)` and
 * `apothem + w * align`, where the apothem is the distance from the center to
 * the middle of a polygon edge (the radius for a circle). The path the stroke
 * is drawn along is the band's center line. Stroke width is also capped at one
 * cell side.
 *
 * Non-finite or missing values (undefined, NaN, Infinity) are treated as 0
 * (sides: 6), so the result is always finite. Precondition: `sx` and `sy` are
 * positive finite numbers and the cell is finite. For a regular polygon, offsetting
 * the edges by d changes the circumradius by d / cos(PI / sides).
 */
export function resolveGeometry(
  shape: string,
  values: Record<string, number>,
  cell: Cell,
  sx: number,
  sy: number
): Geometry {
  if (shape !== "polygon" && shape !== "circle") throw new Error(`Unknown shape '${shape}'`);
  const fitPx = cell.fit !== undefined && Number.isFinite(cell.fit) && cell.fit > 0 ? cell.fit * Math.min(sx, sy) : 0;
  const cellPx = fitPx > 0 ? fitPx : Math.min(cell.width * sx, cell.height * sy);
  const fillRadius = (Math.max(finite(values.size, 0), 0) * cellPx) / 2;
  const sides = shape === "polygon" ? clamp(Math.round(finite(values.sides, 6)), 3, 64) : 0;
  const apothem = shape === "polygon" ? fillRadius * Math.cos(Math.PI / sides) : fillRadius;
  const align = clamp(finite(values.strokeAlign, 0), 0, 1);
  let strokeWidth = Math.max(finite(values.strokeWidth, 0), 0) * cellPx;
  if (align < 1) strokeWidth = Math.min(strokeWidth, apothem / (1 - align));
  strokeWidth = Math.min(strokeWidth, cellPx);
  const centerApothem = apothem + strokeWidth * (align - 0.5);
  const strokeRadius = shape === "polygon" ? centerApothem / Math.cos(Math.PI / sides) : centerApothem;
  return {
    kind: shape,
    sides,
    cx: cell.cx * sx,
    cy: cell.cy * sy,
    fillRadius,
    strokeRadius,
    strokeWidth,
    rotation: finite(values.rotation, 0),
  };
}

/**
 * Vertices of a regular polygon centered on the origin. The first vertex is at
 * angle 0 (pointing right), so 6 sides is a flat-top hexagon. Rotation is
 * applied by the caller (a canvas transform or an SVG transform).
 */
export function polygonVertices(sides: number, radius: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < sides; k++) {
    const a = (2 * Math.PI * k) / sides;
    out.push({ x: radius * Math.cos(a), y: radius * Math.sin(a) });
  }
  return out;
}

/** What to draw for one cell: the geometry and whether the fill and the stroke are painted. */
export interface ShapePlan {
  geometry: Geometry;
  fillOn: boolean;
  strokeOn: boolean;
}

/**
 * Decide what one cell paints. Returns null when the cell is hidden (`visible` must be above 0.5) or when
 * neither fill nor stroke would be visible. The canvas renderer and the SVG writer both call this, so they
 * cannot disagree about which shapes exist.
 */
export function planShape(
  shape: string,
  values: Record<string, number>,
  cell: Cell,
  sx: number,
  sy: number
): ShapePlan | null {
  if (!(values.visible > 0.5)) return null;
  const geometry = resolveGeometry(shape, values, cell, sx, sy);
  const fillOn = values.fillAlpha > 0 && geometry.fillRadius > 0;
  const strokeOn =
    values.strokeAlpha > 0 && geometry.fillRadius > 0 && geometry.strokeWidth > 0 && geometry.strokeRadius > 0;
  return fillOn || strokeOn ? { geometry, fillOn, strokeOn } : null;
}
