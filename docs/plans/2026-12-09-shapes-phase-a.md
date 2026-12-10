# Shapes Phase A (oval, star, roundrect, ring) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Four new parametric shapes with new formula-driven properties, in Canvas, SVG, CLI, MCP, agent ops and the web editor.

**Architecture:** `ShapeDef.properties` declares each shape's own properties; core geometry plans and draws each shape; SVG writer and size estimate follow; the web layer editor shows only relevant properties. Design: `docs/plans/2026-12-09-shapes-design.md` (read first, Phase A section).

**Tech Stack:** TypeScript, zod, Canvas 2D (`@napi-rs/canvas` in node), React 19, Vitest. Node 22.12+. Run tests as `pnpm exec vitest run <files> < /dev/null` inside the package, checking the exit status directly (never pipe test output before `&&`). Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

Baseline: branch `shapes`, `pnpm test` green (core 369, bridge 105, node 67, cli 76, mcp 270+3 skipped, web 837), clean tree. Shipped-preset fingerprint tests must stay unchanged.

---

### Task 1: Registry: properties and shapes

Files: `packages/core/src/registry/shapes.ts`, `properties.ts` (+ tests), `packages/core/src/pipeline.ts` (property defaults come from the registry; check), anything that lists properties (`formula/names.ts` reserved names, MCP/CLI reference code) so the new property names are known everywhere.
Add properties `aspect`, `innerRatio`, `corner` (ranges and defaults per the design; units and descriptions written like the existing ones, and `sides` description updated: polygon sides or star points); `ShapeDef.properties`; shapes `oval`, `star`, `roundrect`, `ring` with descriptions (what each property does for that shape). Keep `usesSides` derived. Make sure new property names cannot be used as slider/equation names (reserved set) and do not break existing presets that already use these words as slider names (check shipped presets; if a conflict exists, report it instead of renaming). TDD. Commit `feat(core): shape registry with per-shape properties and four new shapes`.

### Task 2: Geometry and Canvas rendering

Files: `packages/core/src/render/geometry.ts`, `scene.ts` (+ tests), `render/*` helpers.
`planShape` (and the Geometry type) for oval, star, roundrect, ring, including fill/stroke geometry for `strokeAlign` 0, 0.5, 1 per the design; draw functions in `scene.ts` (ellipse, roundRect or manual path, star path, ring with even-odd). Clamp and fall back like existing properties (non-finite -> default; aspect, innerRatio, corner clamped to their ranges). Tests: bounding boxes, vertex counts, ring hole, aspect orientation (longer side = size), corner 0 equals a rectangle and corner 1 a stadium/circle, `sides` for stars, rotation, stroke offsets numeric checks, tiny and zero `size`, existing polygon/circle behaviour unchanged (existing tests untouched). Also a node-canvas render test per shape (non-empty, expected pixels at center/outside). Commit `feat(core): geometry and canvas drawing for oval, star, roundrect and ring`.

### Task 3: SVG writer and size estimate

Files: `packages/core/src/export/*` (SVG writer, `svgRisk.ts`) (+ tests).
SVG output for every shape matching the Canvas geometry (ellipse, rect rx, polygon points for star, path with evenodd for ring), stroke alignment handled the same way as polygon/circle today; `svgRisk` byte estimates per shape; tests (output parses, element types, attribute values for a known cell, risk estimate grows with cells). Commit `feat(core): SVG export and size estimate for the new shapes`.

### Task 4: Integration across packages

Files: `packages/node` (render paths), `packages/cli` (list shapes/properties output, tests that pin lists), `packages/mcp` (guide/reference text, tool descriptions with the shape list, pinned tests, size budget), `packages/bridge` if shape names are enumerated, `packages/web` pinned lists.
Make `gcc-canvas list shapes|properties`, `get_formula_reference`, tool descriptions and tests reflect the new shapes and properties; a preset using each new shape validates and renders through CLI (add one CLI/node test that renders each shape to PNG and SVG). If the MCP tools/list size budget (27,000 bytes, ~54 bytes headroom) is exceeded, raise it only as far as needed and say by how much. Commit `feat: new shapes in the CLI, MCP and node renderer`.

### Task 5: Web editor

Files: `packages/web/src/components/LayerEditor.tsx` (+ tests), `editor/*` (property completion/hover if they list properties), `state/*` only if shape lists are pinned.
The "Shape" group (and properties generally) shows only properties the selected shape uses (`ShapeDef.properties` plus the common ones); hidden properties keep their formulas; the shape select shows each shape's description as a tooltip as today; completion/hover know the new properties. Tests: switching shape shows/hides properties, formulas preserved across a shape switch, new properties editable and evaluated (a layer with `shape: oval` and `aspect` formula renders a different bounding box in the frame). Commit `feat(web): layer editor shows each shape's own properties`.

### Task 6: Real-browser check, docs, merge point

Playwright (own server on 5199 with `--bypass-lock`; never kill processes you did not start): every shape on a square and a hex grid, fill + stroke with strokeAlign 0, 0.5, 1, rotation, aspect/innerRatio/corner driven by a formula (e.g. varying with `u`), switching shapes keeps formulas, SVG export of a scene with all shapes opened in the browser matches the canvas visually, `gcc-canvas render` of a preset using each shape (PNG + SVG) looks right (open the PNG via the browser). Docs: README (shapes list and the new properties), MCP README if shape lists appear, TODO (remove the shapes item for oval/other shapes; keep arbitrary polygons item pointing at Phase B), design doc "As built" (stroke approximations, counts, findings). Root `pnpm test`, `pnpm typecheck`, clean tree. Commit `docs: new shapes`. Do not merge or push (the controller does).
