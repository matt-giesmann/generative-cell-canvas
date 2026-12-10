# Random fields Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Add rand, gauss, perlin, fbm, ridged, worley formula functions with optional per-call seed.
**Architecture:** Pure integer-hash field primitives in core `formula/fields.ts`, registered in `createFunctions`; arity table gains ranges. See `2026-12-09-random-fields-design.md`.
**Tech Stack:** TypeScript, Vitest. Run tests per file: `pnpm exec vitest run <files> < /dev/null`, check exit status directly.

---

### Task 1: Field primitives (core)
Files: create `packages/core/src/formula/fields.ts`, `fields.test.ts`. Reuse/export the `hash` from `noise.ts` (do not change `createNoise` output).
- TDD each: rand, gauss, perlin, fbm, ridged, worley as `createX(seed) => (a, b, [octaves], [callSeed]) => number`. Per-call seed is mixed into the hash seed. Non-finite input -> NaN. Octaves rounded, clamped 1..8, non-finite octaves -> NaN.
- Tests: determinism, 0..1 range over a sample grid, different seeds differ, rand roughly uniform (mean ~0.5, decile counts), gauss mean ~0.5 and tighter spread than rand, perlin continuity (small step -> small change), fbm/ridged octave clamping, worley is 0 near feature point and continuous, NaN/Infinity.
- Commit `feat(core): random field primitives`.

### Task 2: Register, arity ranges, docs surfaces
Files: `functions.ts`, `names.ts`, `compile.ts`, `pipeline.ts`, `index.ts`, node `reference.ts`, cli list, mcp `tools/reference.ts` as needed, plus their tests.
- `FUNCTION_ARITY: Record<string, number | readonly [number, number]>`; compile error "'name' takes N to M arguments, got K" for ranges (keep exact wording for exact arities). Fix every consumer of FUNCTION_ARITY (typecheck will find them).
- Register the six functions (arities: rand/gauss/perlin/worley 2..3, fbm/ridged 3..4) and add `FUNCTION_DOCS` entries (keys must match arity table; names.test enforces).
- Pipeline name whitelist picks them up from the arity table; confirm formulas using them evaluate end to end (equation and layer formula tests), and shipped fingerprint tests are unchanged.
- Confirm `tools/list` size test passes unchanged (do not edit tool descriptions); the reference tool output includes the new functions.
- Commit `feat: rand, gauss, perlin, fbm, ridged and worley formula functions`.

### Task 3: Browser check, docs, As built
- Playwright on own vite port 5199 (`--bypass-lock`): equation `field = fbm(x*4, y*4, 4)` used in a size formula; swap to `worley`, `rand`, `ridged`, `gauss`; wrong arity shows a clear error; autocomplete/help lists the functions; time a large grid with fbm 8 octaves.
- README formula reference, remove the random-fields item from docs/TODO.md (note remaining ideas: blue noise, field dropdown, GLSL), add "As built" to the design doc.
- Run root `pnpm test` and `pnpm typecheck` (exit status). Commit `docs: random fields`. Do not merge or push.
