# SVG path custom shapes: design

Goal: custom shapes made of lines and curves (paste SVG path data), which also gives leaf, heart, cross and drop as starter shapes.

## Decisions (approved)

- Storage: a `polygons` entry (name, fillRule) has EITHER `points` (today) OR `path` (SVG path data). Layers still use `shape: custom` + polygon name. Additive; PRESET_VERSION stays 1; old presets and fingerprints unchanged. The UI calls the list "Custom shapes".
- Own parser for `M L H V C S Q T A Z` (absolute and relative); arcs become cubic curves. Only path data is accepted, never whole SVG files. Limits: path length 4000 characters, at most 512 segments, coordinates within a sane range. A bad path gives an error with a character position.
- Scaling: normalised to the bounding box, aspect kept, into about -1..1 like polygons.
- Starter shapes (leaf, heart, cross, drop) are plain editable path entries.
- Shape select gets optgroups Basic / Shapes / Custom.
- Agent: `addPolygon` / `setPolygon` accept `path` as an alternative to `points`; tool-list budget (199 bytes headroom) means trimming wording elsewhere first; report before/after bytes.

## Engineering constraint found while planning

The renderer builds custom shapes from ONE list of points, and stroke/band offsetting works on it. So a path is FLATTENED to a dense point list (curves sampled adaptively, capped at the polygon point limit of 256) when the scene is built, and the whole polygon pipeline is reused. Consequences: SVG export writes the flattened outline (not native curves); a path with several sub-paths (holes) is refused in this version with a clear message (single contour only). Native curve output and holes are later work.

## Out of scope

Bezier handle editor, importing SVG files, parametric `arc` shape, merging the custom-shape picker into the shape dropdown.

## Testing

Parser (every command, relative/absolute, arc conversion, error positions, limits), flattening (closed contour, point cap, bounding box fit), schema (points XOR path), scene/render/SVG, round trip through Export/Import, web panel, agent op, starter shapes; shipped fingerprints unchanged; real browser (paste a path, preview, draw, export, reload).

## As built

Implemented as designed (parser and flattener in core, `path` XOR `points` in the schema, `path` in the agent's `addPolygon` / `setPolygon`, web panel, starters, grouped select).

Deviations and decisions:
- **Commit order.** After Task 2 (`ac46c3c`) the web package did not typecheck (the new optional `path` made `PolygonState` consumers wrong); it was fixed by the Task 3 commit (`c432b12`). Bisecting between those two will show a web typecheck failure.
- **Select groups.** Basic = polygon, circle, oval; Shapes = star, roundrect, ring (keeps the old option order, so the existing order test is unchanged); Custom = the scene's entries (values stay `polygon:<name>`; the bare `custom` option stays hidden as before). The Custom group is omitted when empty.
- **Points <-> Path.** Points -> Path writes the points as a line-only path (`M x y L ... Z`; it is then fitted to the box like any path). Path -> Points keeps the flattened outline and remembers the path text (component state); Path again restores it only if the points were not edited meanwhile. An invalid draft is kept only in the textarea; the stored path stays the last valid one.
- **Starters** are created with three reducer steps (add, rename to a unique name, set path), no new action.
- Tests changed deliberately: `PolygonsPanel.test.tsx` heading `Polygons` -> `Custom shapes` and the hint text `Add a polygon in the Polygons panel...` -> `Add one in the Custom shapes panel...`. All other labels and aria names are unchanged.

Browser results (Playwright, vite dev on port 5199, 1280 px and 480 px):
- A path with relative commands, a curve and an arc (`m 10,50 c 0,-30 40,-30 40,0 a 20,20 0 0 1 -40,0 z`) parsed, previewed and drew on a layer; per-cell size and rotation formulas worked on it.
- Leaf, Heart, Cross and Drop looked right at sizes from tiny to nearly cell size (8x4 grid, size 0.15 to 0.95), rotated per cell. Leaf is a plain lens shape.
- Errors: `Expected a number, found 'x' at character 11`; two outlines `Only one outline is supported (...)`.
- SVG (polygons, no curves), PNG (valid PNG) and JSON export worked; Export JSON then Import restored all 8 entries unchanged; reload restored the scene (autosave); spotlight and hide still work; no console errors.
- 480 px: the path textarea was squeezed beside its preview; fixed by letting it wrap (`fix(web): let the path textarea wrap under its preview at narrow widths`; a layout fix, not unit-testable in jsdom). The Polygon selector is still narrow there (existing issue, in TODO).
