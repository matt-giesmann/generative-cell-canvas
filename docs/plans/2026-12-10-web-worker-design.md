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

## As built

Built as designed (tasks 1-3, then a browser check). Deviations and findings:

- **The first picture is computed on the main thread.** The worker engine starts from a result computed during the first render, so there is a picture at once and the worker is first used by the first edit. A big autosaved scene therefore still freezes the page once at load (see measurements).
- **The answer of the job in flight is still shown** when a newer request waits (a stream of edits shows progress); only an answer that is not the one in flight is dropped. Design said "stale results are ignored"; the hook still never shows an answer for an input older than the one in flight.
- **A crash falls back to the sync engine for good.** A worker error, message error, or a failure to create the worker (or a draw error in the job, which is treated the same way) switches to the sync engine for the rest of the session; the job that was in flight is recomputed on the main thread. No retry.
- **`svgBytes` can be null:** when only the spotlighted layers evaluate but the full (unfiltered) scene does not. The Export panel then shows no SVG size note.
- **Bitmaps are closed** (fix found in the browser check): a replaced picture's `ImageBitmap` is closed once a newer good picture has arrived (not for a failed answer, which keeps the last good one) and on unmount; a released picture draws nothing.
- Agent flag unchanged: off in production, on in dev.

### Measurements (Chrome via Playwright, Windows, 100 x 100 grid, long tasks > 50 ms)

Scenes: "moderate" is 2 polygon layers with 4 `fbm(..., 8)` formulas each; "heavy" is 8 such layers; "3 layers" is the slider scene. Sync path forced by removing `OffscreenCanvas`.

| Scene, build | Edit recompute, sync | Edit recompute, worker |
|---|---|---|
| fbm in two properties of 1 layer, dev | long tasks 79 + 270 ms | none |
| moderate, production | 113 + 118 ms | none (max frame gap 100 ms) |
| heavy, production | 557 + 637 + 375 ms (max frame gap 1000 ms) | none (max frame gap 233 ms) |
| heavy, dev | 511 + 770 ms (max gap 1450 ms) | none |

- **Slider drag** (3 layers, 40 mouse moves 40 ms apart, production): sync took 18.3 s and 18.5 s to finish the drag with about 70 long tasks of 107-516 ms each (the page starves); the worker took 3.1-3.4 s with no long task and 7-8 new pictures during the drag (about one per 450 ms, the worker's compute time); max frame gap 150-250 ms.
- **First picture at load (main thread, production):** moderate 325-338 ms, heavy 936-983 ms (same as sync; the worker does not help the first picture).
- **Picture equality:** worker vs sync canvas pixels identical for plain, hide, spotlight, polygon, equation and warning scenes, and after a formula error and recovery; error and warning texts identical. Export PNG and SVG bytes are identical in both engines and with a spotlight active (spotlight ignored); the SVG size note still shows.
- **Worker used:** a module worker (dev: `canvasWorker.ts?worker_file&type=module`; production: a separate 804 kB chunk, `canvasWorker-*.js`, resolved through `import.meta.url`) answered every job after the first picture. The Log tab still records edits.
- **Crash fallback:** a worker that throws on load, and one that errors on its second job, both leave the picture updating through the sync engine with no further worker posts and no page errors.
- **Bitmaps:** with the fix, 5 edits closed 4 bitmaps in the browser and the canvas kept updating with no errors.
