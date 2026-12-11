# Generative Cell Canvas

Draw generative art from formulas. A canvas is a grid of cells (square or hexagonal); every cell is drawn with one or
more layers (a polygon, circle, oval, star, rounded rectangle, ring, or a custom shape you draw or paste as SVG path data), and every property of a layer (size, rotation, fill and stroke colour, number of
sides, and so on) is a formula that can use the cell's position, a seed, noise, and your own sliders. Change a formula
and the image redraws. Export as PNG (any size, e.g. 4K) or SVG.

It is a personal tool. There are three ways to use it, all built on one headless core:

| Part | Package | What it is |
|---|---|---|
| Web app | `packages/web` | React editor: formulas, layers, sliders, presets, export. |
| CLI | `packages/cli` | `gcc-canvas`: render presets to PNG or SVG, validate them. |
| MCP server | `packages/mcp` | `gcc-canvas-mcp`: lets a chat agent (Claude Code) write, check and render presets, and edit the scene live in your browser tab. |

Library packages: `packages/core` (grid, formulas, rendering, presets; no DOM), `packages/node` (PNG rendering in
Node), `packages/bridge` (the protocol between the MCP server and the web app).

## Setup

You need **Node 22.12 or newer** and **pnpm 12** (the repo pins `pnpm@12.26.0`; with Node's Corepack, `corepack enable`
is enough).

```
git clone https://github.com/matt-giesmann/generative-cell-canvas.git
cd generative-cell-canvas
pnpm install
```

`.npmrc` points at the public npm registry on purpose.

Check that everything works:

```
pnpm typecheck
pnpm test
```

## Use the web app

```
pnpm dev
```

Open http://localhost:5173. The app starts with a preset.

The options pane on the right has four tabs (switch with the mouse, or Left/Right/Home/End on the focused tab strip).
The tab strip stays in view while the panel below it scrolls; every panel keeps its state when you switch tabs, and the
status bar under the picture shows formula errors on every tab.

**Setup**
- **Agent link** (only when the agent is enabled, see below): paste the link from an agent and press Connect.
- **Presets**: Save and Load keep presets in your browser; pick a shipped preset to start from a working example.
- **Grid** and **Background**: grid kind (square or hex), columns and rows, seed, background colour. There is no per-side
  limit below 10,000; the real limit in the editor and over the agent link is **cells x layers at most 1,500,000** (chosen from browser
  measurements of time and memory, see `docs/plans/2026-12-10-grid-limits-design.md`), refused with a message that gives
  the numbers. The preset format and the CLI allow up to 4,000,000 (the CLI defaults to 2,500,000). Above 10,000
  cell-layers a "Large scene" note under the grid inputs and in the status bar warns that drawing may be slow, with an
  estimate from the last large picture; the agent gets the same warning in the scene's frame info. The preview is drawn in a
  worker, so the page stays responsive while a large grid computes.
- **Scene**: the scene as JSON.

**Gen config**
- **Layers** (one row above the editor): a dropdown picks the layer (`1. Layer 1 (polygon)`; a warning mark shows a
  layer with a formula error) with a count such as `2 / 5` beside it, and icon buttons add, remove, and move the
  layer up or down (hover for the name). Two more icon buttons are **Hide layer** (an eye: a hidden layer keeps its
  formulas but is not drawn anywhere, and is saved in presets and Export JSON; the dropdown shows `⊘ hidden`) and
  **Spotlight layer** (a star: while any layer is spotlighted the canvas shows only those layers, even hidden ones, with a
  `Spotlight: layer 2` banner and a **Clear spotlight** button above the picture; the spotlight is a view aid only: it is
  never saved, exported, logged or sent to the agent, and a reload clears it). Each layer has a shape and a formula per property; later
  layers draw on top. The **Layer name** field (first in the editor, up to 40 characters, empty = `Layer N`) names a
  layer; names are saved in presets, Export JSON and the Log tab, and never change the picture.
- **Shapes**: `polygon`, `circle`, `oval`, `star`, `roundrect` and `ring`, each centered in its cell at `size` and turned by
  `rotation`. Besides the common properties, a shape has its own: `sides` (polygon, star points), `aspect` (oval,
  roundrect: width / height, 0.1 to 10), `innerRatio` (star, ring: inner / outer radius, 0.05 to 0.95) and `corner`
  (roundrect: corner radius, 0 to 1 of the shorter half-side). The editor shows only the properties of the selected
  shape; a formula for a property the shape does not use is kept, so switching shape back loses nothing (**Show unused
  properties** reveals them). `pnpm gcc list shapes` prints them.
  A seventh shape, **custom**, draws a shape you made in the Custom shapes panel (below): pick `Custom: <name>` in the
  layer's Shape select. It is scaled so its farthest point lies on the circumscribed radius (`size`), turned by
  `rotation`, filled by the polygon's fill rule and stroked like the star (`strokeAlign` offsets the edges with a
  miter, exact on simple outlines; on a concave polygon or with a large offset the stroke can cross itself).
- **Formulas**: type an expression such as `0.8 + 0.2 * sin(u * 6)`. The editor completes names and underlines errors.
  Variables: `x`, `y` (column and row), `u`, `v` (0 to 1 across and down), `r` (distance from the centre), `theta`
  (angle), plus `q`, `s` on hex grids. Functions include `sin`, `cos`, `abs`, `floor`, `mod`, `noise(a, b)`,
  `mix(a, b, k)`, `clamp` and `smoothstep`. `pnpm gcc list functions` (after building the CLI) prints the full list.
  Random fields, all returning 0 to 1 and identical in the browser, the CLI and SVG export:
  `rand(a, b [, seed])` (uniform white noise per integer point), `gauss(a, b [, seed])` (bell-curve random),
  `perlin(a, b [, seed])` (smooth gradient noise), `fbm(a, b, octaves [, seed])` (fractal perlin),
  `ridged(a, b, octaves [, seed])` (sharp crests) and `worley(a, b [, seed])` (cellular, distance to the nearest
  feature point). Octaves are 1 to 8. The optional last argument is a seed for that one call, mixed with the preset
  seed, so two fields in one formula can differ. To change the distribution everywhere in one line, put it in an
  equation (see Equations): `field = fbm(u * 6, v * 6, 4)`, use `field` in your layer formulas, and later swap the
  equation to `worley(u * 6, v * 6)` or `rand(x, y)`. Whole-number inputs such as `fbm(x * 4, y * 4, 4)` work too: the
  gradient functions shift their input by a fixed fraction so they do not sit on flat lattice points.
- **Sliders**: add named sliders (name, value, min, max, step) and use the name in any formula.
- **Equations**: name a formula once and use the name in any layer formula or in other equations (up to 32). Add one in
  the Equations panel (after Sliders), type its formula, for example `wave` = `noise(u * 4, v * 4)`, then write
  `0.3 + 0.5 * wave` in a layer's `size` and `wave * 360` in its `fillHue`. The equation is computed once per cell
  for the whole scene (every layer reads the same values), and each row shows where it is used (`Used in: layer 1 size, layer 1 fillHue`) or `Unused`. Names
  follow the slider rules and must be unique across sliders and equations. Edit the name and press Enter (or leave
  the field) to rename: every use in layer formulas and other equations is rewritten in one step; Escape cancels, and
  an invalid or duplicate name shows a message and changes nothing. A circular reference is an error on the row and in
  the status bar. Removing an equation that is still used makes its uses report an unknown variable. Equations are
  saved in presets, Export JSON and Scene JSON; loading a preset replaces them.
- **Custom shapes** (the panel was called Polygons): draw your own shape once and use it in any layer (the panel is after Equations; up to 16 polygons,
  3 to 256 points each, names up to 40 characters). **Add polygon** makes a triangle; the name field renames it (layers
  that use it follow, one Log entry) and **Remove** deletes it. The point editor is a square from -1 to 1 around the cell
  centre (y points down, as on the canvas): drag a point to move it (the drag keeps working when the pointer leaves
  the editor), click empty space to insert a point after the nearest edge, press Delete or double-click a point to
  remove it (never below 3), and Tab to a point and use the arrow keys to nudge it (Shift for bigger steps). **Snap to
  grid** rounds to 0.1. The **fill rule** (`nonzero` or `evenodd`) decides how a self-crossing outline is filled (a
  pentagram has a solid or a hollow middle); the editor preview and the canvas use the same rule. Below the editor:
  template buttons (Triangle, Square, Star, Hexagon), **Center** (move the bounding box to the origin) and
  **Normalize** (scale so the farthest point is at radius 1), a **Paste SVG points** box (`10,10 50,10 30,50` or
  `10 10 50 10 30 50`; a drawing larger than the editor is scaled to fit) and a table of the points (x, y; a value
  outside -4 to 4 or that is not a number is refused and the old value comes back; **Add point** and the remove
  buttons work as in the editor). A layer that names a polygon that no longer exists shows `Custom: Name (missing)` and the
  picture reports `Layer 2: unknown polygon 'Name'`: add a polygon with exactly that name again, or pick another
  shape. Polygons are saved in presets, Export JSON, Scene JSON and the CLI/MCP renders; a preset without polygons is
  unchanged.
  - **Path mode**: each entry has a **Points | Path** switch. In Path mode the shape is SVG path data (the `d`
    attribute of an SVG path, as copied from an SVG editor): `M L H V C S Q T A Z`, absolute or relative, arcs included.
    A small preview shows the outline and a bad path shows the error with the character position (the last good
    path keeps drawing). Only one closed outline is supported (no holes or several sub-paths), at most 4000
    characters and 512 segments. The path is fitted to the cell (longer side from -1 to 1, aspect kept) and drawn as a
    flattened outline of at most 256 points, so **SVG export writes that flattened outline**, not native curves.
    Switching Path to Points keeps the flattened points; switching back restores your path text if the points are
    untouched, otherwise it writes the points as a line-only path.
  - **Starter shapes** (menu above the panel): Leaf, Heart, Cross and Drop add ordinary editable path entries (named
    `Heart`, `Heart 2`, ...).
- **Guides** (panel after Custom shapes; up to 8): a guide is a named curve in the picture that formulas can measure
  themselves against. Its path is SVG path data (`M L H V C S Q T A Z`, open or closed, several sub-paths allowed, at most
  4000 characters, 512 segments and 16 sub-paths) in **picture coordinates from 0 to 1 across, y down** (the same as
  `u` and `v`, so a guide keeps its place at any grid size or export size). A guide named `river` gives every formula three
  variables, listed with help in the editor's autocomplete and hover:
  - `river_d`: distance from the cell centre to the nearest point of the path, as a fraction of the picture's smaller
    side (true geometry, so a picture that is not square is not distorted). It is **signed for closed paths** (a
    sub-path ending in `Z`: negative inside, positive outside) and unsigned for open ones; **use `abs(river_d)` for an
    unsigned distance** from a closed shape. Example: `size` = `0.9 * (1 - clamp(abs(river_d) * 3, 0, 1))` fades cells with
    distance from the line.
  - `river_t`: position along the path at the nearest point, 0 at the start to 1 at the end (by length): a hue or
    gradient that follows the curve, e.g. `fillHue` = `river_t * 300`.
  - `river_a`: direction of the path at the nearest point in radians, 0 pointing right and growing clockwise on screen,
    the same units as `theta` and `rotation`: `rotation` = `river_a` turns cells to follow the flow.
  The panel shows each guide's name (rules as sliders and equations, unique across all three; renaming rewrites its
  uses in formulas and equations; a slider or equation named like `river_d` is refused with a message), the path text
  box (a bad path shows the error with the character position and the last good path keeps drawing), and a preview in
  a frame with the grid's aspect ratio (start dot green, end dot red; a closed path is filled faintly) with a line
  saying whether the distance is signed. **Starter guides**: diagonal, S-curve, circle (closed) and wave. A guide
  that no formula mentions costs nothing; one that is used is computed once per cell and shared by all layers. Guides
  are saved in presets, Export JSON and Scene JSON; a preset without guides is unchanged. Drawing on the canvas is not
  built yet.
  - The layer **Shape** dropdown is grouped Basic (polygon, circle, oval), Shapes (star, roundrect, ring) and Custom.

**Export**
- **Export image**: PNG at a chosen size (transparent background optional) or SVG (large grids are refused for SVG).
- **Export JSON** / import give you the preset as a file.

**Log**
- A list of what changed in the scene, newest first: the time, who made the change (You, Agent, Preset or import,
  Undo), a one-line summary and, when you expand it, each field's before and after. A run of edits to the scene is one
  entry once it has been still for a second, so typing a formula gives one entry, not one per key. If the settled
  formulas do not compile, the entry shows the error. **Clear** empties the list. The log lives in the page only: a
  reload clears it, and it keeps at most 200 entries.

**Render bar** (above the picture, left pane):
- **Preview** sets how the picture is drawn: **Fit** (default) stretches the 600 px render to the pane, **Sharp**
  redraws at the pane's width (times the screen's pixel ratio) a moment after you stop resizing, **Fixed** keeps it
  600 px wide. The choice is remembered in your browser.
- **Rendering runs in a web worker** where the browser supports it (a `Worker` and a 2D `OffscreenCanvas`), so a large
  grid with a costly formula no longer freezes the page while it recomputes. Elsewhere, or if the worker fails, the
  picture is computed on the main thread as before. Export PNG/SVG always compute on the main thread.
- The **agent badge** appears here while an agent is connected.

**Agent flag.** The agent link (panel, badge, and the `#bridge=...` link handling) is on in `pnpm dev` and off in
production builds. Build with `VITE_ENABLE_AGENT=1` to include it (`VITE_ENABLE_AGENT=0` turns it off in dev). When it
is off, no connection to a local MCP server is ever made and a `#bridge=` link in the address is left alone.

- Your work is autosaved in the browser as a draft.

## Use the CLI

```
pnpm --filter @gcc/cli build
pnpm gcc render --preset noise-field -o noise.png
pnpm gcc render my.json -o my.svg
pnpm gcc validate my.json
pnpm gcc list presets
pnpm gcc list functions
```

Options such as `--width`, `--transparent` and `--seed`, batch rendering and pipes are in
[packages/cli/README.md](packages/cli/README.md).

## Use it from a chat agent (MCP)

```
pnpm --filter @gcc/mcp build
claude mcp add gcc-canvas --scope user -e GCC_PRESET_DIR=<folder for saved presets> -- node <repo>/packages/mcp/dist/mcp.js
```

The agent can validate and render presets, read the formula reference, and save presets to the folder. With the web
app running it can also work on your open tab: it gives you a link, you open it and press **Connect** in the Agent
panel, then it can read the scene, take screenshots and edit formulas, sliders and layers while you watch (one level of
Undo in the panel). Nothing connects without that click, and the connection is local only. Details, limits and security
notes: [packages/mcp/README.md](packages/mcp/README.md).

## Project layout and docs

- `docs/plans/` has the design document and the per-phase plans, including findings and known limits.
- `docs/TODO.md` is the backlog (ideas and follow-ups after MVP 1).
- Each package's tests run with `pnpm --filter <package> test`; CI runs install, typecheck and test on every push.
