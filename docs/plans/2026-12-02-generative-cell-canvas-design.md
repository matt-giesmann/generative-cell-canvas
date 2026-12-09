# Generative Cell Canvas: Design

Date: 2026-12-02
Source: Google Doc brainstorm (v0.1), refined through Q&A.

## Goals

A personal creative tool. Cells on a square or hex grid are drawn from user-written math formulas. Still images are the primary output. Real-time animation is a later direction. The same core is usable from a web UI and from a chat/CLI interface.

## Decisions

| Topic | Decision |
|---|---|
| Audience | Personal tool. No accounts, backend or hosting. |
| Rendering | Canvas 2D first. WebGL/GLSL later. Formulas compile from an AST so a GLSL backend can be added. |
| Expressions | mathjs for parsing only. We walk its AST ourselves and generate plain JS (fast), later GLSL. |
| Grids | Square and hex both in v1 (pointy or flat top). |
| Cell contents | Layers of shapes with registry-defined properties. v1 uses one layer. |
| Export | PNG at any pixel size (4K, 5120x1440, custom). SVG is vector, capped by cell count (start 150x150, adjustable). (Decided 2026-12-05: SVG above 150 x 150 cells is exported with a warning, with a hard ceiling by estimated size.) |
| Architecture | Headless core. Web UI and CLI/MCP are thin wrappers. |
| Animation | Not in v1. `t` exists in the language and is fixed at 0. |

## Tech stack

- TypeScript everywhere, built with Vite, tested with Vitest.
- pnpm workspaces: `core`, `node`, `cli`, `mcp`, `web`.
- MCP server (`@gcc/mcp`): official MCP TypeScript SDK v2 (`@modelcontextprotocol/server`), stdio transport, bundled by Vite SSR like the CLI.
- Node library (`@gcc/node`): preset file loading, evaluation, PNG via `@napi-rs/canvas`, SVG via core; used by the CLI and, later, the MCP server.
- UI framework: React (chosen over Angular; the UI is a thin shell over the framework-free core, so this is easy to revisit). Tailwind CSS for styling.
- Formula editor: CodeMirror 6 (inline error markers, autocomplete).
- Formula parsing: mathjs (`math.parse` only) plus our own AST-to-JS code generator.
- Preset validation: zod schemas.
- Rendering: Canvas 2D, plus an SVG string writer. Node PNG via `@napi-rs/canvas`.
- Chat interface: CLI, and an MCP server using `@modelcontextprotocol/sdk`.
- Persistence: browser localStorage and JSON files.
- Lint: ESLint with an import-boundary rule (core may not import web or cli).

## Architecture

Modules in `core` (no DOM, React or localStorage):

1. **Formula engine:** parse, whitelist check, compile to `(vars) => number`. Errors carry character positions.
2. **Grid:** interface yielding cells with a center point and bounding size. Square and hex implementations. Pointy/flat orientation for hex.
3. **Registries:** shapes (circle, regular polygon, line, ring) and properties (fill hue, fill sat/light, stroke color, stroke thickness, size, rotation, opacity, visibility). Adding one is a single registry entry. The registries are queryable so UIs and chat can list what exists.
4. **Pipeline:** evaluates each layer's property formulas per cell and produces cell records.
5. **Renderers:** Canvas 2D (takes any Canvas 2D context) and SVG writer. Both read cell records.
6. **Presets:** versioned JSON schema (grid, seed, sliders, `layers` array), validation and migration.

Wrappers:

- **web:** split pane UI, CodeMirror editors, slider panel, preset manager, export dialog.
- **cli / MCP:** render preset to PNG or SVG, validate preset, list shapes/properties/functions/variables.

## Formula language

Variables: `x`, `y` (column, row), `u`, `v` (0-1 from cell center), `r`, `theta`, `t` (0 in v1), `q`, `s` (hex axial, hex grids only), user sliders, `pi`, `e`.

Functions (each must have a GLSL equivalent): `sin cos tan abs floor ceil sqrt pow min max mod mix clamp smoothstep noise`. Anything else is rejected.

Default property bindings: hue to fill hue, sat/light to fill, scale to size, rotation to rotation, mask to visibility (shown above 0.5). Empty properties use defaults, so one formula works alone. One seed per preset makes `noise` deterministic.

Errors are reported per property with position. The last good frame stays on screen.

## Data flow

formula text, mathjs parse, whitelist check, AST, JS function, per-cell evaluation over the grid, cell records, Canvas/SVG renderer.

## UI

Resizable split pane. Viewport with grid type, orientation, columns x rows, seed. Editor panel with layer tab, registry-built property fields, error markers, autocomplete. Slider panel (name, min, max, step, default). Preset manager (localStorage, JSON import/export) with shipped test presets: gradient, polar rose, noise field, hex honeycomb. Export dialog: PNG pixel size presets, SVG option disabled above the cell cap.

## Testing

- Vitest unit tests: formula engine, grids, registries, preset migration.
- Cell-record snapshots for the shipped test presets (data, not pixels).
- Export tests: SVG shape count and valid XML, PNG dimensions.
- Manual visual checklist per phase on both grids.

## Phases

1. Foundation: scaffold, formula engine, square grid, one layer and one property formula, Canvas 2D still image.
2a. (DONE 2026-12-03, branch phase-2a-cell-model; see "Phase 2a findings") Cell model (square grid): property and shape registries, layers (multiple per cell, drawn in order), fill and stroke, background, shape renderer. Acceptance target: a hexagon ring in each cell whose size, ring thickness, ring color and inner color all vary per cell, plus a second shape layered on top. See "Phase 2 decisions".
2b. (DONE 2026-12-03, branch phase-2b-hex-grid; see "Phase 2b decisions (hex grid)" and "Phase 2b findings") Hex grid: hex cells behind the `Grid` interface, `q`/`s` variables, grid-dependent built-in variables, shapes that fit hex cells, web grid picker.
3a. (DONE 2026-12-03, branch phase-3a-ui-shell; see "Phase 3 decisions (UI)" and "Phase 3a findings") UI shell: Tailwind layout, resizable split pane, layer tabs, registry-built per-property formula inputs, grid, seed, background and slider controls, Scene JSON panel, presets menu. Formulas are plain text inputs.
3b. (DONE 2026-12-04, branch phase-3b-formula-editors; see "Phase 3 decisions (editors)" and "Phase 3b findings") Editors: CodeMirror 6 formula editors with highlighting, inline error markers, autocomplete and hover help from the registry, slider value display, ARIA fix for error tabs.
4a. (DONE 2026-12-04, branch phase-4a-speed-and-presets; see "Phase 4a decisions" and "Phase 4a findings") Typing-latency fix (debounce plus an Updating hint), versioned zod preset schema in core, shipped presets with fingerprint tests, localStorage saved presets and autosaved draft, JSON import/export.
4b. (DONE 2026-12-05, branch phase-4b-export; see "Phase 4b decisions (export)" and "Phase 4b findings") Export: PNG at 1080, 2160, 3840 or a custom width up to 8192 (height from the grid aspect), SVG writer in core, transparent-background option, size and limit warnings.
5a. (DONE 2026-12-05, branch phase-5a-cli; see "Phase 5a decisions (CLI)" and "Phase 5a findings (carry into 5b)") CLI: the gcc-canvas command (bin aliases gcc-canvas and gcc) with render (file, stdin, shipped preset by name, batch; PNG via @napi-rs/canvas, SVG via core; width, transparent and seed overrides), validate (schema plus formula dry run, --json) and list (presets and the formula vocabulary, --json), over a reusable @gcc/node library package.
5b. (DONE 2026-12-06, branch phase-5b-mcp; see "Phase 5b decisions (MCP)" and "Phase 5b findings (carry into 5c)") MCP server (gcc-canvas-mcp, stdio, official SDK v2) over @gcc/node: validate_preset, render_preset (PNG image block, optional SVG text), list_shipped_presets, get_formula_reference, save_preset to a configured folder, list_saved_presets and load_preset to read saved presets back.
5c-1. (DONE 2026-12-06, branch phase-5c-live-link; see "Phase 5c decisions" and "Phase 5c-1 findings") Live link: an authenticated WebSocket bridge on 127.0.0.1 between the MCP server and the open browser tab; Agent panel and badge (connect, pause, disconnect, undo); tools live_connect_link, live_get_state, live_screenshot, live_set_preset next to the 5b tools. Plan: docs/plans/2026-12-06-phase-5c-live-link.md.
5c-2. (DONE 2026-12-09, branch phase-5c2-live-edits; see "Phase 5c-2 decisions" and "Phase 5c-2 findings (carry forward)") Fine-grained live edits: one live_apply_edits tool with a typed, atomic list of eleven operations (formula, shape, layers, sliders, grid, seed, background). Phase 5 is complete.
6. Later: animation with `t`, WebGL/GLSL, multi-layer UI, audio, cursor variables, double-buffered state, video capture.

## Open items

- (Done in 4b) Raise the SVG cap after measuring: replaced by a warning (22,500 cells or 20 MB) and a 200 MB estimate ceiling, measured in Task 8.
- (Done in 4b) Confirm the real PNG canvas size ceiling: 8192 x 8192 worked in Chromium; limits are `MAX_EXPORT_SIDE` and `MAX_EXPORT_AREA`.
- Neighbor lookup on the grid interface, needed only when the state channel is built (deferred in 2b; `neighbors(cell)` was not built).
- WebGL phase requires WebGL2 (uint arithmetic) for the noise hash to match the CPU version; expect ~1e-7 float32 differences, verify with the golden-value tests.

## Phase 2 decisions (cell model)

Decided with the user on 2026-12-03.

Status: Phase 2a built everything below on the square grid (registries, layers, geometry, renderer, hexagon-ring acceptance test, web scene JSON editor). Hex grid support was built in Phase 2b.

- **Layers are real from the start.** A scene is a background plus a `layers` array; each layer is one shape with its own formula per property. Layers draw in array order, so a second shape can sit on top of the first with its own varying size, thickness and color. The web UI for editing several layers comes in Phase 3, but the engine, renderer and JSON already support any number of layers.
- **Units are fractions of the cell.** `size` is the diameter of the shape's circumscribed circle as a fraction of the cell's smaller side (1 fills the cell). `strokeWidth` is a fraction of the same cell side. Presets therefore look the same at any grid or output size. On hex cells the unit is the cell's circumscribed diameter (`fit`), so a 6-sided polygon at `size 1` fills the cell (see "Phase 2b decisions").
- **Stroke alignment is configurable, default inward.** `strokeAlign`: 0 grows the stroke inward from the shape outline (default), 0.5 is centered on the outline, 1 grows outward. Inward strokes are clamped so they never pass the shape center.
- **Polygons are flat-top by default.** A regular polygon's first vertex points right, so 6 sides is a flat-top hexagon at `rotation` 0. `rotation` is in radians (consistent with `theta` and the trig functions); pointy-top hexagon is `rotation = pi / 6`.
- **Color is separate channels.** Fill and stroke each have hue (degrees, wraps), saturation (0-1), lightness (0-1) and alpha (0-1) properties, each with its own formula. A ring is a polygon with a stroke and a different (or zero-alpha) fill; there is no separate ring shape.
- **Shapes in 2a: `polygon` and `circle`.** `line` is deferred. `sides` is a property (3-64, default 6) used by `polygon` and ignored by `circle`.
- **Background is a single scene setting** (hue, saturation, lightness), not a per-cell formula.
- **Property set per layer:** fillHue, fillSat, fillLight, fillAlpha, strokeHue, strokeSat, strokeLight, strokeAlpha, strokeWidth, strokeAlign, size, rotation, sides, visible. A cell's layer is drawn when `visible` is above 0.5. The old Phase 1 `hue` property is now `fillHue`.
- **Registries are queryable** (`listProperties()`, `listShapes()`) so a UI or a chat session can discover what exists.

## Phase 1 findings (carry into Phase 2)

- **Tooling:** Node 22.12+ is required (Vitest 5, Vite 8). Under Node 20 vitest's reporter crashes on failures. Resolved packages: TypeScript 7.0.2, vitest 5.1.2, mathjs 15.3.0, vite 8.4.1, react 19.3.1, @vitejs/plugin-react 6.3.1, pnpm 12.26.0.
- **Bundle:** the web page JS is 878 kB (254 kB gzip), mostly mathjs, which is imported whole. Cheapest later fix: mathjs `create()` with only the needed factories, or a custom parser.
- **CSP:** the compiler uses `new Function`; a strict Content-Security-Policy without `unsafe-eval` would break formulas.
- **Compiler:**
  - Error positions are approximate: mathjs nodes carry no positions, and unknown names are located by the first whole-word match using `\w`, which mislocates unicode identifiers.
  - An empty formula reports "Only numbers are allowed". The pipeline skips blanks, but a UI should say "Formula is empty".
  - Unsupported-operator messages point at the whole formula.
  - `%` emits `f["mod"]` without checking that the function set contains `mod`.
  - For the GLSL backend: split validation from JS emission in `generate` (typed IR, or validated AST plus per-backend emitters); isolate number formatting (GLSL needs float literals); and unify constants (`pi`, `e`), function names, arities and GLSL names into one registry (`{name, arity, js, glsl}`) when Phase 2's registry lands.
- **Pipeline:**
  - Output is `CellRecord[]` with a per-cell values object. For animation (62,500 cells x many properties x 60 fps) move to struct-of-arrays (one typed array per property) and split `compileProperties` from `evaluateCompiled`, so formulas are compiled once and evaluated per frame with only `t` and sliders changing.
  - Measured: 250x250 with a noise formula takes about 13 ms (no sliders) and about 20 ms (5 sliders) per evaluation after the scope-reuse fix.
  - (Decided and done in Phase 3a, commit a40f6e4: `r` and `theta` are now aspect-correct; see "Phase 3 decisions (UI)".) `r` was in u/v units (0 to about 0.707) and aspect-distorted on non-square grids. Decide whether to make it aspect-correct BEFORE polar presets ship.
  - `theta` runs clockwise on screen, range (-PI, PI], 0 pointing right.
  - (Resolved in 2b: the pipeline adds `q` and `s` only when `grid.kind` is `"hex"`.) `BUILTIN_VARIABLES` must become grid-dependent when hex `q`, `s` arrive.
  - Non-finite results fall back to the property default and are reported through `onNonFinite`; the UI shows a warning.
- **Grid:**
  - Contract documented: extent starts at 0 and contains all cell boxes; `cells()` returns a fresh row-major array, so call it once per render.
  - MAX_CELLS is 2,000,000.
  - `expectGridContract` (in `packages/core/src/testing/gridContract.ts`) is a reusable test helper for the hex grid. (Resolved in 2b: it now checks `kind`, `fit` and hex `q`/`s`, has negative tests in `gridContract.test.ts`, and the hex grid passes it.)
  - (Partly resolved in 2b: `Grid.kind` exists (`"square"` or `"hex"`) and orientation is a `createHexGrid` argument; `neighbors(cell)` is deferred.) Hex needs `neighbors(cell)` and an optional `Grid.kind`/orientation.
- **Renderer:**
  - (Resolved in 2a: rectangles are gone, so the 1px overlap is moot.) The 1px neighbor overlap is only valid for opaque fills. With Phase 2 opacity, switch to shared-edge rounding (`Math.round(edge * scale)` for both neighbors) or an opaque base layer. (Resolved in 4b: not needed; see "Phase 4b decisions".)
  - (Done in 2a: `ShapeCtx2D extends Ctx2D`; `hsla` in `render/color.ts` replaces the shared colour helper.) Grow `Ctx2D` by adding `ShapeCtx2D extends Ctx2D` (strokeStyle, lineWidth, globalAlpha, path methods, save/restore/translate/rotate) with the same accessor pattern; do not widen `Ctx2D`.
  - (Resolved in 2a by `hsla` in `render/color.ts`.) Move the hard-coded `70% 50%` colour mapping into a shared `cellColor(values)` used by the Canvas renderer and the SVG writer.
  - For animation, profile `fillStyle` assignment in a browser, then consider integer hues, colour batching or ImageData.
- **Public API** (`packages/core/src/index.ts`): `FUNCTION_ARITY`, `createFunctions` and `CompileOptions.functions` are provisional (the function registry is still to come); `PROPERTY_DEFAULTS` is now derived from the 2a property registry and shared by every layer, but is not considered stable until Phase 4; `createNoise` and `MAX_CELLS` are stable. Consider `isolatedModules`/`verbatimModuleSyntax` in tsconfig.base.json, and a named `PipelineErrorKind` type.
- **UI notes for Phase 3:** (addressed in 3a unless noted)
  - Errors have `start`/`end`; zero-width means "at this position". (3a shows the located message under the image and marks the field and tab; inline markers at the positions are 3b.)
  - Slider names are validated by the pipeline (`PipelineError`, kind "slider"). (Shown in the error line under the image.)
  - The web page caps the editing grid at 100x100 (1M cells blocks the page for about 4 seconds). (Still clamped to 1..100 in 3a.)
- **Validation and warnings:**
  - Slider names are validated by the pipeline only (reserved: built-ins, `q` and `s` on every grid (added in 2b), `pi`, `e`, function names, prototype names, mathjs literal names such as `true`, `NaN`, `Infinity`, and `not`), while `compileFormula` trusts `opts.variables`. Phase 2's registry should derive reserved names from one source of truth.
  - `evaluateGrid` reports non-finite fallbacks only through the optional `onNonFinite` callback, so a CLI/MCP consumer will not see them unless it passes one; consider returning warnings in the result type.
  - (Decided in 2b: `x` and `y` stay column and row on hex grids.) Scope `x`/`y` are column/row, which needs a decision for hex before the preset format freezes.

## Phase 2a findings (carry into 2b)

Measured on Node 22.22, core compiled with tsc to a temp dir, two-layer hexagon-ring scene (HEXAGON_RING from `hexagonRing.test.ts`, seed 7), median of 8 runs after one warmup. The fake context only counts calls, so real Canvas cost is extra.

| Grid | evaluateScene | renderScene (counting fake ctx) | ctx calls |
|---|---|---|---|
| 100x100 (10,000 cells) | 76 ms | 163 ms | 350,001 |
| 250x250 (62,500 cells) | 415 ms | 1068 ms | 2,187,501 |

About 35 context calls per cell for two layers. Not animation-ready: evaluateScene is about 7.6 us/cell at 100x100 and 6.6 us/cell at 250x250 (Phase 1's single-property noise formula was about 0.2 us/cell), so animation needs struct-of-arrays plus compile-once, and the renderer needs profiling in a real browser.

**Deviations from the plan made during execution**
- Commit 0329d81 "reject sparse layers arrays": validation and evaluation use indexed loops, so a layers array with holes throws `PipelineError` kind "scene" ("Layer N must be an object").
- Commit 72cd576: `resolveGeometry` treats non-finite or missing values as defaults and caps stroke width at one cell side (its commit message mentions only the hardening).
- The renderer skips the stroke when the resolved stroke size is 0.
- `ShapeCtx2D` was type-checked against a browser `CanvasRenderingContext2D` (`App.tsx` passes `getContext("2d")` to `renderScene` and typechecks) and, in a one-off scratch check outside the repo, against a napi-like structural stand-in. No committed test covers the napi shape. (Resolved in 5a: tested against the real @napi-rs/canvas context.)
- The web page gained a scene JSON editor (hexagon-ring preset by default) instead of per-property fields.

**Open items for 2b**
- (Done in 2b) Hex `Grid` implementation, validated with `expectGridContract`.
- (Done in 2b) `q`/`s` variables and grid-dependent built-ins (`BUILTIN_VARIABLES`).
- (Done in 2b: the `fit` diameter) Polygon fit inside hex cells (the `size` unit is a fraction of the cell's smaller side; define it for hex).
- (Decided in 2b: column and row) Whether `x`/`y` mean column/row on hex.
- Aspect-correct `r` is still undecided; decide before polar presets ship (see the 2b findings).
- The SVG writer should reuse `resolveGeometry`, `polygonVertices` and `hsla` so Canvas and SVG match.

**Rendering notes**
- Miter joins on low-sided polygons: `miterLimit` is 10, and a triangle's miter ratio is 2, so spikes stay bounded but are pointy. Consider round or bevel joins as a property.
- Stroke is drawn after fill, so translucent strokes blend over the fill (not under it).
- The renderer does save/restore per shape. Profile in a browser before animation; consider batching or avoiding the transform.
- There is no try/finally around save/restore, so a throwing context call leaves state unbalanced.
- `hsla` and `renderScene` do not guard non-finite values in a hand-built `EvaluatedScene` (`evaluateScene` output is guarded by its own fallback).
- Background values are not range-clamped by `evaluateScene`: the renderer/`hsla` clamps s and l, hue passes through (wraps in CSS).

**Scene format and web page**
- Scene JSON is a preview of the Phase 4 preset format. It still needs a version field, a zod schema, grid settings and sliders.
- The web page rejects partial background objects (all of hue, saturation, lightness are required there).
- Reviewers noted sparse and inherited-property edge cases (omitted properties, formulas keyed by inherited names); revisit when the zod schema is written.

## Phase 2b decisions (hex grid)

Decided with the user on 2026-12-03.

- **Both orientations, flat-top default.** `createHexGrid(cols, rows, orientation)` with `"flat"` (default) or `"pointy"`. Flat-top matches the default polygon (flat-top at rotation 0).
- **`x` and `y` stay column and row** on hex grids, as on square. `q` and `s` are extra variables, available on hex grids only, for patterns that follow the hex axes.
- **`size 1` fills a hex cell edge to edge.** On hex cells `size` is a fraction of the cell's `fit` diameter (the circumscribed circle, `fit` = 2 in grid units), so a 6-sided polygon at `size 1` touches its neighbors. Square cells are unchanged (fraction of the smaller side). `resolveGeometry` uses `cell.fit` when present; `strokeWidth` uses the same unit.

Layout (circumradius of a hex cell = 1 grid unit, `R3 = sqrt(3)`):

| | flat-top (default) | pointy-top |
|---|---|---|
| cell bounding box (w x h) | `2 x R3` | `R3 x 2` |
| layout | odd-q: odd columns shifted down half a cell | odd-r: odd rows shifted right half a cell |
| center `cx` | `1 + 1.5*col` | `R3/2 + R3*col + (row odd ? R3/2 : 0)` |
| center `cy` | `R3/2 + R3*row + (col odd ? R3/2 : 0)` | `1 + 1.5*row` |
| grid width | `1.5*cols + 0.5` | `R3*cols + (rows > 1 ? R3/2 : 0)` |
| grid height | `R3*rows + (cols > 1 ? R3/2 : 0)` | `1.5*rows + 0.5` |
| cube `q`, `r` | `q = col`, `r = row - (col - (col&1)) / 2` | `q = col - (row - (row&1)) / 2`, `r = row` |

Cells stay in row-major order. Neighbor centers are `R3` apart.

- **`q` and `s` rules.** Cube coordinates with `s = 0 - q - r` (never `-0`). Only `q` and `s` are exposed, because `r` already means radius. They exist as formula variables only when `grid.kind` is `"hex"` (using them on a square grid gives "Unknown variable"), and are always reserved as slider names so a preset behaves the same on either grid.

## Phase 2b findings (carry into Phase 3)

Measured on Node 22.22.3 on the same machine, core compiled with tsc (commonjs) to a temp dir, counting fake context (call counts only, no logging), median of 8 runs after one warmup, 100x100 cells (10,000). The honeycomb scene is the web example `honeycomb("0")` (polygon plus circle layer, seed 7). Ranges are three separate process runs.

| Scene / grid | evaluateScene | renderScene | ctx calls |
|---|---|---|---|
| Hexagon rings, square (2a scene, re-measured today) | 13.5 to 16.4 ms | 34 to 40 ms | 350,001 |
| Honeycomb, flat-top hex | 13.9 to 20.0 ms | 28 to 40 ms | 290,001 |
| Honeycomb, pointy-top hex (rotation pi / 6) | 14.5 ms alone | 28.5 ms alone | 290,001 |

- The 2a numbers (76 ms / 163 ms) came from a slower session; today's machine runs the same square scene about 5x faster, so compare only within the table. Hex costs about the same as square: no hex-specific slowdown.
- Run last in a single process, the pointy case measured 32 to 38 ms / 64 to 93 ms; run alone it is 14.5 / 28.5 ms. That is JIT and GC order noise from the earlier runs, not a pointy-grid cost.
- Still not animation-ready (see the 2a findings); the conclusions there hold.

**Deviations from the plan made during execution**
- Task 1: a contract hardening commit (7e37b88) tightened the `fit` and hex `q`/`s` checks in `expectGridContract` and added negative tests.
- Task 2: extra hex tests (bc58f43) pin tight extents (no empty margin) and no negative zero in coordinates.
- Commit 850b3ce added a sentence to the `Grid.kind` documentation.
- Task 6: columns and rows are raw text inputs parsed and clamped to 1..100 (with a warning). The first screenshots showed the canvas stretched vertically: the flex row's default `align-items: stretch` resized it. Found in review, fixed in 7ff768d with `alignItems: "flex-start"`. There is no regression test because `packages/web` has no test setup.
- Tasks 4 and 5 had no separate quality review round; they are covered by the acceptance tests (including the honeycomb tiling test) and the final whole-branch review.

**Known limits**
- The canvas aspect must follow the grid aspect (`height = width * grid.height / grid.width`), or cells stretch while shapes do not.
- A flat-top polygon on a pointy grid needs `rotation = pi / 6`; nothing sets it automatically.
- `neighbors(cell)` was not built because nothing needs it yet.
- (Decided and done in Phase 3a, commit a40f6e4.) `r` and `theta` were computed from `u`/`v` over the grid extent and were aspect-distorted, more visibly on hex grids than square.
- `u` and `v` measure from the extent, so staggered edge cells have slightly asymmetric values.
- The web grid inputs clamp to 1..100.
- The example select label stays on the last chosen example after manual edits.
- A 1-column square grid is very tall; the web page caps the canvas height at 4000 px and shrinks the width to keep the aspect (with a warning), because browsers fail on canvases above about 32767 px.

**Phase 3 notes**
- Grid settings (kind, orientation, cols, rows) belong in the Phase 4 preset format. (3a built the grid, seed and background controls as a panel above the layers; they remain outside the Scene JSON.)
- The SVG writer must reuse `resolveGeometry` (and so honors `fit`), `polygonVertices` and `hsla`.

## Phase 3 decisions (UI)

Decided with the user on 2026-12-03.
- **Phase 3 is split.** 3a is the UI shell with plain text inputs for formulas; 3b adds CodeMirror 6 formula editors (error markers at reported positions, autocomplete from the registry, hover help) and slider UI polish.
- **`r` and `theta` are aspect-correct** (core, commit a40f6e4). `r` is the true distance from the grid center divided by half the grid's smaller side, so `r = 1` at the edge of the largest inscribed circle (and exceeds 1 toward the corners of a non-square grid). `theta` is computed from true distances, not from `u`/`v`. Polar patterns are round on any grid; before, they were ellipses on non-square grids.
- **The web package has its own tests:** Vitest + jsdom + Testing Library, with a fake canvas (jsdom has no 2D context).
- **State lives in a pure reducer** (`state/editorState.ts`) with a conversion to a core `SceneSpec`; `evaluate.ts` (`computeFrame`) turns editor state into a drawn-ready frame or a located error. React components are thin and dispatch actions. The last good frame stays on screen on error.
- **The Scene JSON panel covers background and layers only.** Grid and sliders are separate controls.

## Phase 3a findings (carry into 3b and 4)

- **Installed versions:** tailwindcss 4.3.5, @tailwindcss/vite 4.3.5, @testing-library/react 16.3.3, @testing-library/dom 10.4.2, @testing-library/user-event 14.6.14, jsdom 31.0.1, vitest 5.1.2 (on the vite 8.4.1 / react 19.3.1 stack from Phase 1). At the end of 3a: 230 core tests and 136 web tests.
- **Browser verification (Playwright, 2026-12-03):** first-load layout, separator drag and arrow keys, layer add/reorder/remove, formula error and recovery, slider live update and invalid name, Scene JSON apply/break/revert, all three presets (honeycomb tiles with no gaps, canvas aspect right) and the polar roundness check on a 30 x 10 grid behaved as specified. The canvas bitmap aspect matched the rendered aspect every time (when the pane is narrowed the canvas shrinks via CSS while the bitmap stays 600 px wide, aspect preserved).
- **Deviations from the plan made during execution** (details in the plan's "As built" notes and git log):
  - `NumberField` (a text input that lets you type freely and parses on change) was added as its own commit (98a7ba0); grid and slider numbers use it, with an optional `validate` prop.
  - Layer tabs follow the full ARIA tabs pattern (roving tabindex, Left/Right/Home/End), a tabpanel labelled by the selected tab, an error dot on the tab of a failing layer, and per-input `aria-describedby` descriptions (a14f61a).
  - Slider settings are validated (min < max, step > 0), `value` is clamped into range, rows are labelled groups with an `<output>`, and duplicate slider names show a notice (82e5680).
  - The split pane drag was hardened and its resize clamping is tested (aa93b31).
  - The plan's polar check used `0.3 + 0.5 * (r < 0.8)`, but the formula language has no comparison operators (`Unsupported operator '<'`). It was verified with `0.3 + 0.5 * smoothstep(0.8, 0.79, r)` instead. Consider a step-like function or comparisons in the registry.
- **Known limits:**
  - Formulas are plain inputs: no syntax highlighting, inline markers or autocomplete (addressed in 3b).
  - No undo/redo.
  - No persistence: a page reload loses the scene (Phase 4). (Done in 4a: autosaved draft, saved presets and JSON import/export.)
  - Sliders and grid are not part of the Scene JSON. The Phase 4 preset format must cover grid kind, orientation, size, seed, sliders and a version field.
  - Evaluation runs synchronously on every keystroke, about 15 ms at 100x100 with two layers; no debounce yet.
  - The canvas is drawn at up to 600 px wide; no export (Phase 4).
  - The Preset select resets to "(load a preset)" after each load, so it does not show which preset is current. (Unchanged in 4a; loading a preset now restores grid, seed and sliders too.)
  - The split pane re-clamps on window `resize` (the width the user chose is remembered and restored when the window widens), but container-only size changes are not observed.
  - The layout is not responsive on narrow screens, and uses `h-screen` rather than a dynamic viewport unit (`dvh`), so mobile browser toolbars can clip it.
  - In a narrow control pane some formula text and labels clip or wrap awkwardly (cosmetic).
  - Final-review follow-ups (minor): `aria-invalid` on a `role="tab"` is not valid ARIA (addressed in 3b: hidden "has an error" text); `parseDim` emits both "limited" and "rounded" warnings for input like `200.5`; `useFrame` passes dummy `selected`/`nextId` to `computeFrame` (narrow its parameter type); the Scene JSON draft goes stale after UI edits, so Apply JSON can silently overwrite them; `parseSceneJson` should build `formulas` with `Object.create(null)`; `renderScene` has no error boundary; web tests use a spy-only fake canvas, so geometry is checked only in core and in the browser.
  - The plan's polar-check formula used `<`, which the formula language lacks; verified with `smoothstep` instead. A comparison/step function may be worth adding to the registry.

## Phase 3 decisions (editors)

Made while building 3b (2026-12-04).
- **CodeMirror 6 without a Lezer grammar.** A formula is one expression with a tiny token set, so tokens (numbers, names, operators) are found with one regex scan (`editor/scan.ts`) and classified against the live context. Highlighting, completion and hover all reuse that scan.
- **Names and one-line docs live in core** (`formula/names.ts`: variables, hex variables, constants, function docs). The compiler, the pipeline and the editor share this single source of truth, so a new function or constant shows up in highlighting, completion and hover without web changes.
- **Error ranges flow through `computeFrame`.** The error carries the message and the `start`/`end` offsets of the failing formula; the editor draws them with `@codemirror/lint` `setDiagnostics` (a zero-width error at the end of the text underlines the last character).
- **Single-line behaviour.** Enter inserts nothing, pasted newlines become spaces, Tab moves focus on (it does not indent).
- **Hover and completion read the live context lazily** (a `FormulaContext` state field updated by a `contextChanged` effect when the grid kind or slider names change), so renaming a slider or switching to a hex grid changes colours and the completion list without recreating the editors.
- **One `EditorView` per property**, kept alive across renders and keyed by `layer-<id>-<property>`; the value is synced both ways. Outside changes (presets, Apply JSON) replace the document with `addToHistory: false` and are not echoed back as edits.

## Phase 3b findings (carry into 4)

- **Installed versions** (from `packages/web/package.json`): @codemirror/state ^6.7.6, view ^6.44.2, autocomplete ^6.20.4, lint ^6.9.8, commands ^6.11.2. Tests at the end: 233 core, 181 web (230 and 136 at the end of 3a).
- **Bundle:** the web page JS grew from 878 kB (254 kB gzip, measured at the end of Phase 1) to 1,236.82 kB (370.32 kB gzip) as measured in Task 7; Vite warns about chunks over 500 kB. Still mostly mathjs. Code-splitting or a smaller math dependency is a Phase 4 candidate.
- **jsdom stubs** (`packages/web/src/test/setup.ts`): `Range.prototype.getBoundingClientRect` and `getClientRects`. Whole-app tests that mount the editors throw `getClientRects is not a function` from hover and measure timers without them. They were removed in Task 6 (component tests did not need them) and restored in Task 7.
- **Deviations from the plan** (details in the plan's "As built" notes):
  - The `singleLine` transaction filter copies the `External` annotation onto its replacement transaction; otherwise an outside value containing a newline would be echoed through `onChange`.
  - Outside value changes carry `Transaction.addToHistory.of(false)`, so Ctrl-Z never reverts to a pre-preset text; the initial document is normalised to one line.
  - The jsdom `Range` stubs were removed and then restored (above).
  - The failing field gets a visually hidden (`sr-only`) `Error: <message>` span referenced from `aria-describedby`; the layer tab gains hidden "(has an error)" text instead of the invalid `aria-invalid`.
  - Extra tests: outside newline not echoed, caret/focus/view identity survive the parent echo, StrictMode lifecycle, per-layer text survives tab switching, underline position, error description.
- **Browser verification (Playwright, 2026-12-04)** passed every checklist item: token colours, grey placeholders, completion (`si` offers only `sin`, since `smoothstep` has no `i`), Ctrl-Space lists everything and Escape closes it, `q`/`s` only on hex grids, slider names offered, coloured and following a rename, underline exactly under `nope` and under the last character for `1 +`, hover help for functions, variables, constants and sliders, single-line Enter and paste (real Ctrl-V), Tab, Ctrl-Z, presets and Apply JSON updating fields, per-layer text across tab switches and moves, caret kept while typing a long formula, disabled `sides` on circles, slider values formatted by step, "has an error" in the tab's accessible name, horizontal scroll inside fields in a narrow pane. The canvas bitmap size equalled the rendered size throughout.
- **Known limits:**
  - The formula language has no comparison or step operators (use `smoothstep`).
  - Bracket auto-closing is not enabled.
  - The completion popup and hover tooltips are verified only in a real browser, not by automated tests (jsdom cannot measure them).
  - At 100 x 100 hex cells every edit re-renders about 10,000 cells and typing is visibly laggy (about 150 ms per keystroke in a headless browser). Typing in a plain number field is just as slow, so the cost is evaluation and rendering, not the editor. The "about 15 ms" estimate in the 3a findings does not hold for this configuration; debounce or move evaluation off the main thread. (Addressed in 4a: recompute is debounced for grids above 2,500 cells, with an "Updating..." hint; measured numbers in "Phase 4a findings".)
  - Adding the error dot to a layer tab can make the tab row wrap and shift the layout down.
  - Renaming a slider does not rewrite formulas that use the old name; they show an "Unknown variable" error until edited.
  - The browser logs a Canvas2D `willReadFrequently` warning.
  - 3a final-review follow-ups still open: `parseDim` emits both "limited" and "rounded" warnings (Done in 4a.); `useFrame` passes dummy `selected`/`nextId` to `computeFrame` (Done in 4a.); the Scene JSON draft goes stale after UI edits (Done in 4a: amber "changed since you started editing" hint.); `parseSceneJson` should build `formulas` with `Object.create(null)` (`__proto__`) (Done in 4a.); `renderScene` has no error boundary (Done in 4a: `RenderBoundary`.).

## Phase 4a decisions (speed and presets)

Split decided with the user on 2026-12-05: 4a is typing speed plus the preset format, storage and JSON import/export; 4b is PNG at any size and SVG.

- **Debounce.** A trailing debounce of 120 ms (`FRAME_DELAY_MS`) with a max-wait of 300 ms (`MAX_WAIT_MS`) in `useFrameState(state, delayMs = 0, maxWaitMs)` returning `{ result, pending }`; `useFrame(state)` is the zero-delay convenience. It applies only above `IMMEDIATE_CELLS = 2500` cells (50 x 50), because evaluation cost is linear in cells and below that an edit costs less than the wait would add. It covers every image-affecting field (formulas, seed, background, sliders, grid), not just the formula editor. While an edit is pending the previous frame (or previous error) stays on screen. The max-wait runs from the first pending edit of a burst, so a held key or slider drag recomputes at most every 300 ms (plus the compute time itself).
- **Test delay.** `App` takes a `frameDelayMs` prop defaulting to 0; only `main.tsx` passes `FRAME_DELAY_MS`, so existing tests stay synchronous.
- **Pending hint.** `StatusBar` always renders one `aria-live="polite"` paragraph ("Updating..." while pending, no `role="status"` because the warnings line owns it); `<main>` gets `aria-busy`.
- **Preset schema** (core, zod, `parsePreset` / `serializePreset` / `migratePreset`): `{ version: 1, name?, grid: { kind, cols, rows }, seed, background: { hue, saturation, lightness }, layers: [{ shape, formulas }], sliders: [{ name, value, min, max, step }] }`. Strict objects, errors are human-readable with a field path, never thrown. Limits: dimensions via `checkDimensions` (`MAX_CELLS` 2,000,000) and a work limit `PRESET_LIMITS.cellLayers = 4,000,000` cell-layers, at most 32 layers and 32 sliders, formulas up to 2000 characters, name up to 80, slider names via `checkSliders`, no duplicate slider names, `min < max`, `step > 0`, `value` in range. `formulas` is checked by hand so a `__proto__` key is not silently dropped. Missing, non-integer or newer versions are rejected with a clear message; older versions would run through a `MIGRATIONS` table (empty today).
- **Mapping from the editor state.** `toPreset` / `presetToLoad` are pure; cols and rows go through `parseDim` (the saved value is the clamped one on screen), layers and sliders drop ids and blank entries, a later duplicate slider wins, and `toPreset` ends with `parsePreset`, so everything stored or exported is valid. `loadPreset` is a reducer action that also bumps `loadCount` (the key of `ScenePanel`, which resets its JSON draft and hint).
- **Store and autosave.** `PresetStore` (key `gcc.presets.v1`, one blob `{ version: 1, presets }`) over an injectable `StorageLike`; entries are validated on read, invalid ones are skipped with a notice and left in storage; names are unique case-insensitively; at most 100 saved presets. The draft (`gcc.draft.v1`, one serialized preset) is written 500 ms after the last change, at most 2000 ms after the first unsaved change of a burst, on `pagehide`, on `visibilitychange` to hidden, and on unmount; only a real change marks it dirty, so mounting or restoring never rewrites the draft.
- **Undo instead of confirm.** Delete and replace-on-save show an Undo button (one level, `restore(preset, index)` for delete); no `window.confirm`. Focus moves to the next Load after a delete, the name field when the list is empty, and the restored Load after Undo.
- **No dirty indicator.** The working scene is always autosaved and Save/Export act on it, so there is no unsaved state to show.
- **Import never half-applies.** Text is parsed and validated first; only a fully valid preset is dispatched. Import replaces the working scene and fills the name field; it does not add to the saved list.
- **Web cap versus core limit.** The web editor clamps grids to 100 x 100; core accepts up to `MAX_CELLS` for the CLI/MCP.
- **Shipped presets.** The three existing presets moved to core as full presets (seed 1) and a fourth, "Noise field (with sliders)", exercises sliders. Core has inline fingerprint tests (a hash of each preset's cell records, shape and bg) so a change in rendering fails a test. Loading one now restores grid, seed and sliders. Scene JSON keeps its meaning (background and layers only).

## Phase 4a findings (carry into 4b and 5)

- **Installed versions:** zod ^4.6.7 (resolved 4.6.7, core only); no other new dependencies. Tests at the end: 264 core, 311 web (233 and 181 before 4a).
- **Bundle:** web page JS 1,340.77 kB (400.20 kB gzip), up from 1,236.82 kB (370.32 kB gzip) at the end of 3b (zod is the difference). Vite still warns about chunks over 500 kB; mathjs dominates. Code-splitting is a candidate.
- **Typing latency, measured in a real browser (Playwright, 2026-12-04) at 100 x 100 hex, one layer pair, long tasks via `PerformanceObserver`.** Before (3b): about 150 to 380 ms per keystroke, a recompute on every key. After:
  - Burst typing (no delay between keys; `page.keyboard.type` delay 0) in a formula field and Background hue: one recompute, one long task of 264 to 269 ms (plus a 56 ms task from the first key), one redraw, "Updating..." visible in the interval. Seed with 40 ms between keys: one 319 ms task, one redraw.
  - Typing 9 digits into Background hue with 40 ms between keys (611 ms in all): two long tasks (81 and 312 ms), one redraw.
  - Typing `+0.123456789` into a formula with 40 ms between keys: the tool's keystrokes arrive about 120 ms apart (the page is blocked while it recomputes), which is as long as the debounce, so intermediate recomputes happen: 3 redraws and 4 to 5 long tasks of 98 to 312 ms for 12 keys, instead of 12 redraws. It is better than before, not a single recompute.
  - A recompute still blocks the main thread for about 220 to 320 ms at this size; the debounce removes most of them but not that cost. Moving evaluation off the main thread (worker) remains the real fix.
  - A 20 x 20 grid still redraws on every key and never shows the hint.
  - Slider drag, 2 seconds, input events every 25 ms on a 100 x 100 grid (Playwright `page.mouse.move` took 1000 ms per call in this environment, so the drag was simulated by dispatching `input` events on the range): redraws at about 0.48, 1.21, 1.90 and 2.43 s, i.e. about every 0.5 to 0.7 s rather than the planned 0.3 s, because the max-wait is measured from the first pending edit after a compute finishes: each cycle is about one compute (about 300 ms) plus up to the 300 ms wait, so 0.5 to 0.7 s per update at 100 x 100. The real fix is a worker. The image updated during the drag (not only after release) and the final image was identical to the image from setting the final value directly.
  - While "Updating..." showed, the canvas still showed the previous image; a broken formula on the big grid showed its error only after the pause and fixing it cleared it.
- **Deviations from the plan** (details in each task's "As built" note in the plan):
  - Schema: added the `cellLayers` work limit (4,000,000) and a single message for a huge non-integer `grid.cols`.
  - Fingerprints also hash each cell's coordinates and the background, map `-0.000000` to `0.000000`, and have meta-tests proving a change in a formula, hue or grid kind is detected.
  - `EditorState.loadCount` (not in the plan) keys `ScenePanel`; Task 9's "modified" hint compares a draft `{ text, base }` with the current scene text.
  - `PresetStore.remove` returns `index` and a `restore` method exists; unreadable blobs are backed up to `gcc.presets.v1.unreadable`, or `.2` to `.5` when that slot holds a different blob (last slot reused, first never overwritten); an unreadable draft is copied to `gcc.draft.v1.unreadable` (one slot).
  - Autosave: also flushes on unmount and `visibilitychange`, has the 2000 ms max-wait, dirties only on a real change, keeps dirty after a failed write; a restored valid draft is never re-serialised.
  - `ExportImport` has its own message state and live region; the object URL is revoked after 1000 ms; `safeFileName` prefixes Windows reserved device names with `preset-`.
  - The React error boundary (`RenderBoundary`) did catch the throw from `renderScene` in an effect, so the planned `try/catch` fallback was not needed.
- **Browser verification (Playwright, 2026-12-04)** passed every checklist item: shipped presets render with the right grid, seed and sliders (the fourth redraws when a slider moves); save, load, replace with case change ("Replaced the saved preset"), Undo, delete and Undo, reload keeps the list; keyboard-only Tab, Enter and Space reach and activate Save, Load and Delete, with focus moving as designed; draft restore of grid, seed, formula and a new slider after a 1.2 s wait and reload; a corrupt draft loads the default scene with a notice naming `gcc.draft.v1.unreadable`; export downloads `Export-Test.gcc.json` with `"version": 1`; import of that file fills the scene and name; not-JSON, version 2, no version, slider `sin`, slider `a b`, 5000 x 5000 and an unknown shape each show a readable alert with the field path and change nothing, and pasted text stays in the box; Apply JSON changes only background and layers and the amber stale-draft hint appears after a scene edit. Canvas bitmap equals rendered size at full width (a narrow pane shrinks the canvas with CSS and keeps the aspect, as documented for 3a).
- **Known limits:**
  - The debounce threshold is by cell count only; a heavy formula on a small grid is still computed synchronously.
  - A recompute at 100 x 100 still blocks the main thread for about 0.25 to 0.3 s, and on a long edit that recompute can run several times if keystrokes are more than about 120 ms apart; a slider drag updates about every 0.5 to 0.7 s there.
  - The web editor clamps grids to 100 x 100 while presets may hold up to 2,000,000 cells (and a 4,000,000 cell-layer work limit); an imported larger preset is shown clamped.
  - A saved draft over 100 columns is restored and shown clamped to 100 (loading a preset or draft writes the clamped size into the grid fields); a restored draft is not re-serialised, so it stays as stored until the user edits.
  - Editor limits: the editor now stops at the preset limits so autosave cannot silently stop on a scene the schema rejects. "Add layer" and "Add slider" are disabled at 32 with a note, the reducer ignores `addLayer` and `addSlider` beyond 32, and formula fields cut a paste to 2000 characters and refuse more once full (text loaded from outside, such as Apply JSON, is not altered). A scene that still cannot be saved (for example an over-long formula from Apply JSON, or a bad slider name) shows "Scene not autosaved: ..." in the Presets panel; grid-size text being typed does not.
  - Multiple tabs: last writer wins on the draft (saved presets refresh from `storage` events, the draft does not).
  - Saved presets are per browser and per origin, at most 100, subject to the `localStorage` quota.
  - The autosave is trailing (500 ms) with a 2000 ms max-wait, so a crash can lose up to about 2 s of edits.
  - There is no dirty indicator; import replaces the working scene (no merge); renaming a slider still does not rewrite formulas.
  - Fingerprints round values to 6 decimals and could in theory differ across platforms or JS engines.
  - The first Canvas draw after a long pause is not measured; the Canvas2D `willReadFrequently` warning only appears when pixels are read back.
  - The Preset select still resets to "(load a preset)" and a stale "Loaded ..." message can remain in the panel after a later failed import.
  - For 4b: `PRESET_VERSION` stays 1 until the format changes, the SVG writer must reuse `resolveGeometry`/`polygonVertices`/`hsla`, and the PNG export should use the preset's grid aspect.

## Phase 4b decisions (export)

- **SVG stroke alignment by geometry, no clip.** `resolveGeometry` already turns inward, centred and outward into a stroke radius and width, so each shape is one or two elements (fill at `fillRadius`, stroke at `strokeRadius`); no `clipPath` or `mask`. `stroke-linejoin="miter"` and `stroke-miterlimit="10"` are set on the layer group (the canvas uses 10, the SVG default is 4). Fill and stroke share one element when the radii print the same. Element order is the canvas paint order. Rotation is baked into polygon vertices.
- **One source of truth.** `planShape` (visible > 0.5, fill and stroke on or off, geometry) is shared by `renderScene` and `renderSceneToSvg`. A structural test replays the canvas call log and compares it with the parsed SVG on square, flat hex and pointy hex grids. Golden call logs captured before the refactor prove the canvas output did not change.
- **Colours.** `#rrggbb` plus `fill-opacity` / `stroke-opacity`, not `hsl()` (portability to Inkscape, Illustrator, Figma, resvg). At most one 8-bit step from a browser's own conversion.
- **SVG coordinates.** `viewBox="0 0 W H"` with `width` and `height` equal; `W` is the chosen width, `H = round(W * grid.height / grid.width)`. Numbers have 3 decimals, trailing zeros removed, `-0` as `0`. Output is deterministic with a trailing newline.
- **Seams.** Nothing special is done. Every shape is its own anti-aliased path in canvas, PNG and SVG, so hairlines between touching hexagons are the same in all three. `crispEdges` was rejected (jagged edges).
- **PNG size and presets.** `exportSize(grid, width)`: height is `round(width * grid.height / grid.width)`, at least 1. Width presets 1080, 2160, 3840; custom 64 to 8192 whole pixels (`parseExportWidth`).
- **Browser limits.** `MAX_EXPORT_SIDE` 16384; `MAX_EXPORT_AREA` 134,217,728 (half of Chrome's 268,435,456 hard cap, leaving room for the encoder copy); `SAFE_EXPORT_AREA` 16,777,216 (4096 x 4096, the iOS Safari area), above which a warning shows. Over a hard limit the PNG button is disabled with the reason. Runtime failures (no context, null `toBlob`, a drawing exception, an opaque export whose corner reads back transparent) become one readable `ExportError`; the canvas is shrunk to 0 x 0 afterwards.
- **SVG warning and ceiling.** Warn above `SVG_COMFORT_CELLS` 22,500 (150 x 150) or an estimate over `SVG_WARN_BYTES` 20 MB; refuse above `SVG_MAX_BYTES` 200 MB estimated. The writer builds one string synchronously, so the ceiling bounds the freeze, and the real output stays far below the JS string limit. A second guard: the writer throws `RangeError` past `SVG_MAX_CHARS` 400 million characters. `estimateSvgBytes(scene)` takes only the scene.
- **Transparent background.** `renderScene(..., { skipBackground: true })` and `renderSceneToSvg(..., { transparent: true })` omit the background; one checkbox applies to both formats.
- **Pending frame rule.** `frameForExport(input, result, pending)`: not pending reuses the shown frame; pending (large grid mid-debounce) recomputes synchronously from the current input after "Creating..." paints; a current error refuses the export, never the stale image. Values are a snapshot at the click.
- **Busy state.** A click disables both buttons, sets `aria-busy`, shows "Creating the PNG..." and waits for `nextPaint()` (double rAF with a 100 ms fallback) before the synchronous work. A ref guard stops two clicks in one tick.
- **Panel and file names.** An "Export image" region: width select (1080, 2160, 3840, Custom...), custom field, transparent checkbox, Export PNG and Export SVG, and one `aria-live="polite"` block (no `role="status"`). Files are `<name>.png` and `<name>.svg` through `safeFileName`, fallback `image`; the name is the Presets panel name, lifted into `App`; the SVG `<title>` is that name.
- **Settings.** `localStorage` key `gcc.export.v1`, `{ "version": 1, "width": 1080, "transparent": false }`, written on a valid change, field-by-field fallback to defaults. The draft and presets keys are never touched.
- **User decisions (2026-12-05).** Width presets plus custom up to 8192 with height from the grid aspect; final pixel size shown and a warning when huge; SVG above 150 x 150 exported anyway with a warning plus a hard ceiling; one transparent-background checkbox for both formats.

## Phase 4b findings (carry into 5)

- **Installed versions:** no new dependencies (no `package.json` or lockfile change on the branch). Tests at the end: 325 core, 377 web (264 and 311 before 4b), verified with `pnpm test`.
- **Bundle:** web page JS 1,354.20 kB (404.86 kB gzip), up from 1,340.77 kB (400.20 kB gzip) at the end of 4a. Vite still warns about chunks over 500 kB.
- **Pixel diff, SVG vs on-screen canvas (Chromium via Playwright, 2026-12-04):** four presets, meanAbs / fractionBig / maxDiff: Hexagon rings 0.834 / 0.00055 / 58; Honeycomb flat 1.226 / 0.00109 / 64; Honeycomb pointy 1.119 / 0.00138 / 65; Noise field 0.775 / 0.00269 / 72 (limits 2 and 0.02). Nine-scene matrix (square, flat hex, pointy hex, each with strokeAlign 0, 0.5, 1): meanAbs 0.659 to 0.932 at align 0 and 0.047 to 0.131 otherwise, fractionBig at most 0.00022. Side-by-side views looked identical.
- **Seams:** pointy hex, size 1, no stroke, 3840 px. Share of central pixels differing from the cell colour by more than 3 / more than 20 levels: opaque screen 0.0356 / 0.0275, PNG 0.0056 / 0.0043, SVG 0.0062 / 0.0042; fillAlpha 0.6 screen 0.0344 / 0.0036, PNG 0.0049 / 0.0003, SVG 0.0055 / 0.0004. A one pixel darker hairline shows on shared edges in all three, identical in PNG and SVG. Nothing was done.
- **PNG checks:** signature, IHDR, decoded bitmap and the panel message agree for square and pointy-hex grids at 1080, 2160, 3840 and a custom 2000. Opaque corners equal the background at alpha 255; transparent corners are (0,0,0,0) with cell centres at alpha 255 and no `<rect` in transparent SVGs. 1080 took about 2 s click to blob. 8192 x 8192 (67.1 megapixels) succeeded in 1.8 s with one 626 ms long task, 5,139,117 bytes. 1 x 100 at 3840 is blocked by the side limit with the SVG still enabled; 163 x 16300 worked in 0.69 s. One canvas element remains in the document after every export.
- **Limits and constants:** `MAX_EXPORT_SIDE` 16384, `MAX_EXPORT_AREA` 134,217,728, `SAFE_EXPORT_AREA` 16,777,216; width presets 1080, 2160, 3840, custom 64 to 8192; SVG warn at 22,500 cells or 20 MB, refuse at a 200 MB estimate; writer guard 400 million characters.
- **SVG timing and estimator (100 x 100 hex-flat, 24-sided polygon, width 1080; estimate / real / time):** 1 layer pair 10.2 / 8.66 MB / 0.58 s; 4: 40.8 / 34.6 / 2.06 s; 8: 81.5 / 69.3 / 4.06 s; 16: 163.0 / 138.6 / 7.96 s; 32: estimate 326.1 MB, button disabled. About 17 KB/ms, so the 200 MB ceiling (about 170 MB real) takes about 10 s and `SVG_MAX_BYTES` stayed 200 MB. All files parsed with `DOMParser` (parse time 0.5 to 8.4 s). The estimator errs high: 1.17 to 1.34x for the shipped presets (Hexagon rings 1.337, Honeycomb flat 1.249, pointy 1.254, Noise field 1.166) and 1.06 to 1.18x at the tested widths 1080, 2160, 3840 and 8192 on the heavy scene; probe scenes ranged 1.05 to 1.87 and never fell below 1. It takes no width and may under-estimate heavy scenes above 8192 wide.
- **Review follow-ups done:** non-finite colour inputs give 0, never `#NaNNaNNaN`; `PER_VERTEX` raised from 16 to 18 after a 64-sided scene was under-estimated; `renderSceneToSvg` throws `RangeError` for a width that is not finite or is 1e15 or more; `safeFileName` gained NFKD normalisation (accents dropped) and dotted reserved-name handling (CON.x, COM1.v2) in 4b (4a only prefixed exact reserved base names); a draft that carries a name restores it, but the app never writes a name into the draft (`useAutosave` calls `toPreset` without a name and the Presets name field is not persisted), so after a reload exports are image.png and image.svg until the name is retyped.
- **Pending frame verified in the browser:** on 100 x 100, an export during "Updating..." contained the newest seed (77), identical to one made after the hint went away. A broken formula refuses both exports with its message and no blob is made.
- **Settings verified:** width and transparent persist across reload under `gcc.export.v1`; invalid stored data falls back to defaults with no alert; the draft key is unchanged by exports.
- **Deviations from the plan:** `sceneGolden.test.ts` added (golden call logs captured before the `planShape` refactor); the status-role test asserts no `role="status"` rather than one; `ExportPanel` has a ref guard against double clicks; the estimator constants and the review fixes above.
- **Known limits:**
  - The web grid cap is 100 x 100, so the 150 x 150 SVG cell warning cannot fire in the web UI; it applies to the CLI and MCP. (Reachable in the CLI; see Phase 5a findings.)
  - Safari and iOS canvas limits were set from documentation and not verified on a device.
  - The fake canvas `getImageData` does not reflect drawing.
  - Export is synchronous per click: a 100 MB SVG blocks the page for about 5 to 10 s. A worker is the real fix, the same as for the evaluation worker.
  - The typing and slider latency limit from 4a remains (a recompute at 100 x 100 blocks about 0.25 to 0.3 s).
  - A canvas bitmap of 600 x 1000 renders 593 x 988 when the pane has a vertical scrollbar (aspect kept; Phase 2 behaviour).
  - A transparent PNG's dead-canvas detection relies on `toBlob` returning null (the corner read-back only guards opaque exports).
  - Typed preset name not persisted across reload (carry into Phase 5/6).
  - No animated or multi-frame export; fonts are not involved; SVG coordinates are rounded to 3 decimals (visible only at extreme zoom); `hsl()` colours are converted to hex (one 8-bit step at most).
  - For Phase 5: reuse `renderSceneToSvg`, `exportSize`, `describeExportRisk`, `describeSvgRisk`, `renderScene` with `skipBackground`; `PRESET_VERSION` is still 1.

## Phase 5a decisions (CLI)

- **Library package `@gcc/node`.** The reusable layer is a separate package, not a subpath of the CLI: the MCP server (5b) should depend on a library, not on a package that also holds argument parsing and help text; the native canvas dependency, file loading and rendering belong together; it follows core's pattern (source-consumed TypeScript, `exports` point at `.ts`). Rule: no `process.exit`, no `console`, no `process.argv` or standard streams; it takes paths, text and options and returns results. Only `loadPresetFile`/`readPresetFileText` touch the file system; writing outputs is the caller's job. The CLI also lists `@napi-rs/canvas` in its own `package.json` because the bundle leaves it external.
- **Bin names.** `gcc` is also the GNU C compiler, so the canonical bin is `gcc-canvas` and `gcc` is an alias (the project scope is `@gcc`). Docs and messages say `gcc-canvas`. Where GNU `gcc` is on `PATH` the alias hides or is hidden; drop it from `bin` there. Inside the workspace: `node packages/cli/dist/cli.js` or the root script `pnpm gcc`.
- **Build.** `vite build` in SSR mode (`ssr.noExternal: true`, only `@napi-rs/canvas` external, target `node22`, not minified) writes one ESM file, `packages/cli/dist/cli.js`. No new bundler. The shebang comes from the entry file (a `banner` would duplicate it and break the build). Tests build the bundle first through a Vitest global setup.
- **Arguments.** `node:util` `parseArgs` in strict mode, one options table per command, a hand-written dispatcher. Negative numbers are written `--seed=-5`; a lone `-` is stdin or stdout.
- **Commands and inputs.** `render`, `validate`, `list`, `--help`, `--version`. `render` takes a file, `-` (stdin), `--preset NAME` (repeatable) or a directory (every `*.json` directly inside, sorted, not recursive). Single mode: one input and `-o FILE` (format from the extension; `--format` for `-o -`). Batch mode: `--out-dir DIR` and `--format png|svg` (default png); names come from the input stem or slug; colliding names (case-insensitive) are a usage error before anything renders. Slugs (`hexagon-rings`, `honeycomb-flat`, `honeycomb-pointy`, `noise-field`) are defined in `@gcc/node`; the full name works too.
- **Overrides.** `--width N` (1 to 100000, default 1080, also the nominal SVG width), `--transparent`, `--seed N` (replaces the preset's seed for this render only; passed to `buildFrame`, the preset is not copied or modified).
- **Limits are core's, unchanged.** PNG: `exportSize` and `describeExportRisk` (blocked is exit 1, warn prints `warning:` on stderr and proceeds). SVG: `describeSvgRisk(grid, estimateSvgBytes(scene))`. No `--force` for warnings (a terminal has no dialog to confirm).
- **`--force` means overwrite.** An existing output is an error unless `--force`, checked before rendering; files are written with the `wx` flag otherwise. In a batch an existing file fails only that file. Directories are created as needed; nothing is created when rendering fails.
- **stdout versus stderr.** stdout: image bytes for `-o -`, `wrote`/`ok` lines and summaries, `validate` OK lines, `list` output, all `--json`. stderr: `error:`, `warning:`, batch `FAIL` lines, usage errors. A PNG is refused when stdout is a terminal.
- **EPIPE.** A closed output pipe (`... | head -c 60`) is the reader's choice, not a failure: `sinkFor` in `io.ts` swallows EPIPE, later writes become no-ops and the command exits with its normal code, silently. Other write errors (ENOSPC) are still reported.
- **Exit codes.** 0 success; 1 request failed (unreadable or invalid preset, formula errors, limits, render or write failure, any batch file failed); 2 usage error (including an unknown preset name, which lists the valid ones, and batch name collisions). No arguments is 2; `--help` and `--version` are 0.
- **`validate`.** `parsePreset` (every error with its field path) plus a dry run on a grid cut down to at most 2 x 2 cells of the same kind, which compiles every formula (syntax, unknown names, slider references, `q`/`s` on a square grid). Run-time results such as non-finite values are not reported. `--json` prints `{ ok, file, name?, grid?, layers?, sliders?, errors }` on stdout for both outcomes.
- **`list`.** Topics `presets`, `functions`, `variables`, `constants`, `properties`, `shapes`; aligned plain tables or `--json`; all content from core's registries so it cannot drift from the app.
- **Canvas mapping.** The `@napi-rs/canvas` context goes to core's `renderScene` through a one-line cast to `ShapeCtx2D`. The native module is imported dynamically inside `renderPresetToPng`, so `validate`, `list` and SVG never load it and still work if the binary is missing. A gate test reads back real pixels to prove Skia accepts core's `hsl(h s% l% / a)` strings.
- **Work limit.** `buildFrame` refuses cells x layers above `maxCellLayers` (default `DEFAULT_MAX_CELL_LAYERS` 2,500,000, measured in Task 12; the schema allows 4,000,000) because evaluating a huge grid can exhaust Node's heap, a hard crash. The CLI exposes `--max-cell-layers N`; the error says how to raise it; 5b should pass a much smaller number.
- **Determinism.** Same preset, width, transparency and seed give byte-identical SVG and, on one machine and canvas build, byte-identical PNG. PNG hashes are not committed because Skia output is only stable per machine; PNG tests are structural (signature, IHDR size, corner and cell colours, alpha, colour count, seed sensitivity). SVG is compared byte for byte with core's `renderSceneToSvg` on an independently built grid and scene.
- **Messages.** One shape: `error: <label>: <message>`, or `error: <label>: N problems:` with indented lines. Library messages are complete sentences without a program name so the MCP server can show them as they are. A leading BOM is ignored; files over 5,000,000 characters are refused.
- **Result shape.** Every fallible library function returns `{ ok: true, ... }` or `{ ok: false, kind: "invalid" | "io" | "limit" | "evaluate" | "encode", errors }`; nothing throws for expected problems.
- **Deliberate duplication.** `describeEvalError` repeats the web's `describeError` (about 15 lines) so this phase touches no core or web file.
- **5b hand-off API.** `@gcc/node` exports exactly what the MCP tools need: `loadPresetFile`, `parsePresetText`, `validatePresetText`, `renderPresetToPng`, `renderPresetToSvg`, `listShippedPresets`, `findShippedPreset`, `formulaReference`, `readPngHeader`; an exact-export-list test pins the surface.
- **User decisions (2026-12-05).** Phase 5 split into 5a (CLI) and 5b (MCP); v1 has render with overrides and stdin, validate with `--json`, list with `--json`, shipped presets by name and batch with a per-file summary and exit 1 on any failure; `util.parseArgs`; `@napi-rs/canvas` for PNG; a reusable library layer.

## Phase 5a findings (carry into 5b)

- **Versions and counts:** `@napi-rs/canvas` 1.2.1, `@types/node` 22.20.7. Tests at the end: core 325, web 377 (both unchanged), node 58, cli 71 (`pnpm test`, `pnpm typecheck` clean). Web bundle unchanged at 1,354.20 kB (404.86 kB gzip); `packages/cli/dist/cli.js` 1,938.60 kB (420.14 kB gzip). No core or web source file changed.
- **Deviations from the plan:** the colour adapter was NOT needed (Skia parses core's `hsl(h s% l% / a)`); named ESM imports from `@napi-rs/canvas` work (no default-import change); `parseArgs` accepts `-o -` (no pre-scan); core's SVG starts with an XML declaration, so two tests assert `startsWith("<?xml")`; `sinkFor` EPIPE handling was added after `render -o - | head` crashed; `DEFAULT_MAX_CELL_LAYERS` changed from the provisional 1,000,000 to 2,500,000 (test first). Two cosmetic items were fixed at the end: the batch summary line now prints the output directory with the same separators as the `ok`/`FAIL` lines, and an output path whose parent is a file now says "a part of the path is not a directory" instead of a bare "already exists".
- **Registry:** `.npmrc` was switched to the public npm registry because the internal host did not resolve. pnpm then refused the committed lockfile (`ERR_PNPM_TARBALL_URL_MISMATCH`), so the lockfile was regenerated (`pnpm clean --lockfile`, `pnpm install`) and now records `registry.npmjs.org` tarball URLs (a large diff). If the internal registry is wanted back, regenerate the lockfile on the VPN.
- **Work-limit table (Windows 11, Node 22.22.3; square grid, circle layer, `fillHue: "x * 3 + y"`, 1080 px PNG; seconds, maxRSS):**

  | grid x layers | cell-layers | seconds | maxRSS MB |
  |---|---|---|---|
  | 100 x 100 x 1 | 10,000 | 0.70 | 132 |
  | 300 x 300 x 1 | 90,000 | 1.33 | 190 |
  | 700 x 700 x 1 | 490,000 | 4.5 | 372 |
  | 1000 x 1000 x 1 | 1,000,000 | 8.3 | 608 |
  | 700 x 700 x 2 | 980,000 | 8.2 | 600 |
  | 1000 x 1000 x 2 | 2,000,000 | 16.2 | 1,062 |
  | 1118 x 1118 x 2 | 2,500,000 | 20.8 | 1,292 |
  | 1225 x 1225 x 2 | 3,000,000 | 24.5 | 1,556 |
  | 1414 x 1414 x 2 | 3,998,792 | 32.0 | 2,032 |

  Cost is linear: about 8 s per million cell-layers and about 480 bytes of RSS per cell-layer (baseline about 90 MB). 2,500,000 is the largest round number under about 1.5 GB (3,000,000 misses by 56 MB). A layer with all 14 properties as formulas, or a hex grid, costs about the same at 1,000,000 (530 to 592 MB, 10 s). A 2000 x 2000 grid is not a valid preset (the schema caps cells at 2,000,000). Startup: `--version` 0.37 to 0.40 s, `list functions` 0.37 to 0.43 s, `validate` of a small file about 0.4 s.
- **PNG 8192 (hexagon-rings):** 2.6 s, 361 MB RSS, 4.5 MB file, with core's "Large image (67.1 megapixels)" warning on stderr. `--width 5000`: warning at 25.0 megapixels, file made. `--width 20000`: blocked, exit 1, core's text, no file created.
- **SVG timing and memory (known limit and follow-up):** 100 x 100: 0.44 s, 551.7 KB, no warning. 160 x 160 (25,600 cells): warning "Large SVG: about 1.8 MB", 1.5 MB file. 700 x 700 (490,000 circles): warning at 34.3 MB estimated, 29.5 MB file, 1.9 s, 667 MB RSS. 1000 x 1000: 58.5 MB, 4.6 s, 1,240 MB. 1414 x 1414: 121.4 MB, 6.5 s, 2,380 MB. 1414 x 1414 x 2: blocked ("about 279.9 MB, over the 200.0 MB limit", exit 1, no file) but only after evaluating (2.0 GB RSS, 3.6 s). **SVG output needs about 20 times its size in RSS** (121 MB took 2.4 GB), so a render just under the 200 MB refusal ceiling needs about 3.5 to 4 GB. The cell-layer guard does not bound this (it counts cells, not output bytes). Follow-up: lower the CLI/library SVG refusal, or check the estimated bytes against a memory budget (an option on `renderPresetToSvg`, and a small one for 5b), before the string is built.
- **Skia rasterisation of the SVGs** (honeycomb-flat, hexagon-rings) looks the same as the direct PNGs (same hairlines between hexagons, colours, layout); the file sizes differ by a few hundred bytes. The four direct PNGs look like the app's canvas at seed 1. `start ""` on a PNG and an SVG through `cmd.exe` returned 0; what the default viewer and browser showed could not be observed from the tool shell.
- **Transparent:** PNG 1080 x 812 (honeycomb-pointy): all four corners RGBA (0,0,0,0); 712,013 opaque, 114,652 fully transparent, 50,295 partial pixels. Transparent SVG has 0 `<rect` versus 1 in the opaque one.
- **Determinism and hashes** (honeycomb-flat, defaults, this machine only): PNG twice byte-identical, SVG twice byte-identical, `--preset` by name equals by slug. `sha256` PNG `1575c5f2b3f60ccaa2333e24533f9c23754ee321a25b4f9ecff7de69523b2932`, SVG `976d0704b17a74cd77fd6f14cfba2e2310ba4c76fff889939cafdc82d973e4ec`. These hashes are NOT committed as tests: Skia output is only stable per machine. `--seed 2` and `--seed=-5` change the PNG; the file does not change.
- **pnpm and shells:** `pnpm gcc --version`, `--help` and `render --help` pass flags through to the CLI (pnpm does not intercept them). The bundle ran the same from Git Bash, `cmd.exe` and PowerShell, from another working directory, with spaces in paths and with backslash or forward-slash paths. Bin shims are untested (no global link was made); `bin` lists both names.
- **Git Bash path gotcha:** Git Bash converts most path arguments to `C:/...`, but an argument it does not convert (for example `-o /c/Users/x/out.png`) reaches Node as `/c/Users/x/out.png`, which Node resolves to `C:\c\Users\x\out.png`: the render "succeeds" into a stray `C:\c` tree. This is Git Bash behaviour, not a CLI defect. Use Windows paths (`C:\Users\...`) or relative paths. (A stray `C:\c` tree from the test could not be removed by the agent; the user may want to delete it.)
- **Bad-input table (command, exit, message; paths shortened):**

  | command | exit | message |
  |---|---|---|
  | missing file | 1 | `error: <path>: no such file or directory` |
  | dir with no json | 1 | `error: no .json files found in '<dir>'` |
  | not JSON | 1 | `not valid JSON: Unexpected token 'h', "this is not"... is not valid JSON` |
  | empty file | 1 | `the input is empty` |
  | BOM file | 0 | renders normally |
  | 4 schema errors | 1 | `4 problems:` then `grid.cols: must be at least 1`, `seed: must be a number`, `background.hue: must be a number`, `layers[0].shape: unknown shape 'blob' (known: polygon, circle)` |
  | version 2 | 1 | `This preset has version 2, but this app only understands versions up to 1. Update the app to open it.` |
  | formula `nope(` | 1 | `layer 1, size: Unexpected end of expression (at char 5)` |
  | unknown variable | 1 | `layer 1, size: Unknown variable 'zzz' (chars 0-3)` |
  | `q` on a square grid | 1 | `layer 1, size: Unknown variable 'q' (chars 6-7)` |
  | slider name `a b` | 1 | `sliders[0].name: Invalid slider name 'a b'` |
  | formula of 2001 chars | 1 | `layers[0].formulas.size: is too long (the limit is 2000 characters)` |
  | `--width abc` / `0` | 2 | `--width must be a whole number (got 'abc')` / `--width must be from 1 to 100000 (got 0)` |
  | `--format gif` | 2 | `--format must be png or svg (got 'gif')` |
  | `-o x.json` | 2 | `the output file must end in .png or .svg (got '...'); or give --format` |
  | `-o` without value | 2 | `Option '-o, --output <value>' argument missing` |
  | `--bogus` | 2 | `Unknown option '--bogus'` |
  | no input | 2 | `render needs an input: a preset file, a directory, '-' for stdin, or --preset NAME` |
  | `-o` with `--out-dir` | 2 | `use either -o or --out-dir, not both` |
  | `--seed -5` | 2 | parseArgs text: `Option '--seed' argument is ambiguous. ... use '--seed=-XYZ'` (clear enough, kept) |
  | output parent is a file | 1 | now `cannot write '<path>': a part of the path is not a directory` (was a bare "already exists") |
  | output locked by another program | 1 | `cannot write '<path>': EBUSY: resource busy or locked, open '<path>'` |
  | 1000 x 1000 x 2 at the old default | 1 | `Too much work: 1,000,000 cells x 2 layers = 2,000,000 cell-layers; the limit is 1,000,000` plus the `--max-cell-layers` hint |

- **Library layer 5b reuses (`@gcc/node`):** `loadPresetFile`, `parsePresetText`, `validatePresetText`, `renderPresetToPng`, `renderPresetToSvg`, `listShippedPresets`, `findShippedPreset`, `formulaReference`, `readPngHeader`. All return `{ ok: true, ... } | { ok: false, kind, errors }` and never throw for expected problems. `renderPresetToPng` returns bytes (an MCP image content block is the base64 of `data`). `maxCellLayers` should be set much lower for a chat tool (and see the SVG memory finding above). Saving a preset to disk (`serializePreset`) is not in the library yet. `@gcc/node/testing` is for tests only.
- **Known limits and follow-ups:**
  - SVG memory is about 20x the output size and not bounded by the cell-layer guard (see above); lower the refusal or add a memory budget.
  - Bin shims are untested (no global link was made); the `gcc` alias can collide with GNU `gcc`.
  - Skia output is deterministic on this machine only; no cross-platform pixel claims.
  - `describeEvalError` duplicates the web's `describeError`; move it into core when convenient.
  - The SVG blocked message still says "could freeze the page" (core's text, unchanged).
  - Evaluation is single-threaded and synchronous and keeps every cell in memory; streaming or worker evaluation would lift the cell-layer default.
  - No `--slider name=value` override, no animation or multi-frame output, no recursive directory expansion, no config file.
  - `validate` does not report non-finite results (only `render` warns).
  - Review follow-ups documented, not changed: the SVG size estimate is not width-aware beyond 8192 digits; `validate`'s 2 x 2 dry run can say OK for a preset that `render` rejects for `--max-cell-layers` and does not report export-size risk; a directory batch aborts when two inputs share a file stem; exotic output names (reserved Windows names, trailing dots) are left to the operating system.
  - `@gcc/node` and `@gcc/core` export raw `.ts`, so a Node consumer outside the workspace needs a bundler or TypeScript loader: 5b must bundle it (like the CLI) or use a loader.
  - `.npmrc` points at the public npm registry, which rewrote `pnpm-lock.yaml` (no more Artifactory `tarball:` URLs); the big lockfile diff is that.
  - Fixed after review: `--seed` and `maxCellLayers` are validated (seed is a 32-bit whole number); stdin has the same size limit as files (`MAX_PRESET_CHARS`, formerly `MAX_PRESET_FILE_BYTES`); PNG export size is checked before evaluating; output may not overwrite an input; an output that is a directory is named as such; UTF-16 input is detected.
  - A stray `C:\c\Users\...` tree from the Git Bash path test may remain on the machine.

## Phase 5b decisions (MCP)

Full text and reasons: `docs/plans/2026-12-06-phase-5b-mcp-server.md`, "Design decisions made in this plan".

- **SDK: the official TypeScript SDK v2** (`@modelcontextprotocol/server` and `/client`), not `@modelcontextprotocol/sdk` 1.x (the registry `latest` is still 1.32.2, which is the maintenance line). v2 needs zod ^4.2, the repo has 4.6.7, so one zod major. Handlers never import the SDK, so a fall back to 1.x would touch only `server.ts`, `mcp.ts` and the test helpers.
- **stdio only**, via `serveStdio(() => createServer(config))`. A local child process of the host; HTTP would need ports and authentication for no gain.
- **Package `packages/mcp` (`@gcc/mcp`, bin `gcc-canvas-mcp`)**, one Vite SSR bundle `dist/mcp.js`; `@gcc/core`, `@gcc/node`, mathjs and zod bundled, the SDK and `@napi-rs/canvas` external (resolved from `packages/mcp/node_modules`).
- **Save folder:** `--preset-dir <absolute folder>` or `GCC_PRESET_DIR` (argument wins; relative is a startup error, exit 2; created on first save). Unset means saving is refused with an actionable message; the tool stays registered.
- **Save safety:** the file name is sanitised to letters, digits and `._-` (max 60, device names prefixed, extension forced to `.gcc.json`), no overwrite unless `overwrite: true` (`wx` flag), overwrite through temp file and rename, only regular files replaced, preset validated and at most 1,000,000 characters, and a `dirname(resolve(target)) === presetDir` check as defence in depth.
- **Render limits (final):** default width 800, max width 1600, max 3,000,000 pixels, max PNG 2,000,000 bytes, 250,000 cell-layers (PNG), 10,000 cell-layers and 1,000,000 characters (SVG), preset text 1,000,000 characters. A refused request is an `isError` result naming the limit and the remedy, never a protocol error. Library risk checks still run inside and pass through.
- **Seven tools, no resources or prompts:** `validate_preset`, `render_preset`, `list_shipped_presets`, `get_formula_reference`, `save_preset`, `list_saved_presets`, `load_preset`. Both a text block and `structuredContent` with an `outputSchema`. `load_preset` refuses names that are not plain safe names (it selects an existing file; `save_preset` sanitises because it creates one).
- **Tool descriptions teach the formula language** from a guide generated by `buildFormulaGuide()` from the library (no comparison or logical operators, the lists of variables, functions, properties) plus a tested `PRESET_SKELETON`.
- **stdout carries only protocol messages.** Diagnostics go to stderr through `log()`; `stdoutGuard.ts` rebinds `console.log/info/debug` to stderr as a net; a hygiene test greps the sources.
- **Error mapping:** `Failure.kind` becomes a heading plus the library sentences plus a one-line hint; any unexpected exception becomes `Internal error: ...`.
- **Door for 5c:** `createServer(config)` factory, one `registerXTool` call per tool in `server.ts`, `source.ts` as the single place a preset is resolved, SDK-free handlers with a small `deps` object.
- **User decisions of 2026-12-06:** 5b = validate and render (PNG image block, optional SVG text, preset JSON or shipped name, width, transparent, seed), shipped list and formula reference, save to a configured folder, and later the same day list and load of saved presets; the websocket bridge is the separate 5c.

## Phase 5b findings (carry into 5c)

- **Versions and size.** `@modelcontextprotocol/server` 2.4.0, `@modelcontextprotocol/client` 2.4.0 (dev), `zod` 4.6.7, `@napi-rs/canvas` 1.2.1. `dist/mcp.js` 1,967.58 kB (gzip 427.17 kB), shebang on line 1, SDK external. Final tests: core 325, node 64, web 377, cli 76, mcp 118; typecheck clean in all five.
- **SDK v2 API details verified.** `new McpServer(info, { instructions })` works and `client.getInstructions()` returns it; `getDefaultEnvironment` is a public export of `@modelcontextprotocol/client/stdio`; `client.callTool` returns `content`, `structuredContent`, `isError`; `listTools()` returns `tools[].inputSchema.properties.<field>.description` (the zod `.describe()` text survives the bundle); `z.looseObject` exists; the SDK reads schemas through Standard Schema, so its own zod copy is harmless; protocol version `2025-11-25` is accepted and answered; a bad argument comes back as an ordinary `isError` result (`Input validation error: ... width: Too big: expected number to be <=1600`); stdin closing gives exit code 0 in 16 to 23 ms.
- **stdoutGuard approach.** The planned dynamic `await import("./main")` made Vite emit a second chunk and tsc rejected top-level await, so `src/stdoutGuard.ts` holds the console rebinding and `mcp.ts` is `import "./stdoutGuard"; import { main } from "./main";` (still one file). The guard runs before all bundled code but after the external SDK modules loaded, which is fine because they only matter at call time. The hygiene test exempts `stdoutGuard.ts` and `main.ts`; the comment in `mcp.ts` must not contain the text `console.log`. Mutation checks: a `console.log` in a handler fails only the hygiene test (the guard keeps the spawn test green); `process.stdout.write` fails both; removing the guard import with the `console.log` in place fails both.
- **Timings and memory (Windows, Node 22.22.3).** Start: spawn to `initialize` reply 470 to 550 ms, `--version` 440 to 520 ms (mostly Node start). Shipped presets at 1600 px: 172 to 203 ms each, 141 MB RSS, PNG 0.46 to 0.98 MB, largest reply 1.31 MB (honeycomb-flat). 500 x 500 x 1 layer (250,000 cell-layers) at 800: 2.0 s, 267 MB RSS; noisy version 2.5 s, 285 MB, and at 1600 2.8 s, 307 MB (refused by the byte limit AFTER rendering, a wasted but bounded 2.5 s). 250,500 cell-layers: refused in 11 ms. Noisy 100 x 100 square at 1600: PNG 2.52 MB, refused after 372 ms. Largest reply that can be produced: 3.28 MB (noisy 100 x 100 at 1300 px with SVG), under the 4 MB guideline. Every accepted case stays under 3 s.
- **Why `MCP_MAX_PIXELS` is 3,000,000.** The plan had 2,560,000. Task 11 found that the shipped flat honeycomb at the advertised maximum width, 1600 x 1640 = 2,624,000 px, was refused. A flat hex grid 100 x 100 at 1600 is 1600 x 1851 = 2,961,600 px, so 3,000,000 lets any shipped preset and any hex grid up to 100 x 100 render at the maximum width while still bounding tall grids (a 1 x 60 grid at 1600 is 1600 x 96,000 and is refused in 11 ms). Commit `c29a35e`; `limits.test.ts` pins all final numbers and a test renders every shipped preset at the maximum width.
- **Effective SVG ceiling.** The cell-layer limit is 10,000, but for polygon layers the 1,000,000-character limit binds first: hexagon-rings at about 9,940 cell-layers gave 2,256,919 characters and honeycomb-pointy 1,750,524, both refused (PNG still returned with a warning), so the effective ceiling for hexagon-rings is about 4,600 cell-layers. Noise-field (circles) at the same size gave 602,210 characters and is returned. 100 x 100 x 1 layer gave 507,690 characters in 228 ms; 100 x 101 is refused by the cell-layer limit with the PNG returned. Both limits stay. The library's SVG memory budget (5a follow-up) is still only approximated by these two limits.
- **Replies are not in request order.** With back to back requests `tools/list` was answered after 107 ms, before the long render, and stdout order was 13, 11, 12: the event loop is free while the PNG is encoded (evaluation is the synchronous part). JSON-RPC allows this; clients must match by id. Bare non-JSON lines on stdin are silently ignored; an unknown method gets `-32601`.
- **Verification.** Four shipped presets rendered via raw JSON-RPC and via the SDK client; PNGs inspected and match the 5a descriptions; an SVG rasterised with Skia looks the same as the PNG. 15 stdout lines in the scripted session, all JSON-RPC, stderr only the ready line. Edge texts (not JSON, both or neither of `preset`/`shipped`, hostile file names, unwritable folder, relative folder, `--bogus`) are recorded in the plan's Task 11 "As built / measured".
- **Deviations from the plan.** Task 1 to 8 as written; Task 9 added `stdoutGuard.ts` (above); Task 10 added `list_shipped_presets` to the raw session so its mutation target is exercised; Task 11 changed `MCP_MAX_PIXELS`. Two small follow-ups were fixed at the end: `save_preset` with `overwrite: true` now adds "the existing file may be open in another program; close it and try again" when the rename fails with EPERM, EACCES or EBUSY (Windows refuses to rename over an open file), and `list_saved_presets` now says "a part of the path is not a directory" (an error) when the folder's parent is a file, instead of "does not exist yet" (Windows reports ENOENT for it).
- **Known gaps and follow-ups.** (1) `claude mcp` registration is untested: this machine's shell runs inside a Claude Code session (`CLAUDE_CODE_CHILD_SESSION=1`, inherited `BUN_INSPECT`) and `claude mcp --help` crashes with `Failed to start inspector ... port 9224 in use`; the README commands are labelled as not run, and the user should try them once from a normal terminal. (2) [Updated after review] File symlinks cannot be created on this machine (EPERM), so those three tests are reported as skipped (`it.skipIf`); directory junctions need no privilege and are tested for list, load and save. Removing the `isFile` checks makes the list and load junction tests fail; the save junction test still passes without the check because the temp-file rename onto a junction fails anyway, so there the check is defence in depth. (3) Rendering blocks the event loop; a worker thread would let the server answer while rendering and allow cancellation. (4) `safePresetFileName` duplicates the web's `safeFileName` (move into `@gcc/node`); `describeEvalError` duplicates the web's `describeError`. (5) [Updated after review] List and load now share one rule (`isPlainPresetFileName`): hand-placed files with spaces, accents, device names or over 255 characters are neither listed nor loadable; other safe names (`a..json`, `x.gcc.json.gcc.json`, 100 characters) are both. (6) No way to delete or rename a saved preset from the tools; no resources or prompts. (7) Skia output is machine-specific. (8) The guide costs tokens every session: `tools/list` is 14,208 bytes with 5,310 description characters, instructions 693 characters. (9) A refused over-byte-limit render is only refused after rendering.
- **For 5c.** The bridge plugs in at `createServer(config)` (listener lifecycle), `source.ts` (a third source: the preset open in the browser) and the registration list in `server.ts` (new tools such as `get_browser_preset`, `show_in_browser`). Handlers are SDK-free and take plain arguments; limits are constants in `limits.ts`; stdout must stay clean, so a WebSocket server logs to stderr and binds to 127.0.0.1 only.
- **Review fixes after Phase 5b.** Fixed: list and load share one name rule (a name `save_preset` writes could be listed but refused); names with nothing usable (CJK, Cyrillic, emoji, `..`) become `preset-<6 hex of sha256>.gcc.json` instead of all colliding on `preset.gcc.json` (the web's `safeFileName` still uses the plain fallback, so the two copies now differ there); an empty `--preset-dir` falls back to `GCC_PRESET_DIR`; link tests are visibly skipped and a junction test was added; file content is no longer echoed in JSON parse errors of saved files; the overwrite temp file is removed when writing it fails; the README no longer overstates `stdoutGuard` (external SDK imports are hoisted above it in the bundle, so output made while they load is not guarded).
- **Known minor items from the Phase 5b review (not fixed).**
  - A case-insensitive overwrite (`OK` onto an existing `ok.gcc.json`) reports the new casing in `path`/`fileName`, while NTFS keeps the old casing on disk. Cosmetic.
  - A rooted `--preset-dir` such as `\foo` passes `isAbsolute` but depends on the current drive.
  - Save, list and load results return absolute folder paths to the model, and the `save_preset`/`load_preset` descriptions include the configured folder. The raw-fs-message fallback in `describeFsError` could also expose a path.
  - `list_saved_presets` marks a file `valid: true` after a parse only (no formula dry run), and files over 100 KB are listed without details although `save_preset` may write up to 1,000,000 characters.

## Phase 5c decisions (live link)

Decided by the user on 2026-12-06: fine-grained live edits plus read, screenshot and whole-preset push; the MCP server process hosts a localhost-only WebSocket server and the browser tab is the client; explicit connecting only. Implemented as follows (full reasoning in the plan).

- **Library and layout.** `ws` 8 on the Node side only (external in the bundle), the browser's own WebSocket in the tab. The wire protocol, limits and link format are defined once with zod in a new source-consumed package `@gcc/bridge`, validated on both sides.
- **Link.** `<web url>#bridge=PORT&token=TOKEN` as a URL fragment (never sent to a server); the page strips it at once, keeps it in memory, shows "a link is ready" and connects only on Connect. The tab only ever connects to `ws://127.0.0.1:PORT/gcc-bridge`. The web address comes from server configuration (`--web-url`), never from a tool argument.
- **Lifecycle.** The listener starts lazily on the first `live_connect_link`; stopped on stdin end/close and on signals; `--no-live` switches it off. Random port by default.
- **Security.** Loopback bind; Host, Origin (exact allow-list) and a per-run token checked in the HTTP upgrade or first message; constant-time compare; no lockout (one bad hello closes its socket; at most 8 sockets wait for a hello, the oldest is evicted; 1 KB limit before the hello); one tab at a time (4409, only after a valid token); heartbeat; `maxPayload`, queue, message-rate limits; no HTTP content; nothing logged but method names, codes and sizes. Residual risk: the token is visible to the agent and the transcript.
- **Edits stay valid.** New reducer actions (`applyAgentPreset`, `undoAgent`; `applyAgentEdits` in 5c-2) with a revision counter, an outcome slot in the state and one-level undo that coalesces an agent run; handlers only dispatch, so agent input passes the same validation as Import JSON. `baseRevision` makes a push fail safe if the user typed meanwhile.
- **Screenshot** reuses the export path (`frameForExport` and `renderPng`); a scene with a formula error answers with the error, not a stale picture; the server checks the PNG header before it reaches the chat.

## Phase 5c-1 findings

Real browser run (Playwright, Chromium, the Vite dev server on 5173, the built server driven by a scripted SDK client), all 15 checks of the plan:

- **Passed:** link and no-connect-before-Connect (hash stripped, no token in any request, no socket before the click); `live_get_state` equals Export JSON data and its revision rises when the user types; screenshots at 800 and 1600 match the canvas, and a broken formula gives an error while the canvas keeps the last good image; `live_set_preset` changes the canvas, leaves saved presets and the name field alone, writes the draft, and is refused as stale with an old `baseRevision`; Undo restores the original scene after several pushes and vanishes after the user types; Pause refuses pushes and still allows reads; Disconnect, reconnect by pasting the link, a wrong token ("The token was refused"); wrong page origin (the panel names the page address, the server logs "upgrade refused (origin)", no token in stderr); raw clients with a foreign Origin, no Origin (both 403), a wrong token (4401) and a second tab (4409); a second browser tab is refused and the first closing is noticed; `renew` disconnects the tab ("The agent made a new link"), refuses the old token and accepts the new; stopping the server (stdin end) closes the tab ("The agent server closed the connection") and the port; the user typing during an agent push keeps focus and works.
- **Measured** (this machine): `live_get_state` 2 to 31 ms round trip; a 100 x 100 `live_set_preset` 38 to 58 ms; screenshot 800 px 97 ms (296 KB), 1600 px 109 ms (661 KB) for the 20 x 20 scene and 241 ms (1.88 MB PNG, 2.51 million base64 characters, the largest WebSocket message seen) for the 100 x 100 scene; `tools/list` 19,905 bytes (5b: 14,208); web bundle 1,375.32 kB (+21.1 kB over 1,354.20 kB); mcp bundle 2,005.69 kB (1,967.58 kB before).
- **Defect found and fixed:** a link pasted into the address bar of an already open page changes only the hash (no reload), so the token stayed in the address bar and nothing was offered; the app now handles `hashchange`.
- **Not exercised for real:** an unclean browser death (heartbeat timeout of about 30 s is unit-tested only; Chromium sends a clean close when a tab is closed), and background-tab throttling (the Playwright tab switch did not make the page hidden; answers came back in 8 to 89 ms).
- **Small items left (fixed in the review round):** the badge's "Last change" line now clears after Undo; the formula-error reply no longer says "cannot be drawn" twice.

### Review round (independent security review of 5c-1)

Fixed, each with a test that failed first (security ones also with a mutation check):

- **Lockout removed (medium).** The global lockout let any local process using the allowed Origin lock the real tab out with five wrong hellos, repeatedly. The token has 192 bits, so guessing is not the threat. Now: one failed hello closes that socket; at most 8 sockets wait for a hello and a newcomer closes the OLDEST of them (4408) instead of being refused; a tab with the right token is never refused because of other peers.
- **Closing sockets are ignored (low-medium).** A closed-but-not-yet-gone socket could send up to 30 more hellos in a burst; it is now marked closing and nothing it sends is read.
- **Pre-hello frame size (low).** A socket may send at most 1 KB (`maxHelloBytes`) before its hello is accepted: the receiver's `maxPayload` starts at that and is raised to 4 MiB on authentication (this uses ws's internal `_receiver._maxPayload`, guarded by a test with a large post-hello frame; a ws upgrade that renames it fails that test), plus a length check before `JSON.parse`.
- **Heartbeat (low).** A tab that misses one ping is dropped at the next tick (about 30 s, as documented), not at the third (about 45 s).
- **Masked link field (low).** The pasted link is a password-type input with a "Link recognised (port N)" note.
- **Disconnect (low).** Queued requests are dropped on disconnect or a server close and a handler is never started for a closed socket (a request already running cannot be cancelled, its reply is dropped); the tab's own queue is bounded like the server's (answers `busy`).
- **Scene JSON draft (low).** An agent apply or undo no longer bumps `loadCount`, so the Scene panel is not remounted: an unapplied draft stays and the existing "scene has changed" notice appears.

Known issues, documented not fixed:

- **Token lifetime.** The token never rotates while the server runs, and the link sits in the agent transcript and possibly browser history (the page strips the hash, but the address bar entry may have been typed or pasted first). Later: rotate after the first accepted hello, or a TTL.
- **Spurious `stale_revision`.** A no-op update can bump the revision, so an agent that passes `baseRevision` can get a stale error without a visible change.
- **Preset name dropped** by the whole-preset push (the Presets panel name field is left alone).
- **`validPng` checks the header only** (eight bytes), not the whole image; the agent gets what the tab sent.
- **Tab error text is echoed to the agent** (capped at 4,000 characters; it comes from the user's own page).
- **Worst-case wait.** A request queued behind eight others can wait about 8 x 30 s before it is answered or times out.

## Phase 5c-2 decisions

- **One tool, one atomic batch.** `live_apply_edits` takes 1 to 100 operations out of eleven (`setGrid`, `setSeed`, `setBackground`, `addLayer`, `removeLayer`, `moveLayer`, `setShape`, `setFormula`, `addSlider`, `setSlider`, `removeSlider`), defined once with zod in `@gcc/bridge` and validated on both sides. The batch is applied to a copy by pure code (`agentEdits.ts`); any failure applies nothing, and a final `toPreset` check is the last gate.
- **Stricter than the UI.** No clamping for the agent: out-of-range grid sides, seeds, slider values, duplicate names, over-long formulas and too many layers are refused with "Operation N of M (op): ..." text. Only an omitted slider value is moved into a new range (with a warning).
- **A formula error is applied, not refused.** The edits stay, the reply is not an `isError` and carries a loud paragraph; the screenshot tool refuses until it is fixed.
- **Selection and undo.** `addLayer` and `moveLayer` keep the layer the user was looking at selected; agent actions never remount the Scene panel (no `loadCount` bump). All agent changes since the user's last edit are one undo step.
- **Concurrency.** Optional `baseRevision` (stale gives a clear refusal); 10 mutations per second across both mutating methods; pause refuses before any dispatch.
- **Tool size.** The description lists op names only; fields live in the input schema (description 1,080 characters).

## Phase 5c-2 findings (carry forward)

Real browser run (Playwright, Chromium, Vite dev server reused, built server driven by a scripted SDK client), all eleven operations, the refusals, conflicts, undo, autosave, a 100 x 100 hex grid and pause/disconnect checked.

- **Counts at the end:** core 325, node 64, cli 76, bridge 86, web 615, mcp 268 (+3 skipped); typecheck clean.
- **Measured.** An 8-operation batch 41 ms; refusals 1 to 17 ms; `setGrid` to 100 x 100 hex (30,000 cell-layers) reply 65 ms, "Updating..." visible about 110 ms afterwards, later formula edits 19 to 61 ms; screenshots of that scene 500 px 565 ms, 600 px 662 ms (1.27 MB), 1100 px 1.1 s, 1600 px refused as too large (5.3 MB, the message asks for a smaller width). `tools/list` 25,180 bytes with twelve tools (19,905 before); `live_apply_edits` is 5,274 bytes, 3,633 of them input schema. A possible saving is dropping the bridge schema's `.max(9007199254740991)` noise on integers or merging the two index fields; not done.
- **Defect found and fixed.** The first link pasted into an already open page remounted the Agent panel with `key={arrived.n}` = 1 next to the Scene panel with `key={loadCount}` = 1 in the same parent, so React logged "two children with the same key". Keys are now `link-N` and `scene-N` (App test with a `console.error` spy failed first).
- **Conflict behaviour seen.** Typing 60 digits in a formula field while an agent batch replaced it: focus stays, the agent text wins, the remaining keystrokes land near the start of the new text, no error, Undo gone.
- **Known gaps and follow-ups.**
  - Heartbeat and unclean death: only unit-tested. Killing the renderer processes was noticed in about 1.7 s with a clean 1001 close (the browser process closed the socket); the two-missed-pings path was not seen for real. Background-tab throttling was not tried either.
  - Formula-error text repeats the location ("(at char 5) (characters 5-5)", "(chars 0-44) (characters 0-44)"). Fixed in the `live_apply_edits` reply for engine messages that already name the position (test first); the `live_get_state` and screenshot line still adds its own range.
  - `setGrid` to `square` makes every formula using the hex variable `s` fail (correct and reported, easy for an agent to trip over).
  - The "the edits changed nothing" case is detected by matching the reducer's warning text in the hook; an outcome flag would be sturdier.
  - Screenshots after heavy work sometimes take 1 to 1.5 s (outliers, as in Task 10).
  - A burst of 15 single edits consumes the rate limit: 10 apply, 5 get `rate_limited`; the agent should batch.
  - Still open from 5b and 5c-1: rendering blocks the MCP server's event loop (delays pongs too); no live source for `render_preset`; the agent cannot read or write saved presets; one level of undo; only the first formula error is reported; reload or HMR drops the connection; the token is visible to the agent.
- **What is next** (see `docs/TODO.md`): a remote repository and CI for MVP 1; reference equations (shared, named formulas); a Web Worker for recomputing big grids (also helps the blocked event loop idea on the tab side).

## Doc inconsistencies resolved

- SVG cap: 150x150 cells (was 150 vs 200 in the source doc).
