import { createFbm, createGauss, createPerlin, createRand, createRidged, createWorley } from "./fields";
import { createNoise } from "./noise";

export type FormulaFunctions = Record<string, (...args: number[]) => number>;

/**
 * The whitelist of functions formulas may call.
 * Every entry must later get a GLSL equivalent (WebGL phase).
 * Arity is not checked here; the compiler enforces it. At runtime a missing
 * argument usually yields NaN and extra arguments are ignored.
 * smoothstep with e0 == e1 is deliberately left as NaN at x == e0 (the
 * pipeline falls back to the default).
 */
export function createFunctions(seed: number): FormulaFunctions {
  return {
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    abs: Math.abs,
    floor: Math.floor,
    ceil: Math.ceil,
    sqrt: Math.sqrt,
    pow: Math.pow,
    min: Math.min,
    max: Math.max,
    mod: (a, b) => ((a % b) + b) % b,
    mix: (a, b, k) => a + (b - a) * k,
    clamp: (x, lo, hi) => Math.min(Math.max(x, lo), hi),
    smoothstep: (e0, e1, x) => {
      const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
      return t * t * (3 - 2 * t);
    },
    noise: createNoise(seed),
    rand: createRand(seed),
    gauss: createGauss(seed),
    perlin: createPerlin(seed),
    fbm: createFbm(seed),
    ridged: createRidged(seed),
    worley: createWorley(seed),
  };
}

/**
 * Argument count of every whitelisted function (matches GLSL): a number for an exact
 * count, or [min, max] when trailing arguments are optional. The compiler enforces it.
 */
export type Arity = number | readonly [number, number];

export const FUNCTION_ARITY: Record<string, Arity> = {
  sin: 1, cos: 1, tan: 1, abs: 1, floor: 1, ceil: 1, sqrt: 1,
  pow: 2, min: 2, max: 2, mod: 2, noise: 2,
  mix: 3, clamp: 3, smoothstep: 3,
  rand: [2, 3], gauss: [2, 3], perlin: [2, 3], worley: [2, 3], fbm: [3, 4], ridged: [3, 4],
};
