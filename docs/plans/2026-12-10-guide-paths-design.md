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

## As built

Commits on branch `guide-paths`: geometry (Task 1), presets/scene/pipeline (Task 2), agent and web state (Task 3), Guides panel (Task 4), plus one `fix(web)` commit from the browser check.

- Deviations and notes:
  - The Task 1 commit left core `index.test.ts` (the export list) red; Task 2 fixed it.
  - `get_edit_reference` budget raised to 7,200 bytes (`EDIT_REFERENCE_BUDGET_BYTES`) for the three guide ops; `tools/list` fits its budget (21,061 bytes) after the duplicate op-name list left the `live_apply_edits` description.
  - Help text for `_d` is now "... signed for closed paths; use abs(name_d) for an unsigned distance (negative inside a closed path)".
  - Web: the reducer ignores a path that does not parse (`setGuidePath`), so the panel keeps an invalid draft locally and shows the parse error with its character position. Sliders named like a guide variable are refused in the UI (draft kept, message shown, reverts on blur; the reducer also refuses it); equations use the existing name validation, extended with the same message. Editor context gained `guides` (new token kind `guide`, teal), shared by layer and equation editors through `formulaContextOf`.
  - "Circle guides give round contours on any grid" holds for distance (true geometry, divided by the smaller side), but a circle written with arcs in 0 to 1 coordinates is an ellipse on a picture that is not square (x and y both span 0 to 1). On 40 x 20 the contours are offset ellipses of the 2:1 guide. Kept as designed; listed in TODO.
- Browser check (real browser, own vite on 5199, then a second one on 5197 with VITE_ENABLE_AGENT=0; both stopped):
  - Closed circle on 24 x 24: `fillHue` from `circle_d` is red inside, blue outside, round contours; `abs()` and size fade (`1 - clamp(abs(d)*3,0,1)`) work; open S-curve distance is unsigned; `_t` gives a hue running red to magenta along the path from its start.
  - `rotation = scurve_a` with an oval of aspect 4 lines the cells up with the flow, so `rotation` is in radians, clockwise on screen: the doc text was right and unchanged. (An oval with aspect below 1 is tall at rotation 0, so it looks perpendicular to the flow: not a bug.)
  - 40 x 20 square grid: guide stretched to 2:1 as above; flat-top hex 30 x 26: round contours.
  - Errors: `... found 'o' at character 17`, `... found the end of the path at character 22`; slider or equation named `river_d` / `river_t`: "Guide 'river' already supplies a variable named ...".
  - Autocomplete `riv` lists river_a, river_d, river_t (detail "guide") with help; hover text shows the same help.
  - Rename `river` to `stream` rewrote the layer formulas and the equation; hide and spotlight work with guide formulas; Export JSON has `guides`, import restores them, a reload restores them from the autosaved draft.
  - 480 px wide: no page overflow; the heading row of the panel clipped the Add button, fixed by wrapping (`fix(web): guides heading row wraps in a narrow pane`).
  - Production aspects (agent flag off): no Agent panel, the Guides panel works the same.
  - Timing (core `evaluateScene`, 100 x 100, best of 5, Node): no guides 1 layer 4.1 ms; 2 guides used by 1 layer 15.9 ms; 3 layers using both guides 29.1 ms; 3 layers using one guide (the other unused, not computed) 22.7 ms. The guide field is computed once and shared across layers.
