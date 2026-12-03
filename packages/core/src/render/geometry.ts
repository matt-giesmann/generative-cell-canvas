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

/**
 * Turn one cell's property values into pixel geometry. `sx` and `sy` convert
 * grid units to pixels. Sizes are fractions of the cell's smaller pixel side.
 *
 * The stroke band lies between `apothem - w * (1 - align)` and
 * `apothem + w * align`, where the apothem is the distance from the center to
 * the middle of a polygon edge (the radius for a circle). The path the stroke
 * is drawn along is the band's center line. For a regular polygon, offsetting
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
  const cellPx = Math.min(cell.width * sx, cell.height * sy);
  const fillRadius = (Math.max(values.size, 0) * cellPx) / 2;
  const sides = shape === "polygon" ? clamp(Math.round(values.sides), 3, 64) : 0;
  const apothem = shape === "polygon" ? fillRadius * Math.cos(Math.PI / sides) : fillRadius;
  const align = clamp(values.strokeAlign, 0, 1);
  let strokeWidth = Math.max(values.strokeWidth, 0) * cellPx;
  if (align < 1) strokeWidth = Math.min(strokeWidth, apothem / (1 - align));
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
    rotation: values.rotation,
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
