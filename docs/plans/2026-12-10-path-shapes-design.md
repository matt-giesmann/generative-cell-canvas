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
