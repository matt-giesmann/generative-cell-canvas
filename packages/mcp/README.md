# @gcc/mcp: the Generative Cell Canvas MCP server

`gcc-canvas-mcp` is a local [Model Context Protocol](https://modelcontextprotocol.io) server over stdio. It lets a chat agent (Claude Code first) work with Generative Cell Canvas presets: check them, render them to PNG (and SVG), read the formula language reference, and save and reload presets in one configured folder. It is a thin shell over `@gcc/node` and `@gcc/core`. Five more tools (`live_*`, twelve in all; see "The live tools") work with the web app tab the user has open, through a local WebSocket the user starts by opening a link and pressing Connect.

Built on the official MCP TypeScript SDK v2 (`@modelcontextprotocol/server` 2.4). Needs Node 22.12 or newer.

## Install and run (in the workspace)

```
pnpm install
pnpm --filter @gcc/mcp build          # writes packages/mcp/dist/mcp.js (one file, SDK and canvas stay external)
node packages/mcp/dist/mcp.js --help
pnpm gcc-mcp -- --preset-dir C:\Users\<you>\gcc-presets   # root script, plain arguments
```

Rebuild after every pull; a changed `dist` needs the host to reconnect to the server.

## The seven tools

A preset is given as `preset` (a JSON object or a string of JSON text) or `shipped` (a slug or full name of a shipped preset); exactly one of the two. Every result has a text block and `structuredContent`. A refused or failed call is a normal result with `isError: true` and one plain sentence naming the limit or problem and what to change.

| Tool | Arguments | Result |
|---|---|---|
| `validate_preset` | `preset` or `shipped` | `valid`, name, grid, layer and slider counts, `errors`, `warnings`. An invalid preset is a normal result with `valid: false`. |
| `render_preset` | `preset` or `shipped`; `width` (1 to 1600, default 800); `transparent`; `seed` (whole number, this render only); `svg` | PNG as an image block, a text summary, and with `svg: true` the SVG markup as a third text block. |
| `list_shipped_presets` | `include_json` | slug, name, grid, layers, sliders per shipped preset (with the full JSON on request: the best format example). |
| `get_formula_reference` | `topic`: `functions`, `variables`, `constants`, `properties`, `shapes`, `all` (default) | The formula vocabulary, generated from the library, with a note on equations. |
| `save_preset` | `preset` or `shipped`; `fileName`; `overwrite` | Writes `<name>.gcc.json` in the preset folder and reports the full path. |
| `list_saved_presets` | none | `*.json` and `*.gcc.json` files in the preset folder: file name, preset name, grid, layers, sliders, size. |
| `load_preset` | `fileName` | The normalised preset JSON as text plus `structuredContent`. |

Examples (arguments as JSON):

```json
{ "name": "validate_preset", "arguments": { "preset": { "version": 1, "name": "Dots", "...": "..." } } }
{ "name": "render_preset", "arguments": { "shipped": "hexagon-rings", "width": 800, "svg": true } }
{ "name": "save_preset", "arguments": { "shipped": "noise-field", "fileName": "noise-v2" } }
{ "name": "load_preset", "arguments": { "fileName": "noise-v2" } }
```

Typical replies (measured, see the design doc): `validate_preset` for a formula `sinn(...)` gives `layer 1, size: Unknown function 'sinn' (chars 6-10)` plus a hint to call `get_formula_reference`. `save_preset` gives `Saved "Noise field" as C:\...\gcc-presets\noise-v2.gcc.json (1,276 bytes).` A second identical save is refused with `'noise-v2.gcc.json' already exists in the preset folder, so nothing was saved. Pass overwrite: true to replace noise-v2.gcc.json, or choose another fileName.`

The tool descriptions teach the formula language (variables, functions, properties, the rule that there are no comparison or logical operators, and a small valid preset), generated from the library, so an agent can usually write a valid preset without a separate lookup. The server `instructions` give the workflow: reference, validate, render, save, list and load earlier work. There are no MCP resources or prompts.

## The live tools (Phase 5c)

The agent can read, photograph, replace and edit the scene in the browser tab the user has open, while the user watches. Nothing connects by itself.

| Tool | Arguments | Result |
|---|---|---|
| `live_connect_link` | `renew` | Starts the listener (first call only) and returns the link to give the user, plus whether a tab is connected or paused. `renew: true` makes a new token, drops the connected tab and makes the old link useless. |
| `live_get_state` | none | The tab's preset JSON (exactly what Export JSON would write), `revision`, the first formula error (0-based layer index, property, character range), cell counts, `paused`, `undoAvailable`. |
| `live_screenshot` | `width` (16 to 1600, default 800); `transparent` | PNG of what the tab would export, as an image block. Refused with the formula message while the scene has a formula error. |
| `live_set_preset` | `preset` or `shipped`; `baseRevision` | Replaces the whole scene, like Import JSON (but the Presets name field is left alone). With `baseRevision` it is refused (`stale_revision`) if the user changed anything since. |
| `live_apply_edits` | `edits` (1 to 100 operations); `baseRevision` | Applies a typed list of edit operations as ONE atomic batch (see below). |
| `get_edit_reference` | `op` (optional) | The fields, types and limits of one edit operation, or of all of them, as text. Generated from the schemas that validate the edits. |

Flow: call `live_connect_link`, show the link to the user; they open it (or paste it into the Agent link box) and press **Connect** in the Agent panel; then the other live tools work. Without a connected tab they answer with an instruction to call `live_connect_link`.

### live_apply_edits

Nineteen operations, each an object with an `op` field: `setGrid` (kind, cols, rows; each 1 to 10,000, and cells x layers at most 1,500,000), `setSeed` (32-bit whole number), `setBackground` (hue, saturation, lightness; any subset), `addLayer` (shape, formulas, optional `at`, optional `name`), `removeLayer`, `moveLayer` (`layer`, `to`), `setShape` (`layer`, `shape`; for `custom` also `polygon`, the name of one of the scene's polygons), `setLayerName` (`layer`, `name`; at most 40 characters, `""` clears it), `setLayerHidden` (`layer`, `hidden`; a hidden layer is saved with the scene and skipped by every render, but its formulas are still checked), `setFormula` (`layer`, `property`, `formula`), `addSlider` (name, value, min, max, step), `setSlider` (value, newName, range; any subset), `removeSlider`, `addEquation` (`name`, `formula`), `setEquation` (`name`, then `newName` and/or `formula`), `removeEquation`, `addPolygon` (`name`, `points`, optional `fillRule`), `setPolygon` (`name`, then `newName`, `points` and/or `fillRule`) and `removePolygon`. Equations are named formulas shared by all layers and polygons are named point lists that layers with the shape `custom` draw (both below); both are addressed by name like sliders. The tool's input schema lists only the op names; the exact fields, types and bounds of each op come from `get_edit_reference` (one op or all), generated from the strict schemas that also validate every call. A refused edit names its problem and shows the usage of its op. Layer numbers are 0-based.

```json
{ "baseRevision": 3, "edits": [
  { "op": "setGrid", "kind": "hex-pointy", "cols": 24, "rows": 24 },
  { "op": "addSlider", "name": "k", "value": 1.5, "min": 0, "max": 2 },
  { "op": "setFormula", "layer": 0, "property": "size", "formula": "0.4 * k" } ] }
```

Hide a layer, or show it again (setting the state it already has changes nothing); the user can still see and toggle it in the app:

```json
{ "edits": [ { "op": "setLayerHidden", "layer": 1, "hidden": true } ] }
```

An example with an equation: define `n` once, use it in two properties, then rename it. `setEquation` with `newName` rewrites the uses in layer formulas and other equations (exactly like renaming in the app); a `formula` given in the same operation is stored as written.

```json
{ "edits": [
  { "op": "addEquation", "name": "n", "formula": "noise(u * 4, v * 4)" },
  { "op": "setFormula", "layer": 0, "property": "size", "formula": "0.2 + 0.6 * n" },
  { "op": "setFormula", "layer": 0, "property": "fillHue", "formula": "360 * n" },
  { "op": "setEquation", "name": "n", "newName": "wave" } ] }
```

Equation names follow the slider rules and must differ from every slider and equation (at most 32 equations, 2,000 characters per formula); a bad name, a duplicate or the limit is refused with the operation's number. Removing an equation that is still used is allowed: the formulas that use it then report an unknown variable (applied, not refused, like any formula error).

A polygon is a list of 3 to 256 `[x, y]` points around the cell centre (y points down; about -1 to 1 fills the cell, each coordinate must be within +-4), with an optional `fillRule` (`nonzero`, the default, or `evenodd`, which leaves holes in self-intersecting shapes). At most 16 polygons; names are trimmed, 1 to 40 characters and unique. A layer draws one with `setShape` and `shape: "custom"` plus `polygon: "<name>"` (required for `custom`, refused for any other shape; `addLayer` cannot create a custom layer, add it and then `setShape`). `setPolygon` with `newName` rewrites the layers that use the polygon (exactly like renaming in the app). `removePolygon` is refused while a layer still draws the polygon, so change those layers' shape first in the same batch. An unknown polygon name is refused and the message lists the polygons, or says the scene has none.

```json
{ "edits": [
  { "op": "addPolygon", "name": "Arrow", "points": [[0, -1], [0.8, 0.2], [0.3, 0.2], [0.3, 1], [-0.3, 1], [-0.3, 0.2], [-0.8, 0.2]] },
  { "op": "setShape", "layer": 0, "shape": "custom", "polygon": "Arrow" },
  { "op": "setPolygon", "name": "Arrow", "newName": "Up arrow", "fillRule": "evenodd" } ] }
```

Rules:

- **Atomic.** The whole batch is checked on a copy; if any operation fails, nothing is applied and the reply says which one: "Nothing was applied. Operation 3 of 3 (removeLayer): layer 7 does not exist; the scene has 3 layers (0 to 2)". A final check makes sure the resulting scene is a valid preset.
- **Stricter than the UI.** The UI clamps out-of-range numbers; the agent is refused instead (a grid side of 101, a seed over 2,147,483,647, a slider value outside its range, a duplicate slider, equation or polygon name, a polygon with fewer than 3 points or a coordinate outside +-4, a formula over 2,000 characters, more than 32 layers, an unknown shape or property). Only an OMITTED slider value is moved into a new range, with a warning in the reply.
- **A formula error is applied, not refused.** The edits are kept, the reply is not an `isError`, and it carries a loud paragraph ("The scene now has a formula error: layer index 2 (layer 3 in the app), property size: ... The canvas still shows the last good picture; fix the formula with another edit."). `live_screenshot` then refuses until it is fixed. Formula text is never echoed back.
- **Rate limit.** At most 10 changes per second across `live_apply_edits` and `live_set_preset`; the 11th within a second gets `rate_limited` with how long to wait. Every attempt that gets past the pause check counts, so a burst of 15 single edits applies 10 and refuses 5; send one batch instead.
- **`baseRevision`.** The revision rises with every change, including the user's typing. With `baseRevision` the batch is refused ("Not applied: ... it is revision 4 now") if the scene moved on; without it the batch applies to whatever is there. Read it from `live_get_state` or from the last reply.
- **Undo.** All agent changes since the user's last edit are one Undo step (the user's **Undo agent changes** button); it disappears once the user edits. A batch that changes nothing is reported ("The edits changed nothing") and does not replace the "Last change" line.
- **Paused** or disconnected: refused with a message; nothing is queued.
- `tools/list` is about 21.2 KB with all thirteen tools (`live_apply_edits` is about 2.6 KB of it, `get_edit_reference` 1.2 KB); the test allows 21,750 bytes. A new op costs about its name there, because its fields are documented in `get_edit_reference` (whose whole answer, about 5.9 KB, is paid only when used; the test caps it at 7,000).

**The link.** `<web url>#bridge=PORT&token=TOKEN`. A URL fragment is never sent to the web server. The page removes it from the address bar at once, keeps it in memory and connects only when the user presses Connect. The web address comes from `--web-url` / `GCC_WEB_URL` (default `http://localhost:5173`, the Vite dev server), never from a tool argument.

**Options.** `--web-url URL`; `--bridge-port N` / `GCC_BRIDGE_PORT` (0 = the system picks, the default); `--allow-origin ORIGIN` (repeatable) / `GCC_BRIDGE_ORIGINS` (comma separated) for more page origins (`http://127.0.0.1:5173` is a different origin from `http://localhost:5173`); `--no-live` switches the feature off (the tools stay listed and say so).

**What the user sees and controls.** A badge under the picture ("Agent connected") with Pause (reads still work, changes are refused), Disconnect, and **Undo agent changes** (one level; the agent's whole run since the user's last edit; it disappears once the user edits). Agent changes are autosaved like the user's own; saved presets are never touched. At most 10 changes per second are accepted. Only one tab can be connected; a second one is told so. A closed tab is noticed at once (clean close) or within about 30 s (heartbeat: one ping unanswered for a whole 15 s interval).

**Security.** The listener binds to `127.0.0.1` only, starts on the first `live_connect_link`, serves no HTTP content, checks Host, Origin (exact allow-list; no Origin or `null` is refused) and a per-run random token (sent in the first WebSocket message, compared in constant time, a failed hello closes that socket, and no wrong token from anyone ever locks the real tab out: waiting sockets are capped by closing the oldest one), and has size and rate limits. The token is in the link, so the agent and the chat transcript see it; mitigations are that it is per run, `renew` replaces it, and it only works on this computer from an allowed page origin. A tab never connects anywhere but `127.0.0.1`. No token, link or preset is logged. The bridge has no method that reads or writes files, saved presets or storage.

**Web build flag.** The Agent link panel, badge and link handling exist only when the web app is built with the agent enabled: `pnpm dev` has it on, a production build (`pnpm --filter @gcc/web build`) needs `VITE_ENABLE_AGENT=1` for the live link to work (without it the page ignores `#bridge=...` links and never connects).

Limits: Rendering runs in the tab, so a hidden or busy tab can answer slowly (timeouts 10 to 30 s); the dev server is the only thing that serves the web app today.

## Configuration

| Setting | Meaning |
|---|---|
| `--preset-dir <absolute folder>` | The one folder `save_preset`, `list_saved_presets` and `load_preset` use. |
| `GCC_PRESET_DIR` | The same, as an environment variable. The argument wins when both are given; an empty argument counts as not given. |

The path must be absolute (a relative path would depend on the host's working directory; it is a startup error, exit code 2). The folder is created on the first save. If neither is set, saving is switched off: the three tools stay listed and answer with an `isError` message that says how to enable it. `--help` and `--version` print and exit. There is no other configuration.

## Registering with Claude Code

**NOT RUN BY US.** The nested environment in which this was built crashed `claude mcp` (`Failed to start inspector ... port 9224 in use`, caused by the host Claude Code session), so these commands were never executed. The server itself was verified with raw JSON-RPC sessions and the official SDK client. Please try one of them once from a normal terminal and report back. Replace `<you>`.

```
claude mcp add gcc-canvas --scope user -e GCC_PRESET_DIR=C:\Users\<you>\gcc-presets -- C:\Users\<you>\AppData\Local\nvm\v22.22.3\node.exe C:\Users\<you>\Documents\Projects\generative-cell-canvas\packages\mcp\dist\mcp.js
```

Or project-scoped, in `.mcp.json` (also not run by us):

```json
{
  "mcpServers": {
    "gcc-canvas": {
      "command": "C:\\Users\\<you>\\AppData\\Local\\nvm\\v22.22.3\\node.exe",
      "args": [
        "C:\\Users\\<you>\\Documents\\Projects\\generative-cell-canvas\\packages\\mcp\\dist\\mcp.js",
        "--preset-dir",
        "C:\\Users\\<you>\\gcc-presets"
      ]
    }
  }
}
```

Use the absolute path to `node.exe`: the host's `PATH` may not contain the Node 22 that nvm selects, and the server needs 22.12 or newer. Check with `claude mcp list` or `/mcp` inside Claude Code. The tools then show up as `mcp__gcc-canvas__render_preset` and so on.

## Limits

All are constants in `src/limits.ts`, measured on Windows with Node 22.22.3 (the design doc has the numbers). A request over a limit is an `isError` result naming the limit.

| Limit | Value | Why |
|---|---|---|
| Default width | 800 px | Small payload by default. |
| Max width | 1600 px | Hosts downscale images shown to the model to about 1.5k px. |
| Max pixels (width x height) | 3,000,000 | Bounds tall grids. It was 2,560,000, which refused the shipped flat honeycomb at 1600 px (1600 x 1640). |
| Max PNG size | 2,000,000 bytes (about 2.7 MB base64) | The image travels inside one JSON-RPC message. |
| Max cell-layers, PNG | 250,000 | About 2 to 3 s and 270 to 310 MB at the cap. |
| Max cell-layers, SVG | 10,000 | SVG needs about 20 times its size in memory. |
| Max SVG characters | 1,000,000 | For polygon layers this binds first: about 4,600 hexagon-rings cell-layers. When only the SVG is refused, the PNG is still returned with a warning. |
| Max preset text | 1,000,000 characters | Also the largest file `save_preset` writes. |
| Listing | 200 files; files over 100,000 bytes are listed without being opened | |

Typical timings: start to `initialize` about 0.5 s; shipped presets at 1600 px 170 to 200 ms; every accepted render stays under 3 s. Rendering is synchronous CPU work.

## Saving, listing and loading

- `save_preset` never takes a path, only a file name. It is reduced to letters, digits and `.`, `_`, `-` (at most 60 characters), Windows device names get a prefix, and `.gcc.json` is forced: `..\..\x` becomes `x.gcc.json`, `a:stream` becomes `a-stream.gcc.json`, `nul` becomes `preset-nul.gcc.json`, `Zażółć gęślą jaźń` becomes `Zazo-c-gesla-jazn.gcc.json`. The reply names the final file.
- It never overwrites unless `overwrite: true` (the write uses the `wx` flag; on a case-insensitive file system `Good-One` and `good-one` count as the same file). An overwrite goes through a temp file and a rename, so a crash leaves the old file intact. Only regular files are replaced (a folder or a link in the way is refused). If another program holds the old file open, Windows refuses the rename and the reply says the file may be open in another program.
- The preset must pass validation, including formulas, before anything is written.
- `list_saved_presets` is not recursive, lists `*.json` and `*.gcc.json` sorted by name, shows a broken file as invalid with its first problem, and reports a folder that does not exist yet as "nothing saved yet" (a folder whose path runs through a file is an error).
- `list_saved_presets` and `load_preset` share one rule for a file name (`isPlainPresetFileName` in `src/safeName.ts`): a single path component of letters, digits, `.`, `_` and `-`, not starting with a dot or dash, ending in `.json`, at most 255 characters, and not a Windows device name (`CON.json`, `nul.x.json`); and the entry must be a regular file (a folder, link or junction is skipped when listing and refused when loading). Whatever the list shows can be loaded, and everything `save_preset` writes passes the rule. `load_preset` never sanitises: a name that breaks the rule is refused, not turned into a different file. **Consequence: files put in the folder by hand under other names (spaces, accents, device names, over 255 characters) are neither listed nor loadable.** Rename them.
- A file that is not valid JSON is reported only as "not valid JSON": the parser's message would quote the first characters of the file, so it is not passed on.
- A file name with nothing usable in it (only CJK, Cyrillic or emoji letters, or `..`) becomes `preset-<6 hex of a SHA-256 of the name>.gcc.json`: different names stay different, the same name always maps to the same file (a second save of it needs `overwrite: true`).

Round trip: `save_preset { shipped: "noise-field", fileName: "noise-v2" }`, later `list_saved_presets` (shows `noise-v2.gcc.json`), then `load_preset { fileName: "noise-v2" }`.

## Errors

| Kind | Heading | Example |
|---|---|---|
| invalid | `Invalid input` | `give either 'preset' or 'shipped', not both` |
| io | `Could not read or write a file` | `cannot write 'P.gcc.json': permission denied` |
| limit | `Over a limit` | `Too much work: ... the limit is 250,000` |
| evaluate | `A formula could not be evaluated` | `layer 1, size: Unsupported operator '>' (chars 0-5)` |
| encode | `Could not create the image` | the library's sentence |

An unexpected exception becomes `Internal error: ...` (and the stack goes to stderr). Protocol errors remain only for what the SDK owns (unknown tool, malformed JSON-RPC).

## stdout rule

In stdio MCP, stdout carries only protocol messages: one stray byte breaks the host's parser. Everything the server logs goes to stderr (a ready line at start-up). `src/stdoutGuard.ts` rebinds `console.log`, `console.info` and `console.debug` to stderr as a net for dependencies that log while the server runs. It is not a complete guard: the build keeps the SDK and the canvas library external and the bundle hoists their imports above the guard, so a `console.log` made while one of them is LOADED is not caught, and anything that writes to `process.stdout` directly is not caught either (the SDK itself needs stdout for the protocol, so it cannot be rebound). A test greps the sources for `console.log`, `console.info` and `process.stdout`. If you run the server by hand in a terminal you will see only JSON lines on stdout when you type requests; non-JSON lines are ignored. Replies are matched by id and are not guaranteed to arrive in request order.

## Security notes

- Path safety: see "Saving, listing and loading"; there is also a `dirname(resolve(target))` check inside the folder as defence in depth, and `load_preset` uses `lstat` and requires regular files.
- No overwrite by default; no tool deletes or renames files.
- Hand-placed files with unsafe names are neither listed nor loadable.
- Symlink behaviour is untested on this machine: creating symlinks is not permitted here (EPERM), so the symlink tests return early (skipped). The code refuses anything that is not a regular file.
- Nothing listens until `live_connect_link` is called; then one loopback port (`127.0.0.1`), see "The live tools". With `--no-live` nothing ever listens. Otherwise the server is a child process of the host.
- Preset and SVG text sizes are capped, and refusals happen before the expensive work where possible.

## Troubleshooting

- Not connected in `/mcp`: check the absolute path to `node.exe` and to `dist\mcp.js`, that `pnpm --filter @gcc/mcp build` was run, and that Node is 22.12 or newer.
- Tool changes do not show: rebuild and reconnect.
- `save_preset` says saving is not configured: set `--preset-dir` or `GCC_PRESET_DIR` to an absolute folder and restart the server.
- Startup exit code 2: the message on stderr names the problem (relative folder, unknown option).
- A render is refused: the message names the limit; lower `width`, shrink the grid or drop `svg`.
- Overwrite fails with "may be open in another program": close the file there and retry.
- Debugging by hand: run `node packages\mcp\dist\mcp.js --preset-dir <folder>` and watch stderr.

## Tests

`pnpm --filter @gcc/mcp test` (268 tests and 3 skipped link tests; `live.spawn.test.ts` runs the live link end to end against the built bundle with a fake browser tab). A global setup builds the bundle; unit tests call the plain handler functions without any MCP machinery; spawn tests start the built `dist/mcp.js` and talk to it with the SDK client and a raw JSON-RPC session (stdout purity, exit code 0 when stdin closes). Mutation checks were run for path safety, no-overwrite, validation before mkdir, size caps, the listing filter, the stdout guard, and the limits (each broken on purpose, seen failing, restored).

## Known limits

Rendering blocks the event loop for up to a few seconds; no cancellation or progress; Skia output is machine-specific; no resources or prompts; no way to delete or rename saved presets from the tools; live link: one tab, one level of undo, switching a hex scene to `square` with `setGrid` makes formulas that use the hex variable `s` fail (reported, easy to trip over), only the first formula error is reported, the dev server address must match `--web-url`.
