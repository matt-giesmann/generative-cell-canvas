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
