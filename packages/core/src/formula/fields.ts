import { hash } from "./noise";

/**
 * Seeded random field primitives. All return 0..1 and use integer hashing only
 * (no trig), so browser, CLI and SVG export agree exactly. Non-finite inputs
 * return NaN, like `noise`. The optional last argument is a per-call seed
 * (fractional part dropped, NaN is 0) mixed into the preset seed.
 */

function mixSeed(seed: number, callSeed: number | undefined): number {
  const c = callSeed === undefined ? 0 : callSeed | 0;
  return ((seed | 0) + Math.imul(c, 1013904223)) | 0;
}

const finite2 = (a: number, b: number) => Number.isFinite(a) && Number.isFinite(b);
const octaveCount = (n: number) => Math.min(8, Math.max(1, Math.round(n)));

export function createRand(seed: number): (a: number, b: number, callSeed?: number) => number {
  return (a, b, callSeed) => {
    if (!finite2(a, b)) return NaN;
    return hash(Math.floor(a), Math.floor(b), mixSeed(seed, callSeed));
  };
}

export function createGauss(seed: number): (a: number, b: number, callSeed?: number) => number {
  const N = 6;
  return (a, b, callSeed) => {
    if (!finite2(a, b)) return NaN;
    const ix = Math.floor(a), iy = Math.floor(b), s = mixSeed(seed, callSeed);
    let sum = 0;
    for (let k = 0; k < N; k++) sum += hash(ix, iy, (s + Math.imul(k + 1, 2654435761)) | 0);
    // mean of N uniforms has sd ~0.118; doubling the spread gives ~0.236, then clamp
    return Math.min(1, Math.max(0, 0.5 + (sum / N - 0.5) * 2));
  };
}

const R = Math.SQRT1_2;
const GRADS: readonly (readonly [number, number])[] = [
  [1, 0], [-1, 0], [0, 1], [0, -1], [R, R], [-R, R], [R, -R], [-R, -R],
];

// Fixed non-integer shift: gradient noise is 0 on whole numbers, so whole-number inputs (x*4, y*4) would otherwise be flat.
const OFF_X = 0.37, OFF_Y = 0.71;

function perlinAt(px: number, py: number, s: number): number {
  const x = px + OFF_X, y = py + OFF_Y;
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const fx = x - x0, fy = y - y0;
  const corner = (ix: number, iy: number, dx: number, dy: number) => {
    const g = GRADS[Math.min(7, Math.floor(hash(ix, iy, s) * 8))];
    return g[0] * dx + g[1] * dy;
  };
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  const u = fade(fx), v = fade(fy);
  const top = corner(x0, y0, fx, fy) + (corner(x0 + 1, y0, fx - 1, fy) - corner(x0, y0, fx, fy)) * u;
  const bot = corner(x0, y0 + 1, fx, fy - 1) + (corner(x0 + 1, y0 + 1, fx - 1, fy - 1) - corner(x0, y0 + 1, fx, fy - 1)) * u;
  const n = top + (bot - top) * v; // within about -0.71..0.71
  return Math.min(1, Math.max(0, 0.5 + n * R));
}

export function createPerlin(seed: number): (a: number, b: number, callSeed?: number) => number {
  return (a, b, callSeed) => (finite2(a, b) ? perlinAt(a, b, mixSeed(seed, callSeed)) : NaN);
}

function fractal(seed: number, ridge: boolean): (a: number, b: number, octaves: number, callSeed?: number) => number {
  return (a, b, octaves, callSeed) => {
    if (!finite2(a, b) || !Number.isFinite(octaves)) return NaN;
    const n = octaveCount(octaves);
    const s = mixSeed(seed, callSeed);
    let sum = 0, total = 0, amp = 1, freq = 1;
    for (let i = 0; i < n; i++) {
      // non-integer offsets keep octaves from lining up on shared lattice points
      let p = perlinAt(a * freq + i * 17.31, b * freq + i * 9.17, (s + Math.imul(i, 40503)) | 0);
      if (ridge) p = 1 - Math.abs(2 * p - 1);
      sum += p * amp;
      total += amp;
      amp *= 0.5;
      freq *= 2;
    }
    return Math.min(1, Math.max(0, sum / total));
  };
}

export const createFbm = (seed: number) => fractal(seed, false);
export const createRidged = (seed: number) => fractal(seed, true);

export function createWorley(seed: number): (a: number, b: number, callSeed?: number) => number {
  return (a, b, callSeed) => {
    if (!finite2(a, b)) return NaN;
    const s = mixSeed(seed, callSeed);
    const cx = Math.floor(a), cy = Math.floor(b);
    let best = Infinity;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const ix = cx + i, iy = cy + j;
        const fx = ix + hash(ix, iy, s), fy = iy + hash(ix, iy, (s + 1) | 0);
        const d = (fx - a) * (fx - a) + (fy - b) * (fy - b);
        if (d < best) best = d;
      }
    }
    return Math.min(1, Math.sqrt(best));
  };
}
