# Random fields: design

Goal: make different random distributions easy to get in formulas, without a new preset concept.

## Decisions (approved)

- A built-in function family next to `noise`, all returning 0..1. No preset format change.
- `noise(a, b)` is unchanged, so shipped presets and fingerprint tests do not move.
- Swapping a distribution is a one-line change in a reference equation, e.g. `field = fbm(x*4, y*4, 4)`.

## Functions

| Function | Meaning |
|---|---|
| `rand(a, b [, seed])` | Uniform white noise hashed at the integer lattice point (floor(a), floor(b)). |
| `gauss(a, b [, seed])` | Bell-curve random from the same hash (sum of several hashes, rescaled, clamped to 0..1). |
| `perlin(a, b [, seed])` | Gradient noise. |
| `fbm(a, b, octaves [, seed])` | Fractal sum of perlin octaves, normalised to 0..1. |
| `ridged(a, b, octaves [, seed])` | Ridged fractal (sharp crests), 0..1. |
| `worley(a, b [, seed])` | Cellular noise: distance to the nearest jittered feature point, scaled to 0..1. |

## Rules

- Optional last argument is a per-call seed (integer, fractional part dropped, NaN is 0), mixed with the preset seed. Integer hashing only, so browser, CLI and SVG export agree exactly.
- Octaves are rounded and clamped to 1..8 (bounds cost on large grids).
- Non-finite inputs return NaN (same as `noise`), so existing formula-error handling applies.
- Arity: `FUNCTION_ARITY` is exact today. It becomes `number | [min, max]`; the compiler error says e.g. "'rand' takes 2 to 3 arguments, got 1".

## Surfaces

`FUNCTION_DOCS` (editor help/autocomplete), pipeline name whitelist, node/cli/mcp reference output, README formula reference. The MCP tools/list has ~199 bytes of headroom, so nothing is added to tool descriptions; the agent learns the functions from the reference tool.

## Testing

Determinism, range 0..1, seed independence, per-call seed, octave clamping, NaN handling for each; uniformity check for rand; mean/spread for gauss; worley nearest-point check; arity range errors; shipped fingerprints unchanged.

## Out of scope

Blue-noise spacing, a preset-level field dropdown, GLSL ports (still required later by the registry rule).

## As built

- `packages/core/src/formula/fields.ts` holds `rand`, `gauss`, `perlin`, `fbm`, `ridged`, `worley` as written above; the
  compiler takes a `[min, max]` arity range, and `FUNCTION_DOCS` lists all six with signatures. `noise` and the shipped
  fingerprints did not change.
- Sampling note (fixed after the first browser check): gradient noise is flat at integer lattice points, so `fbm(x*4, y*4, 4)`
  was almost constant (spread about 0.05). `perlin` now shifts its input by a fixed non-integer offset (+0.37, +0.71; fbm and
  ridged keep their per-octave non-integer offsets), so whole-number inputs vary (spread over a 20 x 20 grid is above 0.3,
  tested). `noise`, `rand`, `gauss`, `worley` and the shipped fingerprints are unchanged.

Real-browser check (Chromium via Playwright, own dev server on port 5199):

- Equation `eq1` used in `size` (layer spotlighted): `fbm(x*4, y*4, 4)` gave a nearly flat field before the offset fix (not re-checked in the browser after it; unit-tested);
  `fbm(x*0.3, y*0.3, 4)` gives clearly varying sizes. Swapped to `perlin`, `worley`, `rand(x, y)`, `ridged`, `gauss(x, y)`:
  each gave a different canvas (distinct pixel hashes), `gauss(x, y, 7)` differed from `gauss(x, y)` (the seed argument works).
- Wrong arity shows a clear message on the equation and in the status bar: `'rand' takes 2 to 3 arguments, got 1`,
  `'fbm' takes 3 to 4 arguments, got 2`.
- Autocomplete after typing `r` lists `rand(a, b, seed?)` and `ridged(a, b, octaves, seed?)` with signatures.
- Timing, 100 x 100 hex grid, one equation used in `size` (redraw after changing the column count, includes drawing, rough):
  `noise` about 730-805 ms, `fbm(..., 8)` about 840-1120 ms (median about 900): roughly 100 ms more per 10,000 cells
  at the maximum of 8 octaves.
- No bug found in the fields; one thing noticed while testing: an edit made to a hidden layer shows nothing until the layer is shown.
