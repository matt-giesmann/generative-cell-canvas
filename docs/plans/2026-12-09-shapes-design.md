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

## Phase B: custom polygons (detailed)

Decisions made while planning (user approved scope 2026-12-09: fixed points drawn in a point editor):

- **Data.** Preset-level `polygons: [{ name, points: [[x, y], ...], fillRule?: "nonzero" | "evenodd" }]`, at most
  `PRESET_LIMITS.polygons` = 16, each with 3 to `PRESET_LIMITS.polygonPoints` = 256 points; coordinates finite numbers in
  [-4, 4] (authored in the -1..1 square, origin at the cell centre, y down like the canvas). Names: trimmed, 1 to 40
  characters, unique (case-sensitive), any text (not identifiers: they are labels like layer names). `fillRule` defaults
  to `nonzero` and is omitted when default. Optional list, so old presets load and `PRESET_VERSION` stays 1.
- **Use.** A layer draws one with `shape: "custom"` and `polygon: "<name>"` (new optional layer key, required when the
  shape is `custom`, ignored otherwise). A missing or unknown polygon name is a scene error naming the layer
  ("layer 2: unknown polygon 'Foo'").
- **Geometry.** The polygon is scaled uniformly so its farthest point from the origin lies on the circumscribed radius
  R = size * unit / 2 (the same `size` meaning as every shape), then rotated by `rotation`. Authored coordinates are
  used as given otherwise (no re-centering; the Polygons panel has Center and Normalize buttons). `sides`, `aspect`,
  `innerRatio`, `corner` do not apply to `custom`.
- **Stroke.** The same edge-normal offsetting with miter limit as the star (`offsetPolygon`), so strokeAlign 0, 0.5, 1 work;
  for concave polygons and large offsets the offset outline can self-intersect (documented, like the star's tips).
- **SVG/Canvas.** Canvas `fill(rule)`, SVG `<polygon fill-rule>`; `svgRisk` counts the real point count.
- **Panel.** A Polygons panel in Gen config after Equations: a list/select of polygons with Add, Remove, Rename;
  fill rule select; a point canvas editor (SVG element, ~240 px square, grid and axes, snap-to-grid toggle (0.1);
  click on empty space adds a point after the nearest edge, drag moves, Delete key or double-click removes the point
  (not below 3), arrow keys nudge the focused point); a numeric table of the same points (x, y fields); a text box to
  paste an SVG `points` string ("x,y x,y ..." or "x y x y"; scaled to fit -1..1 if the extent is larger) with an
  Apply button and an inline error; template buttons (Triangle, Square, Star, Hexagon); Center and Normalize buttons.
  Every edit is a reducer action (one revision per committed gesture: dragging dispatches while moving but the Log tab
  coalesces it like typing).
- **Layer editor.** The Shape select lists the built-in shapes then one option per polygon ("Custom: Name"); picking one
  sets `shape: "custom"` and `polygon: name`. Renaming a polygon rewrites the layers that use it in one action
  (like equations); deleting a used polygon leaves those layers with the unknown-polygon error.
- **Agent.** Ops `addPolygon { name, points, fillRule? }`, `setPolygon { name, newName?, points?, fillRule? }`
  (newName rewrites layer references), `removePolygon { name }`, and `setShape` with an optional `polygon`
  (required when shape is custom). 18 ops in all. The MCP tools/list size budget is exhausted, so the first task of
  the agent part restructures the tool descriptions to free space before adding anything.
- **Log tab.** `Polygon Star: points changed (5 -> 6)`, `Polygon Star added/removed/renamed`, `Layer 2 · polygon: A -> B`.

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

## As built (Phase B)

Custom polygons shipped as designed: preset-level `polygons`, layer `shape: "custom"` plus `polygon`, the Polygons panel
after Equations, the `Custom: Name` choice in the layer's Shape select, the three agent operations and `setShape` with
a `polygon`, the Log lines, the CLI and node renderers, and SVG output with `fill-rule`. `PRESET_VERSION` stays 1 and
the shipped presets and their fingerprints are unchanged (a preset without polygons exports without the key).

**Deviations from the plan above**

- `removePolygon` from the agent is refused while a layer still draws the polygon (change those layers' shape first,
  in the same batch). The web UI allows removing a used polygon: the layers keep the name, show `Custom: Name (missing)`
  and the frame reports `Layer N: unknown polygon 'Name'`; adding a polygon with exactly that name restores them.
- `addLayer` refuses `custom`: the agent adds the layer and then calls `setShape` with `shape: "custom"` and `polygon`.
- The MCP `tools/list` restructuring (commit `ea4bc18`, before the polygon operations) moved repeated text out of the
  descriptions and into `get_formula_reference` and the server instructions. After the three operations the reply is
  about 25.6 of the 26 KB budget (the test budget dropped from 27,100 to 26,000); see the TODO.
- Stroke limits: the stroke uses the star's edge-normal offset with a miter, so `strokeAlign` 0 and 0.5 are exact on
  a simple polygon, while a concave polygon, a self-crossing one (a pentagram) or a large outward offset can make the
  offset outline cross itself (spikes at an outward 1 on a thick stroke). No attempt is made to clean that up; the
  fill is never affected.
- Point editor details: the editor view is -1.25 to 1.25 (points can be dragged to the edge, coordinates are allowed to
  +-4 in the table and in presets); the paste box accepts `x,y x,y` and `x y x y` and scales a drawing larger than -1..1
  to fit; the table commits when the field is left and shows the message for an invalid or out-of-range value.
- Renaming a polygon is one Log entry (`Polygon A -> B`); the layers' `polygon` change is deliberately not logged
  a second time.

**Tests** (root `pnpm test`, all green): core 459, bridge 118, node 79, cli 80, web 958, mcp 269 (3 skipped);
`pnpm typecheck` green.

**Findings from the real-browser check** (Playwright, own dev server)

- Bug 1: double-clicking a point did not remove it. The editor captures the pointer on press, so Chromium sends the
  click and double-click to the svg and not to the handle, while the handler looked at the event target (the unit
  test fired the event on the handle, so it passed). Fixed by finding the point under the pointer by position when
  the target is not a handle, with a test that fires the event on the svg (`fix(web): double-click removed no point ...`).
- Bug 2: a polygon name of 40 characters made the layer's Shape select (`Custom: <name>`) wider than a narrow options
  pane and forced a horizontal scroll of the whole pane. Fixed with `min-w-0 max-w-full` on the select.
- Everything else worked: dragging with the pointer leaving the svg (capture keeps it going and clamps at +-1.25),
  insert on empty space after the nearest edge, Tab and arrow-key nudges (0.02, Shift 0.1), Delete, the limit of 3 and of
  256 points with their messages, snap to 0.1, the numeric table (valid, invalid and out of range), paste in both
  formats (`10,10 50,10 30,50` was fitted to -1..1), templates, Center and Normalize (checked by hand), a pentagram
  with `nonzero` (solid) and `evenodd` (hollow middle) agreeing between the canvas and the editor preview, a concave
  arrow, strokeAlign 0, 0.5 and 1 on a square and a hex grid, rename (one Log entry, layers follow), deleting a used
  polygon (marked layer, `(missing)`, frame error; re-adding the name recovers), Export JSON and import round trip
  (byte identical), `pnpm gcc render` of the exported preset to PNG and SVG (both match the canvas), a shipped preset
  loading unchanged.
- Layout at 480 px: the pane is about 195 px wide because the preview keeps 280 px; the editor shrinks to 160 px and
  the table's y column needs a horizontal scroll (a pre-existing limit of the layout; see the TODO).
- Not verified: touch input on a real device (the editor sets `touch-action: none`), and the SVG in a browser other
  than Chromium.

