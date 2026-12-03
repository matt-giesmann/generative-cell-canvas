/** A shape a layer can draw. Geometry lives in render/geometry.ts. */
export interface ShapeDef {
  name: string;
  description: string;
  /** Whether the `sides` property applies. */
  usesSides: boolean;
}

export const SHAPES: readonly Readonly<ShapeDef>[] = Object.freeze([
  Object.freeze({
    name: "polygon",
    description: "Regular polygon. The first vertex points right, so 6 sides is a flat-top hexagon. Uses the `sides` property.",
    usesSides: true,
  }),
  Object.freeze({ name: "circle", description: "Circle. Ignores `sides`.", usesSides: false }),
]);

export function listShapes(): readonly Readonly<ShapeDef>[] {
  return SHAPES;
}

export function getShape(name: string): Readonly<ShapeDef> | undefined {
  return SHAPES.find((s) => s.name === name);
}
