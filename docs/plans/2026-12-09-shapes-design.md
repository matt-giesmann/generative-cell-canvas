# More shapes and custom polygons: design

Date: 2026-12-09. Status: approved in conversation. Phase A (parametric shapes) has a plan
(`2026-12-09-shapes-phase-a.md`); Phase B (custom polygons) gets its own plan after Phase A merges.

## Decisions (user, 2026-12-09)

- Scope: oval, star, rounded rectangle, ring, and arbitrary polygons.
- Custom polygons are fixed points drawn in a point editor (not formula-driven vertices).
- Two phases, each its own branch and merge: A parametric shapes, B custom polygons.

## Phase A: parametric shapes

- New shapes: `oval`, `star`, `roundrect`, `ring` (registry names). Each is centered in its cell at `size` (diameter of
  the circumscribed circle, as today), turned by `rotation`, filled and stroked like polygon and circle.
- New layer properties, each driven by a formula and shown in the editor only when the selected shape uses it:
  `aspect` (width / height, 0.1 to 10, default 1; oval, roundrect: the longer side equals `size`),
  `innerRatio` (inner radius / outer radius, 0.05 to 0.95, default 0.5; star, ring),
  `corner` (corner radius as a fraction of the shorter half-side, 0 to 1, default 0.25; roundrect).
  `sides` also gives the number of star points (3 to 64, same rule as polygon sides).
- `ShapeDef` gains `properties: readonly string[]` (the shape-specific ones: `sides`, `aspect`, `innerRatio`,
  `corner`) replacing `usesSides` (keep `usesSides` derived for compatibility). The shape picker, the formula
  reference, `gcc-canvas list shapes`, MCP descriptions and the web property groups all read it.
- Rendering (core): `planShape` returns a geometry kind per shape; Canvas 2D draws oval (ellipse), roundrect,
  star (alternating outer/inner vertices) and ring (two circles, even-odd fill so the hole is transparent). Stroke:
  `strokeAlign` offsets the outline exactly where an analytic offset exists (oval approximated by offsetting both
  radii, roundrect by offsetting size and corner, star by offsetting along the edge normals with the miter
  limited, ring by moving both radii); any approximation is documented in the shape's description and in the
  design "As built". The SVG writer and the SVG size estimate (`svgRisk`) cover every shape.
- Preset format: additive. Shape names are validated against the registry; new properties are formula keys (already
  an open record validated against the property list). `PRESET_VERSION` stays 1, shipped presets and their
  fingerprint tests are unchanged; a preset using a new shape does not open in an older build.
- Web: the layer editor groups ("Shape" group) show only the properties the selected shape uses; formulas for
  properties a shape does not use are kept in the layer (so switching shape back loses nothing) but hidden.
- Agent/CLI/MCP: shape names and descriptions come from the registry; tests that pin shape lists are updated.

## Phase B: custom polygons (outline; detailed plan later)

- Preset-level `polygons: [{ name, points: [[x, y], ...], fillRule?: "nonzero" | "evenodd" }]` (at most 16 polygons,
  3 to 256 points, finite coordinates; origin at the cell centre, authored in a -1..1 square; scaled so the farthest
  point lies on the circumscribed radius). A layer uses it with `shape: "custom"` and `polygon: "<name>"`.
- Polygons panel in Gen config after Equations: point canvas editor (click add, drag move, Delete/double-click remove,
  snap-to-grid toggle), numeric table, paste an SVG `points` string, templates (triangle, star, hexagon), center and
  normalize buttons. Renaming a polygon updates the layers that use it (reducer action, like equations).
- Core: schema, `planShape` custom kind, Canvas and SVG output, svgRisk; web state, Log diff; agent ops `addPolygon`,
  `setPolygon`, `removePolygon` and `setShape` to `custom` (+ `polygon`); docs.

## Out of scope

Formula-driven vertices, heart/leaf/other shapes, animation, per-cell polygon choice.

## Testing

Phase A: registry tests; geometry/path tests per shape (vertex counts, bounding boxes, ring even-odd, aspect, corner
extremes 0 and 1, tiny `size`, non-finite properties fall back to defaults); stroke alignment numeric checks; SVG output
parses and matches the Canvas geometry; svgRisk estimates; pinned shape lists in cli/mcp/web tests; the shipped
fingerprint tests unchanged; web editor shows the right properties per shape; real-browser check of every shape on square
and hex grids, with fill, stroke and each strokeAlign value, plus an SVG export opened in the browser.

## As built (Phase A)

Built on branch `shapes` (registry, geometry and drawing, SVG, CLI/MCP/node, web editor), then checked in a real browser
(Playwright against `vite`, plus `gcc render` PNG and SVG of the same scenes).

**Stroke per shape** (`strokeAlign` 0 = inward, 0.5 = centered, 1 = outward; the stroke path is the outline offset by
`w * (align - 0.5)`):

- polygon, circle, roundrect, ring: exact. Roundrect moves its sides by the offset and its corner radius becomes
  `max(cr + d, 0)`; a ring moves the outer radius by d and the hole radius by -d, so the stroke follows both circles
  (at align 0 on a thick stroke the whole ring is covered, at align 1 the hole closes up). In the browser all three
  look uniform with square, centered and rounded outward strokes, and fill and stroke meet without gaps.
- star: exact on the edges, offset along the edge normals, each vertex the miter of its neighbours. The corners stay
  sharp (they are not rounded as a true outward offset would be), and an outward tip is moved by at most 10 d. With
  `strokeAlign` 1 on a thick stroke the tips become long spikes (visible in the browser, as expected; it is the
  miter rule). With align 0 on a thick stroke the stroke eats the whole star and only a tiny star of fill is left.
- oval: an approximation. Both radii are offset by d, which is exact only for a circle; for other aspects the true
  offset of an ellipse is not an ellipse and the band is a little thinner or thicker than the stroke width along the
  outline. At aspect 0.3 to 2.8 and a stroke of 0.05 to 0.12 of the cell it looked uniform in the browser.

SVG output uses `ellipse`, `rect` with `rx/ry` plus a rotate transform, `polygon` and a two-circle `path` with
`fill-rule="evenodd"`; the SVG and the PNG of the same scene look the same on square and hex grids (compared by eye,
including overlaps where a later layer's translucent fill covers a neighbour's stroke).

**Decision: `evaluateScene` `omit`.** To keep every shipped preset's fingerprint unchanged, `evaluateScene` takes an
`omit` list and each layer is evaluated without the shape properties its shape does not use (`unusedShapeProperties`).
Consequence: a layer's records (what the pipeline returns, the Log/agent views, error reports) carry only its own
shape-specific properties. A formula for another shape's property is kept in the layer and is not evaluated, so it cannot
show up as a runtime error or change the picture; the editor reports a compile
error in a hidden property in a note under the layer (`Show unused properties` reveals it).

**Tests** (root `pnpm test`, all green): core 426, bridge 105, node 73, cli 80, web 846, mcp 271 (3 skipped).

**Findings**

- Bug found only in the browser: a rounded rectangle with `corner > 0` started its path at the right edge instead of
  where the first corner arc starts, so `closePath` cut a diagonal across the top-right corner (a spike and a missing
  corner on the canvas, in the PNG and in a node render; the SVG used `rect rx` and was right). The unit test pinned
  the wrong start point from the mock context, which is why it passed. Fixed in `fix(core): rounded rectangle path ...`
  and the test now pins the start at the first arc.
- Where shapes overlap neighbours (large `size` with an outward stroke, hex cells) a later layer's translucent fill
  tints an earlier layer's white stroke; this is correct layering, not an artefact.
- The `tools/list` reply of the MCP server is at about 27,080 of 27,100 bytes; see the TODO follow-up.
- Unchanged by design: `PRESET_VERSION` 1, shipped presets and their fingerprints.
