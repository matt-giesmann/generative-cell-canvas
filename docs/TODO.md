# TODO and ideas

Items here are not scheduled. Each one needs its own brainstorm and plan before work starts. Known limits and review
follow-ups for finished phases live in `docs/plans/2026-12-02-generative-cell-canvas-design.md` (the "findings" sections).

## Required to finish MVP 1

- [x] **Set up a remote git repository.** DONE: origin is github.com/matt-giesmann/generative-cell-canvas (master pushed; CI workflow added, verify the first run). The repo has no remote yet (everything is local on `master`).
  - Create the remote (host to be decided), add it as `origin`, push `master`.
  - Check what must not be pushed first: `.npmrc` points at the public registry on purpose; the lockfile was regenerated
    against `registry.npmjs.org`.
  - Decide on CI at the same time (at least `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`).

## Small follow-ups (from Phase 5c-2)

- [ ] **Formula-error location text.** `live_get_state` / `live_screenshot` still append "(characters a-b)" after an engine
  message that already says "(at char 5)" or "(chars 0-44)". The `live_apply_edits` reply is already deduplicated;
  share that logic.
- [ ] **Outcome flag instead of warning-text match.** The web hook decides "the batch changed nothing" by matching the
  reducer's warning text; add a boolean to the agent outcome and use it.

- [ ] **Undo of a deleted saved preset no longer clears after a JSON import** (Export JSON moved out of
  PresetsPanel into the Export tab, so the import no longer tells PresetsPanel to drop its undo).

## After MVP 1

- [ ] **Reference equations (shared, named formulas).** Several fields often need the same value, for example one noise
  function that drives a shape's size, its hue and its rotation. Today each field repeats the expression.
  Goal: define a formula once, give it a name, and reference it from any number of fields, with further operations on
  top (for example `n * 0.5 + 0.2` or `lerp(0.1, 0.9, n)` where `n` is the shared noise).
  Questions to settle in the brainstorm:
  - **Where definitions live.** A preset-level list of named definitions (`{ name, formula }`), possibly also per
    layer. Sliders are already named global constants; definitions would be named per-cell values.
  - **Evaluation.** Compute each definition once per cell and reuse it, so a shared noise call is cheaper than
    repeating it. Order definitions by dependency; allow definitions to use other definitions; detect cycles and report
    them as a normal formula error with a position.
  - **Naming.** Names must not clash with built-in variables, constants, functions or slider names (reuse the existing
    reserved-name checks). Rename and delete should say which fields still use a name.
  - **Preset format.** A new optional field in the preset schema means a schema version bump and a migration path
    (`migratePreset`); old presets must keep loading, and the shipped-preset fingerprint tests must stay unchanged.
  - **Editor.** A definitions panel next to the sliders; completion, highlighting and hover for the names in every
    formula editor; clear error underlines when a definition is broken.
  - **Other surfaces.** CLI `validate` and `render`, `@gcc/node`, the MCP tools and descriptions (including the formula
    guide), and the live-link edit operations (add, change and remove a definition) all need to understand it.
  - **Performance.** Check how it interacts with the known ~300 ms recompute at 100 x 100 (the Web Worker follow-up).

- [x] **Reorganise the options pane into tabs.** DONE (Setup / Gen config / Export; see the design doc "As built"). Proposed tabs: Setup (grid, background, seed, sliders, presets),
  Gen config (layers and formulas), Export (export/import). Needs a brainstorm: which panels go where, whether the
  layer tabs nest inside "Gen config", and keeping the status/error display visible on every tab.
- [x] **Show the agent options only when enabled.** DONE (`VITE_ENABLE_AGENT`; on in dev, off in production unless `=1`). The Agent panel and badge (live link) should be hidden unless
  switched on (build-time or runtime config, off by default for a public deployment), so a publicly hosted copy does
  not offer a link to a local MCP server. Decide the switch (env var at build time vs a URL/config flag) and make sure
  the bridge client code cannot run when it is off (no connect from a hash link either).

## Shapes

- [ ] **More shapes, starting with an oval (ellipse).** Today the shape registry (`packages/core/src/registry/shapes.ts`)
  has only `polygon` and `circle`. An oval needs an aspect/eccentricity property (width:height ratio, maybe tied to
  `rotation`) so it is not just a stretched circle. Other candidates to weigh in the brainstorm: star (points and inner
  radius), rounded rectangle (corner radius), ring/annulus, cross/plus, heart, leaf/petal, line/arc segment.
  Things each shape touches: the registry entry and any new properties, Canvas 2D drawing and SVG export
  (`render/geometry.ts`, `render/scene.ts`, `export/svgRisk.ts`), the formula property list and completion, the shape
  picker, the preset schema (new shape names and properties; old presets must still load and the shipped-preset
  fingerprint tests stay unchanged), the MCP tool descriptions and the live-link `setShape` operation, and the
  CLI/`@gcc/node` rendering. Later, WebGL parity if WebGL lands.

- [ ] **Arbitrary polygons (user-defined vertex lists).** Beyond the regular `polygon` (which only has `sides`), allow a
  shape defined by its own points, e.g. a list of (x, y) vertices in cell-local coordinates. Questions for the
  brainstorm: where the points live (preset-level named shape definitions that layers reference, or inline per layer);
  whether vertices can be formulas (so they can vary per cell with `x`, `y`, `r`, noise) or are fixed numbers;
  coordinate space and scaling (unit square or unit circle, scaled by `size`, rotated by `rotation`); a point editor
  in the UI (click to add, drag to move) versus typing a list; import from SVG path or polygon points; concave and
  self-intersecting polygons (fill rule); limits on vertex count for evaluation and SVG size; preset schema and
  version bump with `migratePreset`, and the same surfaces as the other new shapes (SVG export, CLI, MCP, live-link edit
  operations for adding and moving points).

## Ideas (change log)

- [ ] **Persist the change log across reloads.** The Log tab is in memory only. Keep it in the browser (with the draft
  autosave, bounded size, cleared with Clear) so a reload does not lose the history.
- [ ] **Revert or jump back to an earlier state from the log.** Each entry knows only the diff; going back needs either
  stored scene snapshots or replaying inverse diffs, and a decision on how a revert is itself logged (new entry,
  source "undo").

## Ideas (layers)

- [ ] **Layer colour tags, and hide or lock a layer.** A colour dot per layer in the dropdown, a hide toggle (skip a
  layer without deleting its formulas) and a lock (refuse edits to it, also from the agent).
- [ ] **Hide a layer (icon button, icon in the dropdown).** An eye icon button in the layer row (with hover help text
  like the others) toggles the selected layer hidden or shown; a hidden layer is skipped when drawing but keeps its
  formulas, and the dropdown option shows a hidden icon (and screen-reader text) for it. Questions for the brainstorm:
  saved in the preset (an optional layer flag, like the name) or editor-only; how it relates to the existing
  per-cell `visible` formula property (hide = a layer-level override on top of it); Export PNG/SVG, CLI and agent
  renders skip hidden layers too, while the Log tab records the toggle; a `setLayerHidden` edit operation for the
  agent; whether a hidden layer with a formula error still reports the error.
- [ ] **Drag to reorder layers.** Today layers move one step with the up and down buttons; a draggable list would
  allow bigger moves (the dropdown is a native select, so this needs a different control).
