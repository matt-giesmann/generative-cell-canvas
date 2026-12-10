import { PRESET_LIMITS } from "@gcc/core";

export type Pt = [number, number];

/** The editor shows -1.25..1.25 on both axes (x right, y down), so the unit square has a margin. */
export const VIEW_EXTENT = 1.25;

export interface BoxRect { left: number; top: number; width: number; height: number }

const round = (v: number) => {
  const r = Math.round(v * 1e6) / 1e6;
  return r === 0 ? 0 : r;
};

/** Editor pixels (client coordinates) to polygon coordinates. */
export function clientToPoint(clientX: number, clientY: number, rect: BoxRect): Pt {
  if (rect.width <= 0 || rect.height <= 0) return [0, 0];
  return [((clientX - rect.left) / rect.width * 2 - 1) * VIEW_EXTENT, ((clientY - rect.top) / rect.height * 2 - 1) * VIEW_EXTENT];
}

/** Polygon coordinates to editor pixels (client coordinates). */
export function pointToClient(p: Pt, rect: BoxRect): Pt {
  return [rect.left + (p[0] / VIEW_EXTENT + 1) / 2 * rect.width, rect.top + (p[1] / VIEW_EXTENT + 1) / 2 * rect.height];
}

/** Round to the nearest multiple of `step` (no float noise, never -0). */
export function snap(v: number, step = 0.1): number {
  const r = Number((Math.round(v / step) * step).toFixed(10));
  return r === 0 ? 0 : r;
}

const bounds = (pts: readonly Pt[]) => {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
};

/** Move the bounding-box centre to the origin. */
export function centerPoints(pts: readonly Pt[]): Pt[] {
  const b = bounds(pts);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  return pts.map(([x, y]) => [round(x - cx), round(y - cy)]);
}

/** Scale uniformly about the origin so the farthest point is at distance 1. All points at the origin stay. */
export function normalizePoints(pts: readonly Pt[]): Pt[] {
  const far = Math.max(...pts.map(([x, y]) => Math.hypot(x, y)));
  if (far === 0) return pts.map(([x, y]) => [x, y]);
  return pts.map(([x, y]) => [round(x / far), round(y / far)]);
}

/** Keep points inside the -1..1 square as they are; otherwise centre them and, if still too big, scale uniformly to fit. */
export function fitPoints(pts: readonly Pt[]): Pt[] {
  if (pts.every(([x, y]) => Math.abs(x) <= 1 && Math.abs(y) <= 1)) return pts.map(([x, y]) => [x, y]);
  const b = bounds(pts);
  const cx = (b.minX + b.maxX) / 2;
  const cy = (b.minY + b.maxY) / 2;
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const k = size > 2 ? 2 / size : 1;
  return pts.map(([x, y]) => [round((x - cx) * k), round((y - cy) * k)]);
}

export type ParseResult = { ok: true; points: Pt[] } | { ok: false; error: string };

/** Parse an SVG `points` attribute ("x,y x,y" or "x y x y", any mix of whitespace and commas), fitted to the editor square. */
export function parseSvgPoints(text: string): ParseResult {
  const tokens = text.split(/[\s,]+/).filter((t) => t !== "");
  if (tokens.length === 0) return { ok: false, error: "Enter at least 3 points, for example 0,-1 0.87,0.5 -0.87,0.5" };
  const nums: number[] = [];
  for (const t of tokens) {
    const n = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(t) ? Number(t) : NaN;
    if (!Number.isFinite(n)) return { ok: false, error: `'${t}' is not a number` };
    nums.push(n);
  }
  if (nums.length % 2 !== 0) return { ok: false, error: "There is an odd number of values; every point needs an x and a y (pairs)" };
  const count = nums.length / 2;
  if (count < 3) return { ok: false, error: `A polygon needs at least 3 points (found ${count})` };
  if (count > PRESET_LIMITS.polygonPoints) return { ok: false, error: `A polygon can have at most ${PRESET_LIMITS.polygonPoints} points (found ${count})` };
  const pts: Pt[] = [];
  for (let i = 0; i < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
  return { ok: true, points: fitPoints(pts) };
}

const ngon = (n: number, phase = -Math.PI / 2): Pt[] =>
  Array.from({ length: n }, (_, i) => [round(Math.cos(phase + (i * 2 * Math.PI) / n)), round(Math.sin(phase + (i * 2 * Math.PI) / n))] as Pt);

const star = (): Pt[] =>
  Array.from({ length: 10 }, (_, i) => {
    const r = i % 2 === 0 ? 1 : 0.4;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    return [round(r * Math.cos(a)), round(r * Math.sin(a))] as Pt;
  });

/** Starting shapes; every farthest point is at distance 1. */
export const TEMPLATES: Record<"Triangle" | "Square" | "Star" | "Hexagon", Pt[]> = {
  Triangle: ngon(3),
  Square: ngon(4, -Math.PI / 4),
  Star: star(),
  Hexagon: ngon(6),
};

/** The index after which a new point at `p` goes: the start of the polygon edge (including the closing edge) nearest to `p`. */
export function nearestEdgeInsert(pts: readonly Pt[], p: Pt): number {
  let best = 0;
  let bestD = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [ax, ay] = pts[i];
    const [bx, by] = pts[(i + 1) % pts.length];
    const dx = bx - ax;
    const dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - ax) * dx + (p[1] - ay) * dy) / len2));
    const d = Math.hypot(p[0] - (ax + t * dx), p[1] - (ay + t * dy));
    if (d < bestD) { bestD = d; best = i; }
  }
  return best;
}
