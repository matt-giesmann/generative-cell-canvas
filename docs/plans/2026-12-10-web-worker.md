# Canvas Web Worker Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Evaluate and draw the on-screen canvas in a Web Worker so large grids do not freeze the page.
**Architecture:** see `2026-12-10-web-worker-design.md`. Files live in `packages/web/src`.
**Tech Stack:** React 19, Vite module workers, OffscreenCanvas, Vitest/jsdom. Run tests per file: `pnpm exec vitest run <files> < /dev/null`, check exit status directly.

### Task 1: Job, result type, worker entry
- Create `canvasJob.ts` (+ test): `CanvasResult` type, `runCanvasJob(job, makeCanvas)` (computeFrame, draw to the canvas, bitmap, warnings, grid dims, svgBytes of the unfiltered scene, viewLayers, or the error fields via the existing describeError path), and `canvasWorker.ts` (thin onmessage wrapper, posts result with the bitmap transferred). TDD with a fake canvas factory. Commit `feat(web): canvas job for a worker`.

### Task 2: Move consumers to CanvasResult (sync engine)
- `useFrameState` returns `{ result: CanvasResult, pending }` with the sync engine producing `CanvasResult` (draw via renderScene; svgBytes from the unfiltered frame). Keep the debounce behaviour exactly.
- Update `CanvasView` (draws via `result.draw`), `App.tsx`, `StatusBar` input, `ExportPanel` (grid dims and svgBytes from the result), `useChangeLog`, bridge `handlers`/`useAgentBridge` snapshot types, and `frameForExport` (always computes with a one-entry cache keyed by input identity; the reuse-when-not-pending path goes away).
- Adapt existing tests; all must be green with unchanged behaviour (counts may change only for deliberately removed reuse tests; say which). Commit `refactor(web): canvas result without the full frame`.

### Task 3: Worker engine
- A `createWorkerEngine` wrapper (injectable worker factory for tests) with latest-wins queue, id-checked stale drop, pending, worker error handling (fall back to the sync engine for that job and later ones), and selection logic (Worker + OffscreenCanvas 2D present). Wire into `useFrameState`; Vite worker URL `new Worker(new URL("./canvasWorker.ts", import.meta.url), { type: "module" })`. Fake-worker tests per the design. Verify `pnpm --filter @gcc/web build` bundles the worker. Commit `feat(web): evaluate the canvas in a web worker`.

### Task 4: Browser check
- Playwright MCP on your own vite port 5199 (`--bypass-lock`) and also a production build preview on another port you start: worker actually used (check via a window flag or network/worker listing), picture correct (hide/spotlight/polygons/equations), errors and warnings still shown, 100x100 `fbm(x*0.3,y*0.3,8)` layer: main-thread long tasks during recompute stay short (PerformanceObserver) vs before, slider drag stays live, export PNG/SVG still correct, agent flag off in production. Fix bugs test-first (separate commits).

### Task 5: Docs
- README note (rendering happens in a worker; fallback), TODO cleanups, design 'As built' with measurements. Root `pnpm test` and `pnpm typecheck` (exit codes). Commit `docs: canvas web worker`. Controller merges.
