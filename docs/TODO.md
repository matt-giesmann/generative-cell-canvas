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

- [x] **MCP tool descriptions budget.** Done (edit catalog on demand): `live_apply_edits` advertises op names only and the fields come from `get_edit_reference`, so an edit op now costs about its name in `tools/list` (21,199 bytes of a 21,750 budget; was 25,938 of 26,000). The reference answer (about 5.9 KB) has its own cap of 7,000 in `mcp.spawn.test.ts`.
- [ ] **Formula-error location text.** `live_get_state` / `live_screenshot` still append "(characters a-b)" after an engine
  message that already says "(at char 5)" or "(chars 0-44)". The `live_apply_edits` reply is already deduplicated;
  share that logic.
- [ ] **Outcome flag instead of warning-text match.** The web hook decides "the batch changed nothing" by matching the
  reducer's warning text; add a boolean to the agent outcome and use it.

- [ ] **Undo of a deleted saved preset no longer clears after a JSON import** (Export JSON moved out of
  PresetsPanel into the Export tab, so the import no longer tells PresetsPanel to drop its undo).

## Small follow-ups (from the canvas web worker)

- [ ] **The first picture is still computed on the main thread.** A big autosaved scene freezes the page once at load
  (about 330 ms moderate, about 950 ms heavy at 100 x 100). Start without a picture (or a placeholder) and let the
  worker compute it; the App and tests currently assume a result from the first render.
- [ ] **The worker chunk is 804 kB** (it bundles the core evaluator and renderer). Check whether it can be trimmed or
  split.
- [ ] **Export, agent screenshots and agent replies still compute on the main thread** (a freeze on huge grids; at the
  1,500,000 ceiling an evaluation takes 2 to 8 s and a drawing 10 to 20 s). Today `frameForExport` re-evaluates the scene
  on the main thread, `renderPng` draws on a normal canvas and `buildSvg` builds the string there; the agent link also
  evaluates the whole scene in `frameInfo` for every `get_state` and `set_preset` reply (the biggest freeze, and not an
  export). Medium job, about one plan: add worker job types for PNG (evaluate, draw to an `OffscreenCanvas`,
  `convertToBlob`), SVG and frame info; teach `workerEngine` to carry them with their own request ids (it is built around
  one latest-picture-wins job, so export jobs must not be dropped by a newer preview); keep the synchronous fallback;
  make `ExportPanel` and the bridge handlers await; extend the fake worker. Frame info alone is the cheapest part with
  the most benefit. Drawing at the ceiling would still take 10 to 20 s, only without freezing the page. Cancelling a
  running evaluation is separate and also not done.

## After MVP 1

- [ ] **Slider rename: rewrite uses.** `renameVariable` exists in core; use it for sliders too, and check a slider rename
  against equation names with the right error index.
- [ ] **Equations with arguments (user-defined functions).**

- [x] **Reorganise the options pane into tabs.** DONE (Setup / Gen config / Export; see the design doc "As built"). Proposed tabs: Setup (grid, background, seed, sliders, presets),
  Gen config (layers and formulas), Export (export/import). Needs a brainstorm: which panels go where, whether the
  layer tabs nest inside "Gen config", and keeping the status/error display visible on every tab.
- [x] **Show the agent options only when enabled.** DONE (`VITE_ENABLE_AGENT`; on in dev, off in production unless `=1`). The Agent panel and badge (live link) should be hidden unless
  switched on (build-time or runtime config, off by default for a public deployment), so a publicly hosted copy does
  not offer a link to a local MCP server. Decide the switch (env var at build time vs a URL/config flag) and make sure
  the bridge client code cannot run when it is off (no connect from a hash link either).

- [ ] **Organise the extras in the Gen config tab.** The tab stacks the layer row and editor, then Sliders, Equations,
  Polygons and Guides in one long column. Group the extras into sub-tabs inside Gen config (for example Layer, Sliders,
  Equations, Custom shapes, Guides), reusing the options-tab component. Check: the error pointers that jump to a layer,
  equation or polygon still land on the right sub-tab, the agent's panel-opening behaviour, and narrow-pane layout.
- [ ] **A reference dictionary of everything formulas can use.** Something to open and browse or search: every function
  (noise, `fbm`, `ridged` and the other noise functions, `mix`, `smoothstep`, ...), constant and variable (including the hex
  ones and the guide variables), with signature, description and an example, plus the user's own sliders, equations and
  guides. The data already exists (`FUNCTION_DOCS`, `VARIABLE_DOCS`, `CONSTANT_DOCS` in core feed the editor's autocomplete
  and hover; `pnpm gcc list functions` and the MCP `get_formula_reference` print it), so this is mostly a panel or tab with
  search, plus click-to-insert into the focused formula. Related: the "reference equations" feature.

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
  - (Path mode added; the point-table items above apply to Points mode only.)
  - At a 480 px window the options pane is only about 195 px wide (the preview keeps 280 px), so the point table's y
    column and its remove buttons need a horizontal scroll and the editor shrinks to its 160 px minimum; consider letting
    the preview shrink or stacking the panes below a width.
  - Deleting a used polygon leaves the old picture on the canvas with the error line (the usual frame-error behaviour)
    and recovery means re-adding a polygon with exactly the same name, whose points start as a triangle; consider
    asking before removing a polygon that layers use.

- [ ] **Path shapes follow-ups (Phase C).**
  - Native curve output in SVG export (today the flattened outline of at most 256 points is written).
  - Holes and several outlines in one custom shape (a path with more than one sub-path is refused now).
  - A bezier handle editor for path entries.
  - A parametric `arc` shape (angle, radii) as a built-in.
  - Merge the custom-shape picker into the layer Shape dropdown in one step (today the Custom shapes panel is separate
    and the dropdown only lists its entries under the Custom group).
  - The Polygon selector in the Custom shapes panel is squeezed at 480 px, like the earlier narrow-pane note above.

## Ideas (change log)

- [ ] **Persist the change log across reloads.** The Log tab is in memory only. Keep it in the browser (with the draft
  autosave, bounded size, cleared with Clear) so a reload does not lose the history.
- [ ] **Revert or jump back to an earlier state from the log.** Each entry knows only the diff; going back needs either
  stored scene snapshots or replaying inverse diffs, and a decision on how a revert is itself logged (new entry,
  source "undo").

## Ideas (layers)

- [ ] **Layer colour tags and lock a layer.** A colour dot per layer in the dropdown and a lock (refuse edits to it, also from the agent).
- [ ] **Drag to reorder layers.** Today layers move one step with the up and down buttons; a draggable list would
  allow bigger moves (the dropdown is a native select, so this needs a different control).

## Random fields

- [ ] **Random fields: remaining ideas.** Blue-noise-like spacing, a preset-level "field" dropdown (pick the
  distribution once instead of editing a reference equation), and GLSL ports of `rand`, `gauss`, `perlin`, `fbm`,
  `ridged` and `worley` (needed when the GPU renderer arrives).

## Guide paths follow-ups

- [ ] **Draw guides on the canvas with draggable points.** The first version is a path text box with a preview.
  Draw on the canvas (click to add points, drag to move them, close the path), writing the same path data.
- [ ] **Per-point editing of a guide.** A points table like the polygon one, and conversion between a point list and path
  data.
- [ ] **Animated guides.** Guides are static; a guide that moves with time `t` or a slider needs the field recomputed per
  frame (the equation cache already shares it across layers).
- [ ] **Non-square pictures stretch a 0-to-1 circle.** A circle written with arcs in 0 to 1 coordinates is an ellipse on a
  picture that is not square, because x and y both run 0 to 1. A path unit that keeps shapes round (for example
  measuring both axes in units of the smaller side) would need a design decision.

## Demo presets

- [ ] **More expansive shipped presets that demo the full range of features.** A set of larger presets, each showing
  off one area: the shapes (oval, star, ring, roundrect, custom polygons and paths, starter shapes), the random fields
  (`fbm`, `ridged`, `worley`, `perlin`, `rand`, `gauss`, with seeds), reference equations, layers with names, hide and
  spotlight, hex and square grids, sliders, and guide paths. They show up in the Presets list and in
  `list_shipped_presets`, so agents can load and learn from them too. The shipped-preset fingerprint tests pin the
  current ones: add the new ones alongside and change nothing existing.

## Deploy (end of backlog)

- [ ] **Deploy the app to Cloudflare with a wrangler script (or whatever is needed).** Static web build to Cloudflare
  Pages (or Workers static assets) with a `wrangler` config and an npm script for build and deploy, plus a CI step if
  wanted. Check: `VITE_ENABLE_AGENT` stays off in the production build (no agent panel on a public host), the canvas
  web worker chunk (about 804 kB) is served with the right MIME type and path under the host's base, and the
  production build works from a subpath if needed. Document the steps in the README.

## Grid size limits

Replaced the 1 to 100 grid limit with a 1,500,000 cell-layer ceiling in the editor and agent link (the preset format and CLI keep 4,000,000) and a warning above 10,000 (done; see the design doc "As built"). Follow-ups:

- [ ] **A time estimate for the agent.** `live_get_state` warns generically ("may take several seconds"); the tab could pass
  its last measured milliseconds per cell-layer to the bridge handlers.
