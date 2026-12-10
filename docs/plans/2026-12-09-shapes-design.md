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
