# Share equation evaluation Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Evaluate equations once per cell per scene, not once per layer.
**Architecture:** see `2026-12-10-share-equations-design.md`.
**Tech Stack:** TypeScript, Vitest (`pnpm exec vitest run <files> < /dev/null`, check exit status directly).

### Task 1: Equation cache (core)
Files: `packages/core/src/pipeline.ts`, `scene.ts`, tests in `pipeline.test.ts`/`scene` tests.
- TDD. Add `PipelineOptions.equationCache?: EquationCache` (exported type; opaque `{ cells?: number; names?: string[]; values?: Float64Array[] }` or similar). In evaluateGrid: if the cache is empty/mismatched, evaluate equations as today and store values per cell (and mark filled only after the full pass); if filled and matching (same cell count and equation names in order), read values into scope instead of calling the formulas, and do not report equation non-finite counts. validateOnly never touches it.
- evaluateScene creates one cache per call and passes it to every drawn layer's evaluateGrid.
- Tests as in the design (call counting across 3 layers, identical records, dependent equations, non-finite equation, hidden first layer then drawn layers, mismatch falls back, errors unchanged). Shipped fingerprints unchanged.
- Commit `perf(core): share equation values across layers`.

### Task 2: Measure and docs
- Timing script (not committed, or a small committed bench under packages/core if one exists) at 100x100: 1, 3, 6 layers sharing `fbm(x*0.3, y*0.3, 8)`, before (git stash/checkout previous commit) and after; record in design doc 'As built'.
- Remove the item from docs/TODO.md; README mention only if equations are described there as per-layer cost. Run root `pnpm test` and `pnpm typecheck` (exit codes). Commit `docs: share equation evaluation`. Do not merge or push.
