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
