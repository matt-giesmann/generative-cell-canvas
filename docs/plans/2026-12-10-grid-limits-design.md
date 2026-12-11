# Grid size limits: design

Problem: grids are hard-limited to 1..100 per side (web `MAX_DIM`, bridge `maxGridSide`, CLI/preset checks) although 100 x 100 renders comfortably (the canvas evaluates in a worker). Bigger grids should be allowed with a warning, and only an absolute ceiling should refuse.

## Design (approved)

1. Remove the per-side 1..100 clamp. Keep a plain sanity bound per side so a typo cannot allocate absurd arrays (value chosen in the plan, e.g. 10,000 per side), and a lower bound of 1.
2. Hard ceiling on CELL-LAYERS (cells x layers), applied everywhere a scene is created or changed: preset validation (`PRESET_LIMITS.cellLayers`), web inputs, agent `setGrid`/`addLayer`/`setPreset`, CLI and MCP render. Refusal message states the numbers and what to reduce. The ceiling value is set from measurement (Task 1), not guessed: peak memory in Chrome and Node for evaluation plus drawing, and evaluation time.
3. Soft warning above a threshold (about 10,000 cells x layers, adjusted by measurement): shown in the web UI near the grid inputs and in the status bar, with an estimate from the last measured evaluation time per cell-layer once there is one (otherwise a generic "may take several seconds"). Agents get the warning in `live_get_state` / apply results as an existing-style warning string.
4. SVG export keeps its own cell cap; PNG keeps its size risk warnings.

## Rule for choosing the ceiling

Largest cell-layer count where, with a typical heavy scene (`fbm` 8 octaves on every layer), one evaluation stays under about 10 s on the dev machine and Chrome peak heap stays under about 600 MB, rounded down to a clean number. Report the measurements and the chosen value.

## Testing

Boundary tests at the ceiling (exactly allowed, one over refused) in core schema, web state, agent ops, CLI; warning thresholds; messages; no clamp at 100 (e.g. 150 x 150 accepted); shipped fingerprints unchanged; browser check of a large grid (warning, worker keeps UI responsive, ceiling refusal).

## Measurements

Measured 2026-12-11 on the dev machine, square grid, every layer a circle with `fbm(..., 8)` in size and fillHue (the heavy case). Evaluation = `evaluateScene`; draw = `renderScene` to a 1200 px wide canvas on the main thread (the web app draws in a worker, so draw time blocks nothing on screen but bounds how long a result takes to appear).

**Node** (`@napi-rs/canvas`, `process.memoryUsage()`):

| Grid x layers | Cell-layers | Eval | Draw | Heap after eval | Peak RSS | Bytes / cell-layer |
|---|---|---|---|---|---|---|
| 100x100 x1 | 10k | 0.04 s | 0.09 s | 68 MB | 186 MB | 884 (baseline noise) |
| 100x100 x8 | 80k | 0.23 s | 0.7 s | 100 MB | 243 MB | 507 |
| 300x300 x3 | 270k | 0.77 s | 2.5 s | 194 MB | 342 MB | 524 |
| 1000x1000 x1 | 1.0M | 3.0 s | 11 s | 519 MB | 724 MB | 483 |
| 700x700 x3 | 1.47M | 8.3 s | 22 s | 741 MB | 950 MB | 486 |
| 500x500 x8 | 2.0M | 8.7 s | 29 s | 983 MB | 1.2 GB | 484 |
| 1000x1000 x4 | 4.0M | 16 s | 46 s | 1.9 GB | 2.3 GB | 493 |

**Chrome** (Playwright Chromium, in-page import of core, `performance.memory.usedJSHeapSize` after evaluation; heap limit 4192 MB):

| Grid x layers | Cell-layers | Eval | Draw | Heap after eval |
|---|---|---|---|---|
| 100x100 x1 | 10k | 0.02 s | 0.04 s | 35 MB |
| 300x300 x3 | 270k | 0.4 s | 1.6 s | 139 MB |
| 500x500 x2 | 0.5M | 0.7 s | 3.4 s | 296 MB |
| 1000x1000 x1 | 1.0M | 1.8 s | 6.4 s | 350 MB |
| 500x500 x8 | 2.0M | 3.0 s | 16 s | 680 MB |
| 1000x1000 x2 | 2.0M | 5.3 s | 20 s | 680 MB |
| 1000x1000 x4 | 4.0M | 10.6 s | 40 s | 1304 MB |

Cost is linear in cell-layers regardless of grid shape or layer count: about 2 to 5 microseconds per cell-layer to evaluate, 6 to 10 to draw, about 340 bytes (Chrome) to 490 bytes (Node) of heap each.

**Chosen values (by the rule above).** The 600 MB Chrome heap limit binds first: 600 MB / 340 B is about 1.75M, so the ceiling is **1,500,000 cell-layers** (about 510 MB heap, 2 to 4 s evaluation in Chrome, up to about 8 s in Node). The soft warning starts **above 10,000 cell-layers** (the old 100 x 100 maximum with one layer); evaluation is still well under a second there, so the warning is deliberately early and wording should say "may be slow", with the time estimate from the last measured evaluation once there is one. Note drawing is 3 to 4 times slower than evaluating, so a 1.5M scene can take 10 to 20 s to appear.

## As built

- Ceiling `BRIDGE_LIMITS.maxCellLayers = 1_500_000` for the browser editor and the live link (import, typing, agent edits and `set_preset`). The preset format (`PRESET_LIMITS.cellLayers`, 4,000,000) and the CLI (default 2,500,000) are unchanged: the 1.5M figure comes from browser heap, which the CLI does not share. Sanity bound `MAX_SIDE = 10_000` per side (core, `checkDimensions`; the bridge's `maxGridSide` and the web's `MAX_DIM` equal it, tests pin them). `MAX_CELLS` (2,000,000 cells) stays as the allocation guard. The MCP render tools keep their own smaller caps.
- One refusal text, `cellLayerRefusal` in web `evaluate.ts`: "Too much work: C x R cells x N layers = W cell-layers; the limit is L. Use a smaller grid or fewer layers." The editor shows it as the frame error. Agent batches are checked on the finished batch (a big intermediate state is fine), the error naming the last `setGrid` or `addLayer`; `set_preset` goes through `parsePreset`.
- Warning: `sizeWarning` / `inputSizeWarning`, above `WARN_CELL_LAYERS = 10_000`. The canvas result carries `msPerCellLayer` (worker: evaluation plus drawing; only measured above the threshold) and the grid panel and status bar derive the text from the committed input plus that number, so no extra evaluation or render. The agent gets it in `frame.warnings` without an estimate.
- Browser check (Playwright Chromium, default two-layer scene, dev server on its own port): 150 x 150 drew in about 1.5 s with a "under a second" note; 500 x 500 (500,000 cell-layers) took about 16 s with an "about 11 s" estimate; 700 x 700 took about 26 s; 1,600 x 1,000 was refused with the message above. During the 700 x 700 draw 239 round trips to the page took at most 2 ms, so the main thread stays free. The estimates come from the previous large picture, so they are rough after a big size jump (the 700 x 700 note said about 23 s and the draw took about 26 s).
- Not done: export, agent screenshots and agent replies still compute on the main thread; the agent warning has no time estimate (both in `docs/TODO.md`).
