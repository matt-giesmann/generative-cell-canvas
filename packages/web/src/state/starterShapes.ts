/**
 * Starter shapes for the Custom shapes panel: single closed contours as SVG path data (y down, any scale; the
 * pipeline fits them to the bounding box). Adding one creates an ordinary editable path entry.
 */
export interface StarterShape {
  name: string;
  path: string;
}

export const STARTER_SHAPES: readonly StarterShape[] = [
  { name: "Leaf", path: "M 0 -1 C 0.95 -0.45 0.85 0.55 0 1 C -0.85 0.55 -0.95 -0.45 0 -1 Z" },
  {
    name: "Heart",
    path: "M 0 0.9 C -0.3 0.6 -1 0.15 -1 -0.35 C -1 -0.75 -0.7 -1 -0.4 -1 C -0.2 -1 -0.05 -0.9 0 -0.7 C 0.05 -0.9 0.2 -1 0.4 -1 C 0.7 -1 1 -0.75 1 -0.35 C 1 0.15 0.3 0.6 0 0.9 Z",
  },
  { name: "Cross", path: "M -0.33 -1 H 0.33 V -0.33 H 1 V 0.33 H 0.33 V 1 H -0.33 V 0.33 H -1 V -0.33 H -0.33 Z" },
  { name: "Drop", path: "M 0 -1 C 0.25 -0.6 0.8 -0.1 0.8 0.35 C 0.8 0.75 0.45 1 0 1 C -0.45 1 -0.8 0.75 -0.8 0.35 C -0.8 -0.1 -0.25 -0.6 0 -1 Z" },
];

/** `base`, or `base 2`, `base 3`... the first name not in `taken`. */
export function uniqueName(base: string, taken: ReadonlySet<string>): string {
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base} ${n}`)) n++;
  return `${base} ${n}`;
}

/** Path data that draws exactly the polygon `points` (lines only, closed). */
export function pointsToPath(points: readonly (readonly [number, number])[]): string {
  return points.map(([x, y], i) => `${i === 0 ? "M" : "L"} ${x} ${y}`).join(" ") + " Z";
}
