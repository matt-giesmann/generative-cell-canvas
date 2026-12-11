/** Variables every grid provides to formulas. */
export const BUILTIN_VARIABLES: readonly string[] = ["x", "y", "u", "v", "r", "theta", "t"];
/** Cube coordinates: offered to formulas on hex grids only, but reserved as slider names on every grid. */
export const HEX_VARIABLES: readonly string[] = ["q", "s"];

/** Named constants and their values. */
export const CONSTANT_VALUES: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E };

/** One-line help for every variable (keys are BUILTIN_VARIABLES plus HEX_VARIABLES). */
export const VARIABLE_DOCS: Readonly<Record<string, string>> = {
  x: "column index, 0 at the left",
  y: "row index, 0 at the top",
  u: "cell center across the grid, 0 at the left to 1 at the right",
  v: "cell center down the grid, 0 at the top to 1 at the bottom",
  r: "distance from the grid center, 1 at the edge of the largest inscribed circle",
  theta: "angle from the center in radians, -pi to pi; 0 points right and it grows clockwise on screen",
  t: "time; always 0 until animation exists",
  q: "hex cube coordinate q (hex grids only)",
  s: "hex cube coordinate s, equal to -q - r (hex grids only)",
};

/** One-line help for every constant. */
export const CONSTANT_DOCS: Readonly<Record<string, string>> = {
  pi: "the circle constant, half a turn in radians",
  e: "Euler's number",
};

/** Signature and one-line help for every whitelisted function (keys match FUNCTION_ARITY). */
export const FUNCTION_DOCS: Readonly<Record<string, { signature: string; description: string }>> = {
  sin: { signature: "sin(a)", description: "sine of a, in radians" },
  cos: { signature: "cos(a)", description: "cosine of a, in radians" },
  tan: { signature: "tan(a)", description: "tangent of a, in radians" },
  abs: { signature: "abs(a)", description: "absolute value of a" },
  floor: { signature: "floor(a)", description: "a rounded down to a whole number" },
  ceil: { signature: "ceil(a)", description: "a rounded up to a whole number" },
  sqrt: { signature: "sqrt(a)", description: "square root of a" },
  pow: { signature: "pow(a, b)", description: "a raised to the power b" },
  min: { signature: "min(a, b)", description: "the smaller of a and b" },
  max: { signature: "max(a, b)", description: "the larger of a and b" },
  mod: { signature: "mod(a, b)", description: "a modulo b; for positive b the result is never negative" },
  noise: { signature: "noise(a, b)", description: "smooth seeded 2D noise at (a, b), from 0 to 1" },
  rand: { signature: "rand(a, b, seed?)", description: "uniform random 0 to 1, constant within each whole-number cell of (a, b); seed is optional" },
  gauss: { signature: "gauss(a, b, seed?)", description: "bell-curve random 0 to 1 centered on 0.5, constant within each whole-number cell; seed is optional" },
  perlin: { signature: "perlin(a, b, seed?)", description: "smooth gradient noise at (a, b), 0 to 1; seed is optional" },
  fbm: { signature: "fbm(a, b, octaves, seed?)", description: "fractal sum of perlin noise, 0 to 1; octaves 1 to 8 add finer detail; seed is optional" },
  ridged: { signature: "ridged(a, b, octaves, seed?)", description: "ridged fractal noise with sharp crests, 0 to 1; octaves 1 to 8; seed is optional" },
  worley: { signature: "worley(a, b, seed?)", description: "cellular noise: distance to the nearest random point, 0 to 1; seed is optional" },
  mix: { signature: "mix(a, b, k)", description: "a + (b - a) * k: blend from a to b as k goes 0 to 1" },
  clamp: { signature: "clamp(x, lo, hi)", description: "x limited to the range lo to hi" },
  smoothstep: {
    signature: "smoothstep(e0, e1, x)",
    description: "0 below e0, 1 above e1, smooth in between (swap e0 and e1 for a falling edge)",
  },
};

/** The three variables a guide path named `name` gives every formula, in order: distance, position along, direction. */
export function guideVariableNames(name: string): [string, string, string] {
  return [`${name}_d`, `${name}_t`, `${name}_a`];
}

/** One-line help for each variable of the guide `name` (same order as `guideVariableNames`). */
export function guideVariableDocs(name: string): [string, string, string] {
  return [
    `distance to guide ${name}, as a fraction of the picture's smaller side; signed for closed paths; use abs(${name}_d) for an unsigned distance (negative inside a closed path)`,
    `position along guide ${name} at the nearest point, 0 at the start to 1 at the end (by length)`,
    `direction of guide ${name} at the nearest point in radians; 0 points right and it grows clockwise on screen, like theta`,
  ];
}
