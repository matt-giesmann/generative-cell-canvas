# Share equation evaluation across layers: design

Problem: every layer pass re-evaluates every equation per cell, though equations depend only on the cell, the sliders, the seed and other equations, which all layers share. N layers using one costly equation (e.g. `fbm`) pay N times.

## Design (approved)

- `evaluateScene` creates an equation cache per call and passes it to each `evaluateGrid` (new optional `PipelineOptions.equationCache`).
- The first drawn layer to evaluate computes equations exactly as today and also stores per-cell values in one Float64Array per equation (dependency order). Later layers read those arrays and skip the equation formulas.
- No behaviour change: compile still happens per layer (same error layer index and equation name); non-finite equation warnings still come from the first drawn layer; hidden, undrawn and spotlight-filtered layers do not evaluate and so do not fill the cache; output identical, shipped fingerprints unchanged.
- Cache validity: only reused within one evaluateScene call (same grid, sliders, seed, equations). Guard: the cache records the cell count and equation names; a mismatch falls back to normal evaluation.
- Memory: cells x equations x 8 bytes. Single-layer scenes gain nothing and pay one array write per equation per cell.

## Testing

- A counting function proves each equation is evaluated once per cell for N layers (not N times).
- Records identical with and without the cache, including dependent equations and non-finite results.
- Existing error and warning tests pass unchanged; fingerprints unchanged.
- Measurement at 100 x 100 with 1, 3, 6 layers sharing an fbm equation, before and after.

## As built

- `EquationCache` (exported from core) is created once per `evaluateScene` call and passed to each drawn layer's `evaluateGrid`. The first drawn layer evaluates the equations and stores one Float64Array per equation (dependency order); the cache counts as filled only after the full pass. Later layers read it. Hidden, undrawn and spotlight-filtered layers (validateOnly) never touch it. A cell-count or equation-name mismatch falls back to normal evaluation. Compile still runs per layer, so error layer index and equation attribution are unchanged.
- Measurement (100 x 100 grid, equation `fbm(x*0.3, y*0.3, 8)` used by every layer; median of 7 evaluateScene calls, then median of 5 runs):

| Layers | Before | After |
| --- | --- | --- |
| 1 | 17.5 ms | 17.1 ms |
| 3 | 47.8 ms | 26.2 ms |
| 6 | 92.1 ms | 40.1 ms |
