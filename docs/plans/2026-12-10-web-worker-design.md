# Canvas evaluation in a Web Worker: design

Why: a large grid with a costly formula (e.g. `fbm`) takes about a second to evaluate and draw, and the page is frozen meanwhile. (Origin: the "Web Worker for evaluation" idea on the author's later list from the early phases, not a user request; the user approved going ahead.)

## Scope (approved): canvas only

Export (PNG/SVG) and agent screenshots keep computing on the main thread when asked (a short freeze on huge grids). Out of scope: async export/agent paths, cancelling a running evaluation, WebGL.

## Design

- **Job.** A module worker (`canvasWorker.ts`) receives `{ id, input: FrameInput, targetWidth, visible? }` (plain data), runs `computeFrame`, draws into an `OffscreenCanvas`, and posts one result. The job logic is a pure function `runCanvasJob(job, makeCanvas)` so it is testable without a real worker.
- **CanvasResult** (what the main thread keeps instead of the full frame). Good: `{ ok: true, width, height, warnings, grid: { cols, rows, width, height }, svgBytes, viewLayers?, draw(ctx) }`; failed: the existing error fields (`error, layerIndex, property, equation, formula`). In the worker engine `draw` blits the transferred ImageBitmap; in the sync engine it calls `renderScene`.
- **svgBytes** is the SVG size estimate for the UNFILTERED scene (export ignores the spotlight). With a spotlight active the worker also evaluates the full scene for it.
- **Latest wins.** Jobs carry an id; stale results are ignored. While the worker is busy only the newest job waits. `pending` is true while a job is in flight; the previous picture/error stays until the new result arrives.
- **Engines.** An engine abstraction picks the worker engine when `Worker` and `OffscreenCanvas` (2D) exist and the sync engine otherwise (jsdom tests, old browsers). The sync engine is today's `useFrameState` behaviour (debounce for large grids). The worker engine needs no debounce.
- **Export and agent.** They compute a full frame on the main thread via `frameForExport`, with a one-entry cache keyed by input identity so repeated agent calls on the same input do not recompute.
- **Consumers** move off `result.frame`: `CanvasView`, `StatusBar`, `ExportPanel` (grid dims, svgBytes), `useChangeLog`, bridge `handlers`.

## Testing

`runCanvasJob` (good/error shape, svgBytes unfiltered under spotlight, viewLayers); hook tests with a fake worker (latest-wins, stale drop, pending, error then recovery, fallback to sync); all existing tests stay green on the sync engine. Real browser: dev and production build run the worker; the page stays responsive during a 100 x 100 `fbm` recompute (long-task measurement); a slider drag stays live.
