/**
 * Hash an integer lattice point to a number in 0..1.
 * The constants are arbitrary large odd constants from the xxHash/PCG family.
 * Coordinates are expected to stay well below 2^31 in magnitude.
 */
export function hash(ix: number, iy: number, seed: number): number {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = h ^ (h >>> 16);
  return (h >>> 0) / 4294967295;
}

/**
 * Seeded 2D value noise, smoothly interpolated, output range 0..1.
 * The seed is treated as a 32-bit integer (fractional parts are dropped, NaN becomes 0).
 * Non-finite inputs (NaN, Infinity) return NaN; the caller decides how to handle that.
 */
export function createNoise(seed: number): (x: number, y: number) => number {
  const s = seed | 0;
  return (x, y) => {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = x - x0;
    const fy = y - y0;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = hash(x0, y0, s);
    const b = hash(x0 + 1, y0, s);
    const c = hash(x0, y0 + 1, s);
    const d = hash(x0 + 1, y0 + 1, s);
    const top = a + (b - a) * sx;
    const bottom = c + (d - c) * sx;
    return top + (bottom - top) * sy;
  };
}
