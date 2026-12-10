/** A shape a layer can draw. Geometry lives in render/geometry.ts. */
export interface ShapeDef {
  name: string;
  description: string;
  /** The shape-specific properties it uses (of `sides`, `aspect`, `innerRatio`, `corner`); the common ones apply to every shape. */
  properties: readonly string[];
  /** Whether the `sides` property applies (derived from `properties`). */
  usesSides: boolean;
}

function shape(name: string, description: string, properties: string[]): Readonly<ShapeDef> {
  return Object.freeze({ name, description, properties: Object.freeze(properties), usesSides: properties.includes("sides") });
}

export const SHAPES: readonly Readonly<ShapeDef>[] = Object.freeze([
  shape("polygon", "Regular polygon. The first vertex points right, so 6 sides is a flat-top hexagon. Uses the `sides` property.", ["sides"]),
  shape("circle", "Circle. Ignores `sides`.", []),
  shape(
    "oval",
    "Ellipse centered in the cell. Uses `aspect` (width / height): the longer side equals `size`, the shorter is size * aspect or size / aspect. " +
      "`strokeAlign` offsets both radii by the same amount, which is exact only for a circle (aspect 1): other ratios are an approximation, since the true offset of an ellipse is not an ellipse.",
    ["aspect"],
  ),
  shape(
    "star",
    "Star with `sides` points (3 to 64); the first point faces right. `size` is the circumscribed diameter (outer radius = size / 2), `innerRatio` the inner radius divided by the outer. " +
      "`strokeAlign` offsets every edge along its normal and joins neighbours with a miter, so corners stay sharp (an exact offset would round them) and an outward tip moves at most 10 times the offset.",
    ["sides", "innerRatio"],
  ),
  shape(
    "roundrect",
    "Rounded rectangle centered in the cell. Uses `aspect` (width / height; the longer side equals `size`) and `corner` (corner radius as a fraction of the shorter half-side: 0 square, 1 stadium or circle). " +
      "`strokeAlign` moves the sides and the corner radius by the offset (exact); an inward offset past the corner radius leaves a sharp corner, which is an approximation.",
    ["aspect", "corner"],
  ),
  shape(
    "ring",
    "Ring (annulus): outer diameter `size`, hole radius = outer radius * `innerRatio`; the hole is transparent. " +
      "`strokeAlign` strokes both circles: the outer one moves by the offset and the hole's by the opposite (exact); an inward stroke cannot be wider than the ring.",
    ["innerRatio"],
  ),
  shape(
    "custom",
    "A polygon you drew: the layer's `polygon` key names one of the scene's polygons (fixed points, y down, authored in -1..1 around the cell centre). " +
      "It is scaled so its farthest point from the centre lies on the circumscribed radius (size / 2) and turned by `rotation`; the polygon's fill rule (nonzero or evenodd) decides which overlaps are filled. " +
      "`strokeAlign` offsets every edge along its normal and joins neighbours with a miter, like the star: exact on simple outlines, but a concave polygon or a large offset can make the offset outline cross itself.",
    [],
  ),
]);

export function listShapes(): readonly Readonly<ShapeDef>[] {
  return SHAPES;
}

export function getShape(name: string): Readonly<ShapeDef> | undefined {
  return SHAPES.find((s) => s.name === name);
}
