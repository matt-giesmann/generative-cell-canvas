import type { Cell } from "../grid/types";
import { getProperty } from "../registry/properties";
import type { FillRule, PolygonSpec } from "../scene";

const SHAPE_KINDS = ["polygon", "circle", "oval", "star", "roundrect", "ring", "custom"] as const;

export type ShapeKind = "polygon" | "circle" | "oval" | "star" | "roundrect" | "ring" | "custom";

export interface Point {
  x: number;
  y: number;
}

export interface Geometry {
  kind: ShapeKind;
  /** Polygon side count or star point count (clamped to 3..64); 0 for the other shapes. */
  sides: number;
  /** Cell center in pixels. */
  cx: number;
  cy: number;
  /**
   * Circumradius (polygon, star), radius (circle), outer radius (ring) of the filled shape, in pixels. For oval and
   * roundrect it is half the longer side (the shape's `size`).
   */
  fillRadius: number;
  /**
   * Radius of the path the stroke is drawn along, in pixels: the same kinds as `fillRadius`. For oval and roundrect
   * the larger of the two stroke half-sides; for a star the largest vertex distance of `strokePoints`.
   */
  strokeRadius: number;
  /** Stroke line width in pixels, after clamping. */
  strokeWidth: number;
  /** Radians, applied about the cell center. */
  rotation: number;
  /** Half-width and half-height of the filled oval or roundrect (0 for other shapes), in pixels. */
  halfWidth: number;
  halfHeight: number;
  /** Half-width and half-height of the path the stroke follows (oval, roundrect; 0 otherwise). */
  strokeHalfWidth: number;
  strokeHalfHeight: number;
  /** Corner radius of the filled roundrect and of its stroke path, in pixels (0 for other shapes). */
  cornerRadius: number;
  strokeCornerRadius: number;
  /** Hole radius of the filled ring and of its stroke path (the second circle), in pixels (0 for other shapes). */
  holeRadius: number;
  strokeHoleRadius: number;
  /**
   * Outline vertices for the fill and the stroke path, relative to the center, unrotated; empty for the other shapes.
   * Star: alternating outer and inner, the first one pointing right. Custom: the polygon's points scaled so the farthest
   * lies at `fillRadius`, in the polygon's own order (empty when nothing is drawn: all points at the origin or no size).
   */
  fillPoints: Point[];
  strokePoints: Point[];
  /** How overlaps are filled: the polygon's rule for custom, "evenodd" for a ring, "nonzero" otherwise. */
  fillRule: FillRule;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);
const finite = (x: number | undefined, fallback: number): number =>
  typeof x === "number" && Number.isFinite(x) ? x : fallback;

/** Longest stroke miter at a star vertex (outward offsets), as a multiple of the offset distance; same as the canvas miter limit. */
const MITER_LIMIT = 10;

/** A property's value, clamped to its registry range; non-finite or missing becomes the registry default. */
function prop(values: Record<string, number>, name: string): number {
  const def = getProperty(name)!;
  return clamp(finite(values[name], def.default), def.min ?? -Infinity, def.max ?? Infinity);
}

/** Vertices of a star centered on the origin: `points` outer vertices at `outer`, between them inner vertices at `inner`; the first outer vertex points right. */
export function starVertices(points: number, outer: number, inner: number): Point[] {
  const out: Point[] = [];
  for (let k = 0; k < 2 * points; k++) {
    const a = (Math.PI * k) / points;
    const r = k % 2 === 0 ? outer : inner;
    out.push({ x: r * Math.cos(a), y: r * Math.sin(a) });
  }
  return out;
}

/**
 * Offset a polygon (vertices in increasing angle around the origin) by `d` pixels along its edge normals: outward for
 * d > 0, inward for d < 0. Each vertex moves to the intersection of its two shifted edges (a miter), so every edge
 * is offset exactly. Outward, a sharp vertex's displacement is limited to `MITER_LIMIT * d`.
 */
export function offsetPolygon(pts: Point[], d: number): Point[] {
  const n = pts.length;
  const normal = (a: Point, b: Point): Point => {
    const ex = b.x - a.x;
    const ey = b.y - a.y;
    const len = Math.hypot(ex, ey) || 1;
    return { x: ey / len, y: -ex / len };
  };
  return pts.map((p, i) => {
    const n1 = normal(pts[(i + n - 1) % n], p);
    const n2 = normal(p, pts[(i + 1) % n]);
    const denom = Math.max(1 + n1.x * n2.x + n1.y * n2.y, 1e-9);
    let mx = (n1.x + n2.x) / denom;
    let my = (n1.y + n2.y) / denom;
    const len = Math.hypot(mx, my);
    if (d > 0 && len > MITER_LIMIT) {
      mx *= MITER_LIMIT / len;
      my *= MITER_LIMIT / len;
    }
    return { x: p.x + d * mx, y: p.y + d * my };
  });
}

/** Twice the signed area of a polygon (positive when the vertices run in increasing angle around the origin, the orientation `offsetPolygon` expects). */
function signedArea2(pts: Point[]): number {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    a += p.x * q.y - q.x * p.y;
  }
  return a;
}

/** `offsetPolygon` for a polygon wound either way: a clockwise one is offset reversed, then put back in its order. */
function offsetAnyWinding(pts: Point[], d: number): Point[] {
  if (signedArea2(pts) >= 0) return offsetPolygon(pts, d);
  return offsetPolygon([...pts].reverse(), d).reverse();
}

/**
 * Turn one cell's property values into pixel geometry. `sx` and `sy` convert
 * grid units to pixels. Sizes are fractions of the cell's unit: its smaller
 * pixel side for square cells, or its `fit` diameter (times the smaller scale,
 * so shapes are never stretched) for hex cells, where `size` 1 makes a
 * 6-sided polygon fill the cell edge to edge.
 *
 * Shapes (R = size * unit / 2, all centered in the cell):
 * - polygon, circle: circumradius / radius R.
 * - oval: the longer side is `size`; aspect a (width / height, 0.1..10): a >= 1 gives half-width R, half-height R / a;
 *   a < 1 gives half-height R, half-width R * a.
 * - roundrect: same box as the oval; corner radius = corner (0..1) * the shorter half-side.
 * - star: `sides` points (3..64), outer radius R, inner radius R * innerRatio (0.05..0.95).
 * - ring: outer radius R, hole radius R * innerRatio.
 * - custom: the `polygon` argument's points, scaled uniformly so the farthest point from the cell center lies at R
 *   (not re-centered; all points at the origin, or R = 0, gives no points and nothing is drawn).
 *
 * The stroke band lies between the outline offset by `-w * (1 - align)` and by `+w * align`. The path the stroke
 * is drawn along is the band's center line, the outline offset by d = w * (align - 0.5). For a polygon the offset is
 * measured at the apothem (the distance from the center to the middle of an edge). Stroke width is also capped at one cell side, and an inward band cannot pass the
 * center (polygon, circle: the apothem; oval, roundrect: the shorter half-side; star: the distance from the center
 * to an edge; ring: the ring thickness, and an outward band cannot shrink the hole past 0).
 * - custom: like the star, each edge moves by d along its normal (whichever way the points wind) and each vertex is the
 *   miter of its neighbours, outward tip displacement limited to 10 d. For a concave polygon, or an offset deeper than
 *   the polygon is thick, the offset outline can cross itself; an inward stroke is only capped at R.
 * - polygon, circle, roundrect, star, ring: the offset is exact along edges and arcs. Roundrect: sides move by d
 *   and the corner radius becomes max(cr + d, 0). Star: edges move by d along their normals and each vertex is the
 *   miter of its neighbours (corners stay sharp instead of rounded, outward tip displacement limited to 10 d).
 *   Ring: the outer radius moves by d and the hole radius by -d (the stroke follows both circles).
 * - oval: both radii move by d. That is exact only for a circle; for other ratios it is an approximation (the true
 *   offset of an ellipse is not an ellipse, and the band's thickness varies slightly around the outline).
 *
 * Non-finite or missing values (undefined, NaN, Infinity) are treated as 0 (the property's default for sides,
 * aspect, innerRatio and corner), so the result is always finite. aspect, innerRatio and corner are clamped to
 * their registry ranges. Precondition: `sx` and `sy` are
 * positive finite numbers and the cell is finite. For a regular polygon, offsetting
 * the edges by d changes the circumradius by d / cos(PI / sides).
 */
export function resolveGeometry(
  shape: string,
  values: Record<string, number>,
  cell: Cell,
  sx: number,
  sy: number,
  polygon?: PolygonSpec
): Geometry {
  if (!(SHAPE_KINDS as readonly string[]).includes(shape)) throw new Error(`Unknown shape '${shape}'`);
  const kind = shape as ShapeKind;
  const fitPx = cell.fit !== undefined && Number.isFinite(cell.fit) && cell.fit > 0 ? cell.fit * Math.min(sx, sy) : 0;
  const cellPx = fitPx > 0 ? fitPx : Math.min(cell.width * sx, cell.height * sy);
  const fillRadius = (Math.max(finite(values.size, 0), 0) * cellPx) / 2;
  const sides = kind === "polygon" || kind === "star" ? clamp(Math.round(finite(values.sides, 6)), 3, 64) : 0;

  const aspect = prop(values, "aspect");
  const innerRatio = prop(values, "innerRatio");
  const corner = prop(values, "corner");
  const boxed = kind === "oval" || kind === "roundrect";
  const halfWidth = boxed ? (aspect >= 1 ? fillRadius : fillRadius * aspect) : 0;
  const halfHeight = boxed ? (aspect >= 1 ? fillRadius / aspect : fillRadius) : 0;
  const cornerRadius = kind === "roundrect" ? corner * Math.min(halfWidth, halfHeight) : 0;
  const holeRadius = kind === "ring" ? fillRadius * innerRatio : 0;
  let fillPoints: Point[] = [];
  if (kind === "star") fillPoints = starVertices(sides, fillRadius, fillRadius * innerRatio);
  else if (kind === "custom") {
    if (!polygon || !Array.isArray(polygon.points)) throw new Error("The custom shape needs a polygon");
    const farthest = Math.max(0, ...polygon.points.map(([x, y]) => Math.hypot(x, y)));
    const k = farthest > 0 ? fillRadius / farthest : 0;
    if (k > 0 && Number.isFinite(k)) fillPoints = polygon.points.map(([x, y]) => ({ x: x * k, y: y * k }));
  }

  // How deep an inward band can go, and how far an outward band can go (only a ring's hole limits that).
  let depth = fillRadius;
  let outwardLimit = Infinity;
  if (kind === "polygon") depth = fillRadius * Math.cos(Math.PI / sides);
  else if (boxed) depth = Math.min(halfWidth, halfHeight);
  else if (kind === "star") {
    const o = fillPoints[0];
    const i = fillPoints[1];
    depth = Math.abs(o.x * i.y - o.y * i.x) / (Math.hypot(o.x - i.x, o.y - i.y) || 1);
  } else if (kind === "ring") {
    depth = fillRadius - holeRadius;
    outwardLimit = holeRadius;
  }
  const align = clamp(finite(values.strokeAlign, 0), 0, 1);
  let strokeWidth = Math.max(finite(values.strokeWidth, 0), 0) * cellPx;
  if (align < 1) strokeWidth = Math.min(strokeWidth, depth / (1 - align));
  if (align > 0) strokeWidth = Math.min(strokeWidth, outwardLimit / align);
  strokeWidth = Math.min(strokeWidth, cellPx);
  const d = strokeWidth * (align - 0.5);

  let strokeRadius: number;
  if (kind === "polygon") strokeRadius = (depth + d) / Math.cos(Math.PI / sides);
  else if (kind === "circle") strokeRadius = depth + d;
  else if (kind === "ring") strokeRadius = fillRadius + d;
  else if (boxed) strokeRadius = Math.max(halfWidth, halfHeight) + d;
  else strokeRadius = 0;
  const strokePoints = kind === "star" ? offsetPolygon(fillPoints, d) : kind === "custom" ? offsetAnyWinding(fillPoints, d) : [];
  if (kind === "custom") strokeRadius = Math.max(0, ...strokePoints.map((p) => Math.hypot(p.x, p.y)));
  if (kind === "star") strokeRadius = Math.max(...strokePoints.map((p) => Math.hypot(p.x, p.y)));
  return {
    kind,
    sides,
    cx: cell.cx * sx,
    cy: cell.cy * sy,
    fillRadius,
    strokeRadius,
    strokeWidth,
    rotation: finite(values.rotation, 0),
    halfWidth,
    halfHeight,
    strokeHalfWidth: boxed ? Math.max(halfWidth + d, 0) : 0,
    strokeHalfHeight: boxed ? Math.max(halfHeight + d, 0) : 0,
    cornerRadius,
    strokeCornerRadius: kind === "roundrect" ? Math.max(cornerRadius + d, 0) : 0,
    holeRadius,
    strokeHoleRadius: kind === "ring" ? Math.max(holeRadius - d, 0) : 0,
    fillPoints,
    strokePoints,
    fillRule: kind === "custom" ? (polygon?.fillRule === "evenodd" ? "evenodd" : "nonzero") : kind === "ring" ? "evenodd" : "nonzero",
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
  sy: number,
  polygon?: PolygonSpec
): ShapePlan | null {
  if (!(values.visible > 0.5)) return null;
  const geometry = resolveGeometry(shape, values, cell, sx, sy, polygon);
  const hasOutline = geometry.kind !== "custom" || geometry.fillPoints.length > 0; // a polygon of points all at the origin has none
  const fillOn = values.fillAlpha > 0 && geometry.fillRadius > 0 && hasOutline;
  const strokeOn =
    values.strokeAlpha > 0 && geometry.fillRadius > 0 && geometry.strokeWidth > 0 && geometry.strokeRadius > 0 && hasOutline;
  return fillOn || strokeOn ? { geometry, fillOn, strokeOn } : null;
}
