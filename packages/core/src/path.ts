/**
 * SVG path data for custom shapes: a parser for `M L H V C S Q T A Z` (absolute and relative) that yields absolute
 * `M L C Z` commands, and a flattener that turns ONE closed outline into the point list the polygon pipeline draws.
 * Only path data (the `d` attribute) is accepted, never a whole SVG file. Pure and deterministic.
 */

export const PATH_LIMITS = Object.freeze({ length: 4000, segments: 512, coordinate: 1_000_000 });

/** A path command in absolute coordinates. Q, T, S, H, V and A are converted to these four. */
export type PathCommand =
  | { type: "M"; x: number; y: number }
  | { type: "L"; x: number; y: number }
  | { type: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: "Z" };

/** `position` is the 1-based character the problem is at; `message` already says so. */
export type PathResult<T> = ({ ok: true } & T) | { ok: false; message: string; position?: number };

const ARGS: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
const NUMBER = /[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/y;

class PathError extends Error {
  constructor(message: string, readonly position: number) {
    super(`${message} at character ${position + 1}`);
  }
}

/** Parse path data into absolute M, L, C and Z commands. Errors say which character is wrong. */
export function parsePath(d: string): PathResult<{ commands: PathCommand[] }> {
  try {
    return { ok: true, commands: parse(d) };
  } catch (e) {
    if (e instanceof PathError) return { ok: false, message: e.message, position: e.position + 1 };
    throw e;
  }
}

function parse(d: string): PathCommand[] {
  if (typeof d !== "string") throw new PathError("Path data must be text", 0);
  if (d.length > PATH_LIMITS.length) throw new PathError(`Path data is too long (the limit is ${PATH_LIMITS.length} characters)`, PATH_LIMITS.length);
  const out: PathCommand[] = [];
  let i = 0;
  let cx = 0, cy = 0; // current point
  let sx = 0, sy = 0; // start of the sub-path
  let prev = ""; // previous command letter (lowercase), for S and T reflection
  let lastC: [number, number] | null = null; // second control point of the previous C or S
  let lastQ: [number, number] | null = null; // control point of the previous Q or T

  const skipWs = () => { while (i < d.length && /[\s]/.test(d[i])) i++; };
  const skipSep = () => { skipWs(); if (d[i] === ",") { i++; skipWs(); } };
  const push = (c: PathCommand) => {
    if (out.length >= PATH_LIMITS.segments) throw new PathError(`Path has too many segments (the limit is ${PATH_LIMITS.segments})`, i);
    out.push(c);
  };
  const checked = (v: number, at: number) => {
    if (!Number.isFinite(v) || Math.abs(v) > PATH_LIMITS.coordinate) throw new PathError(`Number is out of range (within +-${PATH_LIMITS.coordinate})`, at);
    return v;
  };
  const readNumber = (): number => {
    NUMBER.lastIndex = i;
    const m = NUMBER.exec(d);
    if (!m) throw new PathError(i < d.length ? `Expected a number, found '${d[i]}'` : "Expected a number, found the end of the path", i);
    const at = i;
    i += m[0].length;
    return checked(Number(m[0]), at);
  };
  const readFlag = (): number => {
    if (d[i] !== "0" && d[i] !== "1") throw new PathError(i < d.length ? `Expected an arc flag 0 or 1, found '${d[i]}'` : "Expected an arc flag 0 or 1, found the end of the path", i);
    return Number(d[i++]);
  };

  skipWs();
  if (i >= d.length) throw new PathError("Path data is empty", 0);
  if (d[i] !== "M" && d[i] !== "m") throw new PathError("Path must start with M", i);

  let cmd = "";
  while (true) {
    skipWs();
    if (i >= d.length) break;
    const ch = d[i];
    const lower = ch.toLowerCase();
    if (/[a-zA-Z]/.test(ch)) {
      if (!(lower in ARGS)) throw new PathError(`Unknown command '${ch}'`, i);
      cmd = ch;
      i++;
      if (lower === "z") {
        push({ type: "Z" });
        cx = sx; cy = sy; prev = "z"; lastC = null; lastQ = null;
        continue;
      }
    } else if (cmd === "" || cmd.toLowerCase() === "z") {
      throw new PathError(cmd === "" ? "Expected a command" : "Expected a command after Z", i);
    }
    const rel = cmd === cmd.toLowerCase();
    const c = cmd.toLowerCase();
    const ox = rel ? cx : 0;
    const oy = rel ? cy : 0;
    skipWs();
    const a: number[] = [];
    if (c === "a") {
      for (let k = 0; k < 7; k++) {
        if (k > 0) skipSep();
        a.push(k === 3 || k === 4 ? readFlag() : readNumber());
      }
    } else {
      for (let k = 0; k < ARGS[c]; k++) {
        if (k > 0) skipSep();
        a.push(readNumber());
      }
    }
    let nextC: [number, number] | null = null;
    let nextQ: [number, number] | null = null;
    const here = i;
    const endpoint = (x: number, y: number) => { checked(x, here); checked(y, here); cx = x; cy = y; };
    switch (c) {
      case "m": {
        const x = ox + a[0], y = oy + a[1];
        endpoint(x, y);
        push({ type: "M", x, y });
        sx = x; sy = y;
        cmd = rel ? "l" : "L"; // further pairs are lineto
        break;
      }
      case "l": { const x = ox + a[0], y = oy + a[1]; endpoint(x, y); push({ type: "L", x, y }); break; }
      case "h": { const x = ox + a[0]; endpoint(x, cy); push({ type: "L", x, y: cy }); break; }
      case "v": { const y = oy + a[0]; endpoint(cx, y); push({ type: "L", x: cx, y }); break; }
      case "c": {
        const [x1, y1, x2, y2, x, y] = [ox + a[0], oy + a[1], ox + a[2], oy + a[3], ox + a[4], oy + a[5]];
        push({ type: "C", x1, y1, x2, y2, x, y }); endpoint(x, y); nextC = [x2, y2];
        break;
      }
      case "s": {
        const [x1, y1] = prev === "c" || prev === "s" ? [2 * cx - lastC![0], 2 * cy - lastC![1]] : [cx, cy];
        const [x2, y2, x, y] = [ox + a[0], oy + a[1], ox + a[2], oy + a[3]];
        push({ type: "C", x1, y1, x2, y2, x, y }); endpoint(x, y); nextC = [x2, y2];
        break;
      }
      case "q":
      case "t": {
        let qx: number, qy: number, x: number, y: number;
        if (c === "q") { qx = ox + a[0]; qy = oy + a[1]; x = ox + a[2]; y = oy + a[3]; }
        else { [qx, qy] = prev === "q" || prev === "t" ? [2 * cx - lastQ![0], 2 * cy - lastQ![1]] : [cx, cy]; x = ox + a[0]; y = oy + a[1]; }
        push({ type: "C", x1: cx + (2 / 3) * (qx - cx), y1: cy + (2 / 3) * (qy - cy), x2: x + (2 / 3) * (qx - x), y2: y + (2 / 3) * (qy - y), x, y });
        endpoint(x, y); nextQ = [qx, qy];
        break;
      }
      case "a": {
        const x = ox + a[5], y = oy + a[6];
        for (const seg of arcToCurves(cx, cy, a[0], a[1], a[2], a[3] === 1, a[4] === 1, x, y)) push(seg);
        endpoint(x, y);
        break;
      }
    }
    prev = c; lastC = nextC; lastQ = nextQ;
  }
  return out;
}

/** An SVG elliptical arc as cubic curves (at most a quarter turn each); a zero radius is a straight line, the same endpoints draw nothing. */
function arcToCurves(x0: number, y0: number, rxIn: number, ryIn: number, rotDeg: number, large: boolean, sweep: boolean, x: number, y: number): PathCommand[] {
  if (x0 === x && y0 === y) return [];
  let rx = Math.abs(rxIn), ry = Math.abs(ryIn);
  if (rx === 0 || ry === 0) return [{ type: "L", x, y }];
  const phi = (rotDeg * Math.PI) / 180;
  const cosP = Math.cos(phi), sinP = Math.sin(phi);
  const dx = (x0 - x) / 2, dy = (y0 - y) / 2;
  const x1p = cosP * dx + sinP * dy;
  const y1p = -sinP * dx + cosP * dy;
  const lambda = (x1p * x1p) / (rx * rx) + (y1p * y1p) / (ry * ry);
  if (lambda > 1) { const s = Math.sqrt(lambda); rx *= s; ry *= s; }
  const num = rx * rx * ry * ry - rx * rx * y1p * y1p - ry * ry * x1p * x1p;
  const den = rx * rx * y1p * y1p + ry * ry * x1p * x1p;
  const coef = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, num / den));
  const cxp = (coef * rx * y1p) / ry;
  const cyp = (-coef * ry * x1p) / rx;
  const cx = cosP * cxp - sinP * cyp + (x0 + x) / 2;
  const cy = sinP * cxp + cosP * cyp + (y0 + y) / 2;
  const angle = (ux: number, uy: number, vx: number, vy: number) => Math.atan2(ux * vy - uy * vx, ux * vx + uy * vy);
  const t1 = angle(1, 0, (x1p - cxp) / rx, (y1p - cyp) / ry);
  let dt = angle((x1p - cxp) / rx, (y1p - cyp) / ry, (-x1p - cxp) / rx, (-y1p - cyp) / ry);
  if (!sweep && dt > 0) dt -= 2 * Math.PI;
  else if (sweep && dt < 0) dt += 2 * Math.PI;
  const n = Math.max(1, Math.ceil(Math.abs(dt) / (Math.PI / 2) - 1e-9));
  const step = dt / n;
  const k = (4 / 3) * Math.tan(step / 4);
  const point = (t: number): [number, number] => [cx + rx * Math.cos(t) * cosP - ry * Math.sin(t) * sinP, cy + rx * Math.cos(t) * sinP + ry * Math.sin(t) * cosP];
  const deriv = (t: number): [number, number] => [-rx * Math.sin(t) * cosP - ry * Math.cos(t) * sinP, -rx * Math.sin(t) * sinP + ry * Math.cos(t) * cosP];
  const out: PathCommand[] = [];
  for (let s = 0; s < n; s++) {
    const ta = t1 + s * step, tb = ta + step;
    const [ax, ay] = point(ta), [bx, by] = s === n - 1 ? [x, y] : point(tb);
    const [dax, day] = deriv(ta), [dbx, dby] = deriv(tb);
    out.push({ type: "C", x1: ax + k * dax, y1: ay + k * day, x2: bx - k * dbx, y2: by - k * dby, x: bx, y: by });
  }
  return out;
}

type Pt = [number, number];

/**
 * Flatten commands into ONE outline: curves are sampled adaptively (the tolerance grows until the outline has at most
 * `maxPoints` points), the result is centred on its bounding box and scaled so the longer side spans -1 to 1 (aspect kept, y down).
 * Several sub-paths are refused.
 */
export function flattenPath(commands: PathCommand[], maxPoints = 256): PathResult<{ points: [number, number][] }> {
  const starts = commands.filter((c) => c.type === "M").length;
  const afterZ = commands.findIndex((c, i) => i > 0 && commands[i - 1].type === "Z");
  if (starts > 1 || afterZ >= 0) return { ok: false, message: "Only one outline is supported (a path with several sub-paths or holes is not)" };
  if (commands.length === 0 || commands[0].type !== "M") return { ok: false, message: "Path must start with M" };

  // Bounding box of all control points: sets the scale of the flatness tolerance.
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  const grow = (x: number, y: number) => { minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y); };
  for (const c of commands) {
    if (c.type === "C") { grow(c.x1, c.y1); grow(c.x2, c.y2); grow(c.x, c.y); } else if (c.type !== "Z") grow(c.x, c.y);
  }
  const size = Math.max(maxX - minX, maxY - minY);
  if (!(size > 0)) return { ok: false, message: "The shape has no size" };

  const build = (tol: number): Pt[] => {
    const pts: Pt[] = [];
    let cur: Pt = [0, 0];
    const add = (p: Pt) => {
      const last = pts[pts.length - 1];
      if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
    };
    const curve = (p0: Pt, p1: Pt, p2: Pt, p3: Pt, depth: number) => {
      const dist = (p: Pt) => {
        const vx = p3[0] - p0[0], vy = p3[1] - p0[1];
        const len2 = vx * vx + vy * vy;
        if (len2 === 0) return Math.hypot(p[0] - p0[0], p[1] - p0[1]);
        return Math.abs((p[0] - p0[0]) * vy - (p[1] - p0[1]) * vx) / Math.sqrt(len2);
      };
      if (depth >= 12 || (dist(p1) <= tol && dist(p2) <= tol)) { add(p3); return; }
      const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const p01 = mid(p0, p1), p12 = mid(p1, p2), p23 = mid(p2, p3);
      const a = mid(p01, p12), b = mid(p12, p23), m = mid(a, b);
      curve(p0, p01, a, m, depth + 1);
      curve(m, b, p23, p3, depth + 1);
    };
    for (const c of commands) {
      if (c.type === "M" || c.type === "L") { cur = [c.x, c.y]; add(cur); }
      else if (c.type === "C") { const end: Pt = [c.x, c.y]; curve(cur, [c.x1, c.y1], [c.x2, c.y2], end, 0); cur = end; }
    }
    while (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
    return pts;
  };

  let tol = size * 0.0005;
  let pts = build(tol);
  while (pts.length > maxPoints && tol < size) { tol *= 2; pts = build(tol); }
  if (pts.length > maxPoints) return { ok: false, message: `The outline needs more than ${maxPoints} points; simplify the path` };
  if (pts.length < 3) return { ok: false, message: "The outline needs at least 3 distinct points" };

  const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, k = 2 / size;
  const round = (v: number) => Math.round(v * 1e6) / 1e6 + 0; // + 0 turns -0 into 0
  return { ok: true, points: pts.map(([x, y]) => [round((x - cx) * k), round((y - cy) * k)]) };
}

/** Parse then flatten: path data to the polygon points, or the first problem. */
export function pathToPoints(d: string, maxPoints = 256): PathResult<{ points: [number, number][] }> {
  const parsed = parsePath(d);
  if (!parsed.ok) return parsed;
  return flattenPath(parsed.commands, maxPoints);
}
