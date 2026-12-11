/**
 * Guide paths: named curves in picture coordinates (0 to 1 across, y down) that cell formulas measure themselves against.
 * `parseGuidePath` flattens SVG path data into line segments (open paths and several sub-paths allowed, no normalising);
 * `computeGuideField` gives every cell its distance to the curve (signed for closed paths), position along it and direction.
 * Pure and deterministic.
 */
import { parsePath, PATH_LIMITS, type PathCommand, type PathResult } from "./path";
import type { Cell, Grid } from "./grid/types";

export const GUIDE_LIMITS = Object.freeze({ count: 8, length: PATH_LIMITS.length, segments: PATH_LIMITS.segments, subpaths: 16, flatSegments: 4096 });

/** One straight piece of a guide, in picture coordinates. */
export interface GuideSegment { x0: number; y0: number; x1: number; y1: number }
/** A run of segments `[start, end)` that is one connected line; `closed` when the path data ended it with Z. */
export interface GuideSubpath { start: number; end: number; closed: boolean }
export interface FlatGuide { segments: GuideSegment[]; subpaths: GuideSubpath[] }

type Pt = [number, number];

/** Flatten commands (curves sampled until the point count fits) into sub-paths of points. Z is a closed flag; the closing segment is added later. */
function flatten(commands: PathCommand[], tol: number): { pts: Pt[]; closed: boolean }[] {
  const out: { pts: Pt[]; closed: boolean }[] = [];
  let cur: Pt = [0, 0];
  let start: Pt = [0, 0];
  let sub: { pts: Pt[]; closed: boolean } | null = null;
  const begin = () => { if (!sub) { sub = { pts: [[cur[0], cur[1]]], closed: false }; out.push(sub); } return sub; };
  const add = (p: Pt) => {
    const s = begin();
    const last = s.pts[s.pts.length - 1];
    if (last[0] !== p[0] || last[1] !== p[1]) s.pts.push(p);
    cur = p;
  };
  const curve = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, depth: number) => {
    const vx = p3[0] - p0[0], vy = p3[1] - p0[1];
    const len = Math.hypot(vx, vy);
    const dist = (p: Pt) => (len === 0 ? Math.hypot(p[0] - p0[0], p[1] - p0[1]) : Math.abs((p[0] - p0[0]) * vy - (p[1] - p0[1]) * vx) / len);
    if (depth >= 12 || (dist(p1) <= tol && dist(p2) <= tol)) { add(p3); return; }
    const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const p01 = mid(p0, p1), p12 = mid(p1, p2), p23 = mid(p2, p3);
    const a = mid(p01, p12), b = mid(p12, p23), m = mid(a, b);
    curve(p0, p01, a, m, depth + 1);
    curve(m, b, p23, p3, depth + 1);
  };
  for (const c of commands) {
    if (c.type === "M") { cur = [c.x, c.y]; start = cur; sub = null; }
    else if (c.type === "L") add([c.x, c.y]);
    else if (c.type === "C") { begin(); curve(cur, [c.x1, c.y1], [c.x2, c.y2], [c.x, c.y], 0); }
    else {
      if (sub) (sub as { closed: boolean }).closed = true;
      cur = start;
      sub = null; // drawing after Z starts a new sub-path at the start point
    }
  }
  return out;
}

function toGuide(runs: { pts: Pt[]; closed: boolean }[]): FlatGuide {
  const segments: GuideSegment[] = [];
  const subpaths: GuideSubpath[] = [];
  for (const run of runs) {
    const start = segments.length;
    const pts = run.pts;
    for (let i = 1; i < pts.length; i++) segments.push({ x0: pts[i - 1][0], y0: pts[i - 1][1], x1: pts[i][0], y1: pts[i][1] });
    const first = pts[0], last = pts[pts.length - 1];
    if (run.closed && pts.length > 1 && (first[0] !== last[0] || first[1] !== last[1])) segments.push({ x0: last[0], y0: last[1], x1: first[0], y1: first[1] });
    if (segments.length > start) subpaths.push({ start, end: segments.length, closed: run.closed });
  }
  return { segments, subpaths };
}

/** Parse and flatten guide path data in picture coordinates. Errors say which character is wrong; `position` is 1-based. */
export function parseGuidePath(d: string): PathResult<{ guide: FlatGuide }> {
  const parsed = parsePath(d);
  if (!parsed.ok) return parsed;
  const commands = parsed.commands;
  if (commands.filter((c) => c.type === "M").length > GUIDE_LIMITS.subpaths) {
    return { ok: false, message: `The path has too many sub-paths (the limit is ${GUIDE_LIMITS.subpaths})` };
  }
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); };
  for (const c of commands) {
    if (c.type === "C") { grow(c.x1, c.y1); grow(c.x2, c.y2); grow(c.x, c.y); } else if (c.type !== "Z") grow(c.x, c.y);
  }
  const size = Math.max(maxX - minX, maxY - minY, 1e-9);
  let tol = Math.min(0.0002, size * 0.0005);
  let guide = toGuide(flatten(commands, tol));
  while (guide.segments.length > GUIDE_LIMITS.flatSegments && tol < size) { tol *= 2; guide = toGuide(flatten(commands, tol)); }
  if (guide.segments.length > GUIDE_LIMITS.flatSegments) return { ok: false, message: "The path is too detailed; simplify it" };
  if (guide.segments.length === 0) return { ok: false, message: "The guide has no length (it needs at least two different points)" };
  if (guide.subpaths.length > GUIDE_LIMITS.subpaths) return { ok: false, message: `The path has too many sub-paths (the limit is ${GUIDE_LIMITS.subpaths})` };
  return { ok: true, guide };
}

/** Per-cell values for a guide, indexed like `cells`. */
export interface GuideField {
  /** Distance to the nearest point of the path in true geometry over min(grid.width, grid.height); negative inside closed sub-paths (even-odd) when the guide has any. */
  d: Float64Array;
  /** Arc-length position of the nearest point, 0 to 1 across the whole guide. */
  t: Float64Array;
  /** Path direction at the nearest point in radians (y down, 0 points right, clockwise on screen). */
  a: Float64Array;
}

export function computeGuideField(guide: FlatGuide, cells: readonly Cell[], grid: Grid): GuideField {
  const n = guide.segments.length;
  const W = grid.width, H = grid.height;
  const scale = Math.min(W, H);
  const x0 = new Float64Array(n), y0 = new Float64Array(n), dx = new Float64Array(n), dy = new Float64Array(n);
  const len = new Float64Array(n), before = new Float64Array(n), inv2 = new Float64Array(n);
  const closedSeg = new Uint8Array(n);
  let total = 0;
  guide.segments.forEach((s, i) => {
    x0[i] = s.x0 * W; y0[i] = s.y0 * H;
    dx[i] = (s.x1 - s.x0) * W; dy[i] = (s.y1 - s.y0) * H;
    len[i] = Math.hypot(dx[i], dy[i]);
    inv2[i] = len[i] > 0 ? 1 / (len[i] * len[i]) : 0;
    before[i] = total;
    total += len[i];
  });
  for (const sp of guide.subpaths) if (sp.closed) closedSeg.fill(1, sp.start, sp.end);
  const anyClosed = guide.subpaths.some((s) => s.closed);

  const d = new Float64Array(cells.length), t = new Float64Array(cells.length), a = new Float64Array(cells.length);
  for (let c = 0; c < cells.length; c++) {
    const px = cells[c].cx, py = cells[c].cy;
    let best = Infinity, bestI = 0, bestK = 0;
    let inside = false;
    for (let i = 0; i < n; i++) {
      const rx = px - x0[i], ry = py - y0[i];
      let k = (rx * dx[i] + ry * dy[i]) * inv2[i];
      k = k < 0 ? 0 : k > 1 ? 1 : k;
      const ex = rx - k * dx[i], ey = ry - k * dy[i];
      const dist2 = ex * ex + ey * ey;
      if (dist2 < best) { best = dist2; bestI = i; bestK = k; }
      if (closedSeg[i] && (y0[i] > py) !== (y0[i] + dy[i] > py) && px < x0[i] + ((py - y0[i]) * dx[i]) / dy[i]) inside = !inside;
    }
    const dist = Math.sqrt(best) / scale;
    d[c] = anyClosed && inside ? -dist : dist;
    t[c] = total > 0 ? (before[bestI] + bestK * len[bestI]) / total : 0;
    a[c] = Math.atan2(dy[bestI], dx[bestI]);
  }
  return { d, t, a };
}
