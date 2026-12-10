/** One per-layer property that a formula can drive. */
export interface PropertyDef {
  name: string;
  default: number;
  min?: number;
  max?: number;
  /** Human-readable unit, shown by UIs and listed to chat sessions. */
  unit: string;
  description: string;
}

const DEFS: PropertyDef[] = [
  { name: "fillHue", default: 200, unit: "degrees (wraps)", description: "Hue of the fill color." },
  { name: "fillSat", default: 0.7, min: 0, max: 1, unit: "0-1", description: "Saturation of the fill color." },
  { name: "fillLight", default: 0.5, min: 0, max: 1, unit: "0-1", description: "Lightness of the fill color." },
  { name: "fillAlpha", default: 1, min: 0, max: 1, unit: "0-1", description: "Opacity of the fill. 0 draws no fill." },
  { name: "strokeHue", default: 0, unit: "degrees (wraps)", description: "Hue of the stroke color." },
  { name: "strokeSat", default: 0.7, min: 0, max: 1, unit: "0-1", description: "Saturation of the stroke color." },
  { name: "strokeLight", default: 0.6, min: 0, max: 1, unit: "0-1", description: "Lightness of the stroke color." },
  { name: "strokeAlpha", default: 1, min: 0, max: 1, unit: "0-1", description: "Opacity of the stroke. 0 draws no stroke." },
  {
    name: "strokeWidth", default: 0, min: 0, unit: "fraction of cell",
    description: "Stroke thickness as a fraction of the cell's size unit: the smaller side for square cells, the circumscribed diameter (fit) for hex cells. 0 draws no stroke.",
  },
  {
    name: "strokeAlign", default: 0, min: 0, max: 1, unit: "0-1",
    description: "Where the stroke sits on the outline: 0 grows inward (default), 0.5 is centered, 1 grows outward.",
  },
  {
    name: "size", default: 1, min: 0, unit: "fraction of cell",
    description: "Diameter of the shape's circumscribed circle as a fraction of the cell's size unit: the smaller side for square cells, the circumscribed diameter (fit) for hex cells. 1 fills the cell; on hex cells a 6-sided polygon at size 1 fills the cell edge to edge.",
  },
  {
    name: "rotation", default: 0, unit: "radians",
    description: "Rotation about the cell center. A polygon's first vertex points right, so 6 sides is flat-top at 0.",
  },
  { name: "sides", default: 6, min: 3, max: 64, unit: "count", description: "Number of polygon sides or star points (rounded). Ignored by the other shapes." },
  {
    name: "aspect", default: 1, min: 0.1, max: 10, unit: "width / height",
    description: "Width divided by height of an oval or rounded rectangle; the longer side always equals `size`. Ignored by the other shapes.",
  },
  {
    name: "innerRatio", default: 0.5, min: 0.05, max: 0.95, unit: "0.05-0.95",
    description: "Inner radius divided by outer radius: the star's inner vertices, or the ring's hole. Ignored by the other shapes.",
  },
  {
    name: "corner", default: 0.25, min: 0, max: 1, unit: "0-1",
    description: "Corner radius of a rounded rectangle as a fraction of its shorter half-side: 0 is square, 1 is a full stadium or circle. Ignored by the other shapes.",
  },
  { name: "visible", default: 1, unit: "shown above 0.5", description: "The layer is drawn in a cell only when this is above 0.5." },
];

export const LAYER_PROPERTIES: readonly Readonly<PropertyDef>[] = Object.freeze(
  DEFS.map((d) => Object.freeze({ ...d }))
);

export function listProperties(): readonly Readonly<PropertyDef>[] {
  return LAYER_PROPERTIES;
}

export function getProperty(name: string): Readonly<PropertyDef> | undefined {
  return LAYER_PROPERTIES.find((p) => p.name === name);
}
