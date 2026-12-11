# Guide paths: design

Goal: draw named curves in the picture that cell formulas can measure themselves against (distance, position along, direction).

## Decisions (approved)

- Preset: optional additive `guides` list of `{ name, path }` (PRESET_VERSION stays 1). `path` is SVG path data in picture coordinates, 0 to 1 across, y down (like `u`, `v`). Name rules as sliders and equations, unique across all three; a slider or equation whose name collides with a generated variable is refused with a clear message. Limits: 8 guides, 4000 characters each, 512 segments, 16 sub-paths.
- Parsing reuses the path parser; a flattener variant keeps 0..1 coordinates (no unit-box normalising) and allows open paths and several sub-paths. A sub-path ending in `Z` is closed.
- Per-cell variables for guide `river`:
  - `river_d`: distance to the nearest point on the path, measured in true geometry and divided by the smaller side of the picture (so circle guides give round contours on any grid). Signed for closed paths (negative inside, positive outside, even-odd across closed sub-paths); unsigned if the guide has no closed sub-path.
  - `river_t`: position along the path at the nearest point, 0 to 1 by arc length across the whole guide.
  - `river_a`: path direction at the nearest point, radians, same convention as `theta` (y down, clockwise on screen).
- Variable help text: "signed for closed paths; use abs(river_d) for an unsigned distance".
- Computation: brute force over flattened segments, once per cell per frame, shared across layers through the equation cache; guides whose variables no formula or equation mentions are not computed.
- Web UI v1: Guides panel in Gen config: name, path text box, parse error with character position, preview drawn in a frame with the grid's aspect ratio, starters (diagonal, S-curve, circle, wave). Drawing on the canvas is a follow-up.
- Agent: `addGuide`, `setGuide`, `removeGuide` using the on-demand edit reference (names in the list, usage from the schemas; add notes to `OP_NOTES` for cross-field rules); drop the duplicate op-name list from the `live_apply_edits` description if the 1,200-character cap needs it.

## Out of scope

Drawing on the canvas, per-point editing, animated guides.

## Testing

Parser variant (open/closed, multiple sub-paths, relative, arcs); distance/sign on a line, circle, square, two sub-paths; `_t` monotonic; `_a` for a straight line; aspect-correct distance on a non-square grid and hex grid; end-to-end formula using `river_d`; name collision errors; unused guide not computed; shipped fingerprints unchanged; web panel; agent ops; real browser.
