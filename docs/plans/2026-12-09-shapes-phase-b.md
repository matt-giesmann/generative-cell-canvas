# Shapes Phase B (custom polygons) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** User-defined polygons (fixed points, drawn in a point editor, saved in the preset) usable by any layer as shape `custom`.

**Architecture:** Preset-level `polygons` list + layer `polygon` reference (like equations/names); core geometry scales the polygon to the circumscribed radius and reuses the star's offset stroke; web gets a Polygons panel with an SVG point editor; the agent gets three ops. Design: `docs/plans/2026-12-09-shapes-design.md` (Phase B section; read first).

**Tech Stack:** TypeScript, zod, Canvas 2D, React 19 (SVG editor), Vitest. Node 22.12+. Run tests as `pnpm exec vitest run <files> < /dev/null` inside the package, checking exit status directly (never pipe test output before `&&`). Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Use `fireEvent` for bulk interactions. Shipped-preset fingerprint tests stay unchanged.

Baseline: branch `polygons`, `pnpm test` green (core 426, bridge 105, node 73, cli 80, mcp 271+3 skipped, web 846), clean tree.

---

### Task 1: Core: schema, registry, pipeline plumbing

Files: `packages/core/src/preset/schema.ts`, `registry/shapes.ts`, `scene.ts`, `pipeline.ts` if needed, `index.ts`, tests.
`PRESET_LIMITS.polygons` (16), `polygonPoints` (256), polygon coordinate bound [-4, 4]; `polygonSchema` per the design (name rules, unique names, finite points, `fillRule`); preset `polygons?`; layer `polygon?` (string, trimmed 1..40) with the rules "required when shape is custom, must name an existing polygon" (issue paths like `layers[1].polygon: unknown polygon 'Foo'`); registry shape `custom` (properties: none; description); `SceneSpec.polygons` and `LayerSpec.polygon`; `serializePreset` key order (layer: shape, polygon, name, formulas? choose and keep stable: put `polygon` right after `shape`) and omit empty lists/default fillRule. TDD incl. old presets unchanged. Commit `feat(core): custom polygons in the preset schema and scene`.

### Task 2: Core: geometry, Canvas, SVG, size estimate

Files: `render/geometry.ts`, `render/scene.ts`, `render/svg.ts`, `export/svgRisk.ts`, tests, `packages/node` if it builds scenes by picking keys (it must pass polygons through).
`planShape`/draw for `custom`: scale so the farthest point is at R (a degenerate polygon with all points at the origin draws nothing), rotation, fill rule on canvas `fill(rule)` and SVG `fill-rule`, stroke via `offsetPolygon` as the star does (document the self-intersection limit in the shape description), non-finite/negative sizes as other shapes; svgRisk counts real points. Tests: scaling (farthest point on R), rotation, concave polygon with both fill rules (pixel check in node), stroke align cases numeric, SVG output, an unknown polygon name is a scene error. Commit `feat(core): geometry, canvas and SVG output for custom polygons`.

### Task 3: Web state, Log, frame plumbing

Files: `packages/web/src/state/editorState.ts`, `toPreset.ts`, `diffContent.ts`, `agentEdits.ts` (no ops yet; compare polygons in no-op detection), `evaluate.ts`, `useFrame.ts` (+ tests).
`PolygonState { id, name, points: [number, number][], fillRule }`, `LayerState.polygon?`; actions `addPolygon` (default: a triangle, unique name `Polygon N`, respects the limit), `updatePolygon { id, patch }`, `setPolygonPoints { id, points }`, `removePolygon`, `renamePolygon { id, name }` (validates: trimmed, 1..40, unique; rewrites `layer.polygon` references in one action), `setLayerPolygon { index, polygon }` (sets `shape: "custom"` and `polygon`), load paths (`loadPreset`, `loadScene`/Scene JSON parse/emit; `loadScene` without polygons clears them like equations), `toPreset` and `toSceneSpec`, frame input and key (polygons change the image), frame errors for an unknown polygon name carry `layerIndex` (and read naturally in the status bar), `diffContent` entries per the design. `validatePolygonName(state, id, name): string | null` helper. Commit `feat(web): polygons in the editor state, frame and change log`.

### Task 4: Polygons panel and layer editor integration

Files: new `components/PolygonsPanel.tsx`, `components/PolygonCanvas.tsx` (the SVG point editor) and their tests, helper module for SVG `points` parsing/templates/center/normalize with unit tests (`state/polygonTools.ts`), `LayerEditor.tsx`, `App.tsx` (Gen config tab after Equations).
Everything in the design's Panel and Layer editor bullets: pointer events with `setPointerCapture`, keyboard nudging (arrow keys on a focused point; 0.02 steps, shift 0.1), Delete removes the point (min 3), double-click removes, click on empty space inserts after the nearest edge, snap toggle, a table of x/y number fields (commit on blur/Enter, invalid input shows an inline message and keeps the old value), paste box + Apply with errors, templates, Center (move the bounding-box centre to the origin) and Normalize (scale so the farthest point is at 1), a live preview of the polygon in the editor (filled with the fill rule) and a "Used by: layer N" line. Layer shape select: built-in shapes then "Custom: <name>" options; picking one dispatches `setLayerPolygon`; a layer whose polygon is missing shows the option "Custom: <name> (missing)" and the frame error. Tests for pure helpers (parsing, templates, centre, normalize, nearest-edge insert), and component tests with `fireEvent` (pointer events as jsdom allows; SVG coordinates mapped through a helper that can be unit tested separately from DOM geometry). Commit `feat(web): Polygons panel with a point editor and custom shape choice`.

### Task 5: Free tool-description budget, then agent ops

Files: `packages/mcp/src/server.ts`, `guide.ts`, `tools/*.ts`, tests, then `packages/bridge/src/edits.ts`, `packages/web/src/state/agentEdits.ts`, `bridge/summarize.ts`, handlers tests, `packages/mcp/README.md`.
Step A (own commit `refactor(mcp): shorten tool descriptions to free space in tools/list`): shrink repeated guide text in the tool descriptions (e.g. point to `get_formula_reference` instead of repeating lists) so that `tools/list` drops by at least 3,000 bytes while every pinned/semantic test still passes; update the budget constant to leave about 2,000 bytes of headroom, keep the agent-facing facts that tests assert. Step B: ops `addPolygon`, `setPolygon` (newName rewrites layer references like the web rename), `removePolygon`, and `setShape` gains optional `polygon` (required with shape `custom`; ignored otherwise); atomic batches, name/limit errors via the same validators as the web, no-op detection, summaries; 18 ops; update pinned op lists and README (an example). Commit `feat: polygon edit operations`.

### Task 6: Real-browser check, docs, merge point

Playwright (own server on 5199 with `--bypass-lock`; never kill processes you did not start): create polygons by clicking/dragging, delete points, keyboard nudge, snap, numeric table edits, paste an SVG points string (both formats), templates, Center and Normalize; use a polygon in two layers on a square and a hex grid with fill, stroke at strokeAlign 0/0.5/1, rotation, both fill rules on a self-intersecting star polygon; rename a polygon (layers follow, one Log entry); delete a used polygon (layer error shown); Export JSON/Import round trip; CLI render of an exported preset (PNG + SVG) matches the canvas; narrow pane (480 px) usability of the editor. Docs: README, MCP README, TODO (remove the arbitrary-polygons item; add follow-ups seen), shapes design "As built", root `pnpm test`, `pnpm typecheck`, clean tree. Commit `docs: custom polygons`. Do not merge or push (the controller does).
