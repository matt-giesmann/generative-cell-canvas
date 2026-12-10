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

- [ ] **MCP tool descriptions are at about 25.6 of 26 KB.** `tools/list` has about 400 bytes of room after the
  polygon operations: another trim pass (the `live_apply_edits` description is about 6.6 KB) or a decision to raise the
  budget is needed before the next operation or tool.
- [ ] **Formula-error location text.** `live_get_state` / `live_screenshot` still append "(characters a-b)" after an engine
  message that already says "(at char 5)" or "(chars 0-44)". The `live_apply_edits` reply is already deduplicated;
  share that logic.
- [ ] **Outcome flag instead of warning-text match.** The web hook decides "the batch changed nothing" by matching the
  reducer's warning text; add a boolean to the agent outcome and use it.

- [ ] **Undo of a deleted saved preset no longer clears after a JSON import** (Export JSON moved out of
  PresetsPanel into the Export tab, so the import no longer tells PresetsPanel to drop its undo).

## After MVP 1

- [ ] **Share equation evaluation across layers.** Today each layer pass re-evaluates the equations per cell, so the cost
  equals pasting the expression into each layer; properties within a layer share it. Evaluate once per cell for all
  layers (for example one equation pass per frame) and measure it at 100 x 100.
- [ ] **Slider rename: rewrite uses.** `renameVariable` exists in core; use it for sliders too, and check a slider rename
  against equation names with the right error index.
- [ ] **Equations with arguments (user-defined functions).**
- [ ] **Per-layer equations.**

- [x] **Reorganise the options pane into tabs.** DONE (Setup / Gen config / Export; see the design doc "As built"). Proposed tabs: Setup (grid, background, seed, sliders, presets),
  Gen config (layers and formulas), Export (export/import). Needs a brainstorm: which panels go where, whether the
  layer tabs nest inside "Gen config", and keeping the status/error display visible on every tab.
- [x] **Show the agent options only when enabled.** DONE (`VITE_ENABLE_AGENT`; on in dev, off in production unless `=1`). The Agent panel and badge (live link) should be hidden unless
  switched on (build-time or runtime config, off by default for a public deployment), so a publicly hosted copy does
  not offer a link to a local MCP server. Decide the switch (env var at build time vs a URL/config flag) and make sure
  the bridge client code cannot run when it is off (no connect from a hash link either).

## Shapes

- [ ] **More shape ideas (not built).** heart, leaf/petal, cross/plus, arc/line segment; each needs a registry entry,
  Canvas and SVG drawing, `svgRisk` and the shape's own properties (the oval, star, roundrect and ring are done).

- [ ] **Polygon follow-ups (seen in the browser check of Phase B).**
  - Dragging a point writes unrounded values to six decimals (`0.88125`, `-0.004167`) in the table and in Export JSON;
    round drags to 3 decimals when Snap is off, or show a rounded table.
  - The point editor's status line (`Point 3 removed`) stays after later edits made in the table, the paste box or the
    template buttons; clear it on any other edit.
  - Drag coalescing in the Log tab: one drag, and a drag followed by an insert within the settle time, each became one
    entry (`points changed (7 -> 8)`), which is the intent; add a unit test that pins a drag's many reducer steps to a
    single Log entry.
  - At a 480 px window the options pane is only about 195 px wide (the preview keeps 280 px), so the point table's y
    column and its remove buttons need a horizontal scroll and the editor shrinks to its 160 px minimum; consider letting
    the preview shrink or stacking the panes below a width.
  - Deleting a used polygon leaves the old picture on the canvas with the error line (the usual frame-error behaviour)
    and recovery means re-adding a polygon with exactly the same name, whose points start as a triangle; consider
    asking before removing a polygon that layers use.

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

## Random fields

- [ ] **Explore different random fields.** Noise is nice for now, but different random distributions should be easy
  to get. Candidates: uniform per-cell random, gaussian, value noise, ridged or fractal noise (octaves), worley or
  cellular noise, blue-noise-like spacing, and hash-based random with a per-layer or per-equation seed. Questions for
  the brainstorm: function names and arguments (e.g. `rand(a, b)`, `gauss(a, b)`, `fbm(a, b, octaves)`); built-in
  functions versus choosing a field once in a reference equation and using it everywhere; making the distribution a
  one-line change rather than rewriting formulas; seed handling so results are reproducible between the browser, the
  CLI and SVG export; cost on large grids (evaluation per cell per layer).
