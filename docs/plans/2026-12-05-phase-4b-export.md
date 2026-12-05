# Phase 4b: PNG and SVG Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export the current image from the web app as a PNG at a chosen pixel width (1080, 2160, 3840 or a custom width up to 8192; the height follows the grid's aspect ratio) and as an SVG, each with an optional transparent background. Show the final size and warn before anything huge; refuse only what a browser cannot do (PNG) or what would freeze the page (SVG). Core gets a pure SVG writer and pure export-size helpers so the Phase 5 CLI/MCP can reuse them.

**Architecture:** Core owns everything that is not DOM. `renderSceneToSvg` writes the same shapes the canvas renderer draws, by sharing one function (`planShape`) that decides what is drawn for a cell, plus `resolveGeometry`, `polygonVertices` and the colour helpers. `renderScene` gets an option `skipBackground`. `exportSize`, `parseExportWidth`, `describeExportRisk`, `estimateSvgBytes` and `describeSvgRisk` are pure and tested. The web package adds `export/` modules (PNG rendering through an off-DOM canvas, SVG blob building, the pending-frame rule, settings in `localStorage`) and one new panel, "Export image". Phase 4a code (autosave, presets, JSON export) is untouched except that the preset name field moves up into `App` so both panels can use it.

**Tech Stack:** Existing TypeScript / Vitest / React 19 / Vite 8 / jsdom stack. No new dependencies.

**Branch:** `phase-4b-export` (created by the controller from `master` after this plan is committed).

---

## Notes that apply to every task

- Repo: `C:\Users\mgiesman\Documents\Projects\generative-cell-canvas`. Needs Node 22.12+. `nvm use` does NOT work in this shell. Put this at the start of EVERY Bash call: `export PATH="/c/Users/mgiesman/AppData/Local/nvm/v22.22.3:/c/Users/mgiesman/AppData/Roaming/npm:$PATH"`. Bash cwd resets between calls, so also prefix every command with `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas &&`, and run pnpm with `< /dev/null`. The first pnpm run in a session is slow; wait for it. There is no python in the shell; use `node` (for example `node -e`) for any scripting. Do not use bash heredocs to write files; use the Write and Edit tools.
- Commands: `pnpm test` (all), `pnpm --filter @gcc/core test`, `pnpm --filter @gcc/web test`, one file: `pnpm --filter @gcc/web exec vitest run src/path/file.test.ts` (same with `@gcc/core`), `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `packages/web/dist` afterwards). Baseline before this plan: 264 core tests, 311 web tests. Every existing test must keep passing; the only existing tests edited are the ones this plan names explicitly (`index.test.ts` in Tasks 2, 3 and 4; `files.test.ts` gets additions only; `test/setup.ts` in Task 5).
- Commit after each task with the message given and the trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Check `git status --short` before committing. No scratch, probe or temp files in the repo, ever (implementers and reviewers: delete them and run `git status --short` to prove it).
- TDD: write the test, see it fail for the stated reason, implement, see it pass.
- If you deviate from the plan, update that task's section in this file in the same commit (add an "As built" note).
- Browser checks use the Playwright tools against the dev server at `http://localhost:5173` (start `pnpm --filter @gcc/web dev` only if it is not up; leave it running). Save screenshots under `C:\Users\mgiesman\claudedev`, then move them to `C:\Users\mgiesman\scratch-shots`. LOOK at every screenshot. Always compare canvas bitmap size with rendered size. `browser_drag` times out on the split pane; use `browser_run_code_unsafe` with `page.mouse` if you need a real drag.
- Facts about the code this plan relies on (verified against HEAD `668865b`):
  - `renderScene(ctx, grid, scene, pixelWidth, pixelHeight)` scales everything from `pixelWidth / grid.width` and `pixelHeight / grid.height`; there is no fixed pixel size anywhere (stroke widths, sizes and positions are all derived from the cell's pixel size), so the same call renders at any target size. It always paints the background with `fillRect` first.
  - **Stroke alignment is geometric, not a clip.** `resolveGeometry` computes a `strokeRadius` (the centre line of the stroke band) and a `strokeWidth`; "inward", "centred" and "outward" are just different radii (`strokeAlign` 0, 0.5, 1). The canvas draws `fill` on a path of `fillRadius`, then `stroke` on a path of `strokeRadius` with `lineJoin = "miter"` and `miterLimit = 10`. No clipping is involved, so the SVG equivalent is exact and cheap: a second path at `strokeRadius` with the same `stroke-width`.
  - `hsla()` produces CSS `hsl(h s% l% / a)` strings, with saturation and lightness clamped to 0-1 and printed as percentages (3 decimals), alpha clamped and printed with 4 decimals.
  - `Grid` has `cols`, `rows`, `width`, `height` (grid units; hex grids are not square). `canvasSize` in `evaluate.ts` already uses the grid aspect.
  - `FrameResult` is `{ ok: true, frame } | { ok: false, error, ... }`; `Frame` is `{ grid, scene, width, height, warnings }`. `useFrameState(state, delayMs)` returns `{ result, pending }` where `pending` means the shown `result` is for an older input than the current editor state (debounce on grids above 2,500 cells). `useFrameInput(state)` returns the current `FrameInput`.
  - The web editor caps grids at 100 x 100 (`MAX_DIM`); core allows up to `MAX_CELLS` (2,000,000). The layer limit is 32.
  - `files.ts` has `safeFileName(name)` (always `.gcc.json`, fallback `preset`), `downloadText` (Blob, hidden anchor, `click`, revoke after 1000 ms) and `readFileText`.
  - jsdom has no `URL.createObjectURL`, no real 2D context and no working `canvas.toBlob`. `test/fakeCanvas.ts` patches `getContext` on the prototype with a per-canvas spy context; existing tests rely on it.
  - Existing tests use `getByRole("status")` (exactly one element: the warnings line) and `queryByRole("alert")` (null for the default scene). New UI must not add a `role="status"` element and may render a `role="alert"` only while there is an error.
  - Core tests run in Node (no DOM); sort order of `Object.keys(core).sort()` in `index.test.ts` is UTF-16 code unit order (uppercase before lowercase, `_` between them).

## File structure

Core:
- Modify `packages/core/src/render/color.ts` (+ `color.test.ts`): `hslaParts`, `hslPartsToHex` (internal, not exported from the index).
- Modify `packages/core/src/render/geometry.ts` (+ `geometry.test.ts`): `planShape` (internal).
- Modify `packages/core/src/render/scene.ts` (+ `scene.test.ts`): use `planShape`; option `skipBackground`; type `RenderSceneOptions`.
- Create `packages/core/src/export/format.ts` (+ test): `formatBytes` (internal).
- Create `packages/core/src/export/size.ts` (+ `size.test.ts`): limits, `exportSize`, `parseExportWidth`, `describeExportRisk`.
- Create `packages/core/src/render/svg.ts` (+ `svg.test.ts`): `renderSceneToSvg`.
- Create `packages/core/src/export/svgRisk.ts` (+ `svgRisk.test.ts`): `estimateSvgBytes`, `describeSvgRisk`, limits.
- Modify `packages/core/src/index.ts`, `packages/core/src/index.test.ts`.

Web:
- Modify `packages/web/src/files.ts` (+ test): `safeFileName` extension and fallback, `downloadBlob`.
- Modify `packages/web/src/test/fakeCanvas.ts`, `packages/web/src/test/setup.ts`: `toBlob`, `getImageData`, behaviour switches.
- Modify `packages/web/src/App.tsx`, `packages/web/src/components/PresetsPanel.tsx`: the preset name moves up; new props.
- Create `packages/web/src/export/errors.ts`, `scheduler.ts`, `frameForExport.ts`, `png.ts`, `svg.ts`, `settings.ts` (each with a `.test.ts`).
- Create `packages/web/src/components/ExportPanel.tsx`, `ExportPanel.test.tsx`, `ExportPanel.pending.test.tsx`, `ExportPanel.svgRisk.test.tsx`.
- Modify `docs/plans/2026-12-02-generative-cell-canvas-design.md` (Task 9).

## Design decisions made in this plan

- **SVG stroke alignment.** Reproduced exactly with geometry, no `clipPath`, no `mask`: each shape becomes one or two elements. The fill element uses `fillRadius`; the stroke element uses `strokeRadius` and `stroke-width = strokeWidth`, with `stroke-linejoin="miter"` and `stroke-miterlimit="10"` set once on the layer's `<g>` (SVG's default miter limit is 4, the canvas code uses 10). When the two radii print identically (centred stroke, `strokeAlign` 0.5), fill and stroke share one element. The element order inside the document is the paint order (fill, then stroke, cell by cell, layer by layer), which matches the canvas. Circles are `<circle>`; rotation is baked into polygon vertices (a rotated circle looks the same), so there are no `transform` attributes.
- **One source of truth for what is drawn.** `planShape(shape, values, cell, sx, sy)` (visible > 0.5, fill on/off, stroke on/off, geometry) is extracted from `renderScene` and used by both writers, so the SVG cannot drift from the canvas. A structural test replays the canvas call log (`FakeCtx`) and compares every fill and stroke (kind, order, colour, opacity, line width, coordinates within 0.0006 px) with the parsed SVG, on a square and both hex orientations.
- **Colours in the SVG.** `#rrggbb` plus `fill-opacity` / `stroke-opacity`, not `hsl()`. Reason: portability (Inkscape, Illustrator, Figma, resvg and older viewers do not all accept CSS Color 4 `hsl(h s% l% / a)`). The conversion uses the CSS algorithm on the same clamped, rounded numbers `hsla` prints, so the result differs from a browser's own conversion by at most one 8-bit step. Hue is wrapped like CSS does.
- **SVG coordinates.** User units are pixels of a nominal size: `viewBox="0 0 W H"` with `width`/`height` the same `W`/`H`, where `W` is the width option (web: the chosen image width; default 1000) and `H = round(W * grid.height / grid.width)` (the same `exportSize` as the PNG). This makes every SVG number equal the canvas number at that size, which is what the structural test relies on. Numbers are printed with 3 decimals (option `precision`, 0-6), trailing zeros removed, `-0` printed as `0`. Output is deterministic: no random ids, fixed attribute order, `\n` line ends, trailing newline.
- **Shared-edge seams (the Phase 1 "shared-edge rounding for opacity" item).** Nothing special is done, on purpose. That item was about 1 px overlapping rectangles; rectangles are gone since 2a, and every shape is its own anti-aliased path in the canvas, the PNG and the SVG alike. Neighbouring hexagons that touch exactly can show a faint hairline where two anti-aliased edges meet, and translucent shapes can show it more; it is the same in all three outputs because the same paths are drawn. `shape-rendering` is left at the default (`auto`); `crispEdges` would remove seams but make every edge jagged, so it is rejected. The browser verification (Task 8) looks at seams explicitly and records what it sees.
- **PNG size.** `exportSize(grid, widthPx)`: width is the chosen width, height is `round(width * grid.height / grid.width)`, at least 1. Width presets `[1080, 2160, 3840]`, custom width 64 to 8192 whole pixels (`MIN_EXPORT_WIDTH`, `MAX_EXPORT_WIDTH`, `parseExportWidth`). Hex grids are not square, so their images are not square.
- **Browser canvas limits.** `MAX_EXPORT_SIDE = 16384` (no side longer; Chrome, Firefox and desktop Safari all draw 16384 on one side). `MAX_EXPORT_AREA = 134,217,728` (about 134 megapixels, 512 MB of RGBA): half of Chrome's hard cap of 268,435,456 pixels, leaving room for the encoder's copy during `toBlob`. `SAFE_EXPORT_AREA = 16,777,216` (4096 x 4096): above it a warning appears, because that is the area iOS Safari allows. Over a hard limit the PNG button is disabled with the reason (a "blocked" risk); between the two it is allowed with a warning. The area limit is a backstop: with the 8192 width cap it is only reachable through the side limit for most grids, but it protects any caller that passes bigger widths (the CLI). Failure at runtime is also handled: `getContext` returning null, `toBlob` returning null, an exception while drawing, or an opaque export whose corner pixel reads back transparent (a canvas that silently failed, which Safari can do) all become one readable `ExportError`. After encoding (or failing) the canvas is shrunk to 0 x 0 to release its memory.
- **SVG limits (user decision: export anyway with a warning, plus a hard ceiling).** `estimateSvgBytes(scene)` walks the evaluated records (no geometry, a few milliseconds even for 300,000 records) and sums per-element byte costs that err high for the shipped presets and the widths the web can choose (tested at 1080, 2160, 3840 and 8192; it takes no width and assumes coordinates of up to about 4 integer digits). `describeSvgRisk(grid, bytes)` returns: warn when cells > `SVG_COMFORT_CELLS` (22,500, the old 150 x 150 cap) or the estimate is over `SVG_WARN_BYTES` (20 MB); blocked when the estimate is over `SVG_MAX_BYTES` (200 MB). Why 200 MB: the writer builds the text in one synchronous pass on the main thread, so the ceiling bounds the freeze; 200 MB is about 1,000,000 elements, which is the point where the page would be unresponsive for tens of seconds and no browser or editor can open the file; and with the estimator's error margin (shipped presets 1.0 to 1.8x at width 1000, never below the real size in the heavy-scene test) the real output stays far below the JavaScript string limit (about 512 million characters). As a second, independent guard, the writer itself throws a `RangeError` if its output passes `SVG_MAX_CHARS` (400 million characters), whatever the estimator said. Task 8 measures the real time per MB and lowers `SVG_MAX_BYTES` if the extrapolated time for 200 MB is over about 20 s. Note: the web editor caps grids at 100 x 100 (10,000 cells), so in the web the cell-count warning cannot fire; the byte warning and the ceiling can (many layers, many sides). The cell warning matters for presets with bigger grids in the CLI. The function takes `scene` only (the grid is not needed to count records); the user's sketch `estimateSvgBytes(grid, scene)` was simplified for that reason.
- **Transparent background.** `renderScene(ctx, grid, scene, w, h, { skipBackground: true })` omits the background `fillRect`; the export canvas is fresh, so untouched pixels stay alpha 0. `renderSceneToSvg(..., { transparent: true })` omits the `<rect>`. Unchecked (default): the scene background fills the image, as on screen. The on-screen canvas always passes no option, so it is unchanged.
- **Pending (debounced) frame.** An export must show what the editor currently describes, never a stale image. `frameForExport(input, result, pending)`: when `pending` is false the shown `result` is for the current input, so its frame (already evaluated, the one on screen) is reused with no re-evaluation; when `pending` is true (a large grid mid-debounce) the frame is recomputed synchronously from the current input with `computeFrame` after the "Creating..." state has painted; if the current state is an error, the export is refused with that error (the last good image is never exported). Waiting for the debounce timer was rejected: it needs a flush mechanism through `useFrameState`, depends on timers and the 300 ms max-wait, and the recompute costs one evaluation (150 to 380 ms at 100 x 100, which the user sees as "Creating..."). The debounce still runs later and recomputes the same frame (accepted duplicate work, no visible effect). The values used (input, result, pending, width, transparency, name) are a snapshot taken at the click, so edits made while the export is running do not change it.
- **Busy state.** A click sets `busy` (both buttons disabled, `aria-busy` on the panel, "Creating the PNG..." in the live region), then waits for `scheduler.nextPaint()` (double `requestAnimationFrame` with a 100 ms fallback timer for background tabs) so the state is visible before the heavy synchronous work. Chunked or worker rendering is out of scope; the limits bound the freeze.
- **Panel and file names.** A new "Export image" panel (section with a heading, so `getByRole("region", { name: "Export image" })` works) with: "Image width" select (1080 px, 2160 px, 3840 px (4K), Custom...), "Custom width (px)" text field (strict digits, validated with `parseExportWidth`, `role="alert"` only while invalid), "Transparent background" checkbox, "Export PNG" and "Export SVG" buttons, and one `aria-live="polite"` block with the PNG size line, the SVG estimate line, warnings and the last result. It has no `role="status"`. File names reuse `safeFileName(name, ext, fallback)`: `<name>.png`, `<name>.svg`, fallback `image`. The name is the one typed in the Presets panel (lifted into `App` as state); the SVG `<title>` is that name when present. The SVG's nominal size is the chosen width (SVG scales to any size; the note under the width field says so).
- **Export settings storage.** Key `gcc.export.v1`, value `{ "version": 1, "width": 1080, "transparent": false }`, written only when a setting changes to a valid value, through the same injectable `StorageLike` as presets (`App` prop `exportStorage`, default `window.localStorage`). Invalid or missing data falls back to the defaults field by field (width 1080, transparent false). The autosave draft key and the presets key are never touched by export.
- **Decisions the user made (2026-12-05) that this plan implements as stated:** width presets plus custom up to 8192 with height from the grid aspect, final pixel size shown, warning when huge, browser limits respected with an error on failure; SVG above 150 x 150 exported anyway with a warning, plus a documented hard ceiling; one transparent-background checkbox for both formats.

---

### Task 1: Shared shape plan, HSL to hex, and the `skipBackground` render option

> **As built:** the plan's code compiled and passed unchanged. One addition: `packages/core/src/render/sceneGolden.test.ts` holds golden call logs of `renderScene` (5 scenes: square strokeAlign 0 / 0.5 / 1 with opacity, flat hex with rotation, pointy hex with three layers) captured from the code BEFORE the `planShape` refactor, so the canvas output is proven unchanged. Core is now 278 tests (264 + 9 planned + 5 golden); web stays 311.

**Files:**
- Modify: `packages/core/src/render/color.ts`, `color.test.ts`, `geometry.ts`, `geometry.test.ts`, `scene.ts`, `scene.test.ts`, `packages/core/src/index.ts`

- [ ] **Step 1: Write the failing tests**

Append to `packages/core/src/render/color.test.ts` (and change its import line to `import { hsla, hslaParts, hslPartsToHex } from "./color";`):

```ts
describe("hslaParts", () => {
  it("returns the numbers hsla prints", () => {
    expect(hslaParts(200, 0.7, 0.5, 1)).toEqual({ hue: 200, saturation: 70, lightness: 50, alpha: 1 });
    expect(hslaParts(-30, 2, -1, 0.123456)).toEqual({ hue: -30, saturation: 100, lightness: 0, alpha: 0.1235 });
  });
});

describe("hslPartsToHex", () => {
  const hex = (hue: number, saturation: number, lightness: number) => hslPartsToHex({ hue, saturation, lightness });

  it("converts the primaries and greys", () => {
    expect(hex(0, 100, 50)).toBe("#ff0000");
    expect(hex(120, 100, 50)).toBe("#00ff00");
    expect(hex(240, 100, 50)).toBe("#0000ff");
    expect(hex(0, 0, 100)).toBe("#ffffff");
    expect(hex(0, 0, 0)).toBe("#000000");
    expect(hex(0, 0, 7)).toBe("#121212");
  });

  it("matches hand-checked CSS conversions", () => {
    expect(hex(200, 70, 50)).toBe("#269dd9");
    expect(hex(120, 70, 60)).toBe("#52e052");
  });

  it("wraps the hue like CSS and survives a non-finite hue", () => {
    expect(hex(-120, 100, 50)).toBe(hex(240, 100, 50));
    expect(hex(480, 100, 50)).toBe(hex(120, 100, 50));
    expect(hex(360, 100, 50)).toBe(hex(0, 100, 50));
    expect(hex(NaN, 100, 50)).toBe(hex(0, 100, 50));
  });
});
```

Append to `packages/core/src/render/geometry.test.ts` (add `planShape` to its import from `./geometry`; the file already imports from there):

```ts
describe("planShape", () => {
  const cell = { col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1 };
  const values = (o: Record<string, number> = {}) => ({
    visible: 1, size: 1, fillAlpha: 1, strokeAlpha: 1, strokeWidth: 0, ...o,
  });

  it("is null for a hidden cell (visible must be above 0.5)", () => {
    expect(planShape("polygon", values({ visible: 0.5 }), cell, 100, 100)).toBeNull();
    expect(planShape("polygon", values({ visible: 0.51 }), cell, 100, 100)).not.toBeNull();
  });

  it("is null when nothing would be painted", () => {
    expect(planShape("polygon", values({ size: 0, strokeWidth: 0.1 }), cell, 100, 100)).toBeNull();
    expect(planShape("polygon", values({ fillAlpha: 0 }), cell, 100, 100)).toBeNull();
  });

  it("reports fill and stroke separately, with the geometry", () => {
    const fillOnly = planShape("circle", values(), cell, 100, 100)!;
    expect([fillOnly.fillOn, fillOnly.strokeOn]).toEqual([true, false]);
    expect(fillOnly.geometry.fillRadius).toBe(50);
    const both = planShape("circle", values({ strokeWidth: 0.1 }), cell, 100, 100)!;
    expect([both.fillOn, both.strokeOn]).toEqual([true, true]);
    const ringOnly = planShape("circle", values({ fillAlpha: 0, strokeWidth: 0.1 }), cell, 100, 100)!;
    expect([ringOnly.fillOn, ringOnly.strokeOn]).toEqual([false, true]);
    expect(planShape("circle", values({ strokeWidth: 0.1, strokeAlpha: 0 }), cell, 100, 100)!.strokeOn).toBe(false);
  });
});
```

Append inside the `describe("renderScene", ...)` block of `packages/core/src/render/scene.test.ts` (before its closing `});`):

```ts
  it("skips the background fill when skipBackground is set, and still draws the shapes", () => {
    const ctx = new FakeCtx();
    const scene = evaluateScene(one, { layers: [{ shape: "polygon" }] }, { seed: 1 });
    renderScene(ctx, one, scene, 100, 100, { skipBackground: true });
    expect(ctx.names()).toEqual(["save", "translate", "rotate", ...HEX_FILL, "restore"]);
  });

  it("paints the background by default and when skipBackground is false", () => {
    const scene = evaluateScene(one, { layers: [] }, { seed: 1 });
    for (const options of [undefined, {}, { skipBackground: false }]) {
      const ctx = new FakeCtx();
      renderScene(ctx, one, scene, 100, 100, options);
      expect(ctx.names()).toEqual(["fillRect"]);
    }
  });
```

- [ ] **Step 2: Run to see them fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/render < /dev/null`
Expected: FAIL (`hslaParts`, `hslPartsToHex`, `planShape` are not exported; the `skipBackground` tests fail because the option is ignored or a type error).

- [ ] **Step 3: Implement `color.ts`** (replace the whole file)

```ts
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const pct = (x: number) => Number((clamp01(x) * 100).toFixed(3));

/** The numbers `hsla` prints: hue as given, saturation and lightness as percentages (0-100), alpha 0-1. */
export interface HslaParts {
  hue: number;
  saturation: number;
  lightness: number;
  alpha: number;
}

/** Clamp and round hue, saturation, lightness (0-1) and alpha (0-1) exactly as `hsla` prints them. */
export function hslaParts(hue: number, saturation: number, lightness: number, alpha: number): HslaParts {
  return { hue, saturation: pct(saturation), lightness: pct(lightness), alpha: Number(clamp01(alpha).toFixed(4)) };
}

/**
 * CSS color string from hue (degrees, any value: CSS wraps it), saturation,
 * lightness and alpha (each 0-1, clamped). Shared by every renderer so the
 * SVG writer produces the same colors as the canvas.
 */
export function hsla(hue: number, saturation: number, lightness: number, alpha: number): string {
  const p = hslaParts(hue, saturation, lightness, alpha);
  return `hsl(${p.hue} ${p.saturation}% ${p.lightness}% / ${p.alpha})`;
}

/**
 * Opaque `#rrggbb` for the colour `hsla` would print (the CSS hsl-to-sRGB algorithm; the hue wraps and a
 * non-finite hue counts as 0). Used by the SVG writer, whose colour attributes must work in every viewer.
 */
export function hslPartsToHex(p: Pick<HslaParts, "hue" | "saturation" | "lightness">): string {
  const hue = Number.isFinite(p.hue) ? ((p.hue % 360) + 360) % 360 : 0;
  const s = p.saturation / 100;
  const l = p.lightness / 100;
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    const v = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(Math.min(Math.max(v, 0), 1) * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}
```

- [ ] **Step 4: Implement `planShape`** at the end of `packages/core/src/render/geometry.ts` (before `polygonVertices` is fine; append after it)

```ts
/** What to draw for one cell: the geometry and whether the fill and the stroke are painted. */
export interface ShapePlan {
  geometry: Geometry;
  fillOn: boolean;
  strokeOn: boolean;
}

/**
 * Decide what one cell paints. Returns null when the cell is hidden (`visible` must be above 0.5) or when
 * neither fill nor stroke would be visible. The canvas renderer and the SVG writer both call this, so they
 * cannot disagree about which shapes exist.
 */
export function planShape(
  shape: string,
  values: Record<string, number>,
  cell: Cell,
  sx: number,
  sy: number
): ShapePlan | null {
  if (!(values.visible > 0.5)) return null;
  const geometry = resolveGeometry(shape, values, cell, sx, sy);
  const fillOn = values.fillAlpha > 0 && geometry.fillRadius > 0;
  const strokeOn =
    values.strokeAlpha > 0 && geometry.fillRadius > 0 && geometry.strokeWidth > 0 && geometry.strokeRadius > 0;
  return fillOn || strokeOn ? { geometry, fillOn, strokeOn } : null;
}
```

- [ ] **Step 5: Use it in `renderScene`**

In `packages/core/src/render/scene.ts` change the import line `import { polygonVertices, resolveGeometry, type Geometry } from "./geometry";` to `import { planShape, polygonVertices, type Geometry } from "./geometry";`, then replace everything from the doc comment above `export function renderScene(` to the end of the file with:

```ts
/** Options for `renderScene`. */
export interface RenderSceneOptions {
  /**
   * Leave out the background fill. On a fresh (transparent) canvas the image then has alpha 0 wherever no
   * shape is drawn. Default false: the scene background fills the whole canvas.
   */
  skipBackground?: boolean;
}

/**
 * Draw an evaluated scene: the background (unless `skipBackground`), then each layer in order, one shape
 * per cell (fill first, then stroke). `pixelWidth` x `pixelHeight` is the
 * canvas size. Throws RangeError for a non-positive or non-finite size.
 */
export function renderScene(
  ctx: ShapeCtx2D,
  grid: Grid,
  scene: EvaluatedScene,
  pixelWidth: number,
  pixelHeight: number,
  options: RenderSceneOptions = {}
): void {
  checkSize("pixelWidth", pixelWidth);
  checkSize("pixelHeight", pixelHeight);
  const sx = pixelWidth / grid.width;
  const sy = pixelHeight / grid.height;

  if (!options.skipBackground) {
    const bg = scene.background;
    ctx.fillStyle = hsla(bg.hue, bg.saturation, bg.lightness, 1);
    ctx.fillRect(0, 0, pixelWidth, pixelHeight);
  }

  for (const layer of scene.layers) {
    for (const { cell, values } of layer.records) {
      const plan = planShape(layer.shape, values, cell, sx, sy);
      if (!plan) continue;
      const { geometry: g, fillOn, strokeOn } = plan;

      ctx.save();
      ctx.translate(g.cx, g.cy);
      ctx.rotate(g.rotation);
      if (fillOn) {
        ctx.fillStyle = hsla(values.fillHue, values.fillSat, values.fillLight, values.fillAlpha);
        tracePath(ctx, g, g.fillRadius);
        ctx.fill();
      }
      if (strokeOn) {
        ctx.strokeStyle = hsla(values.strokeHue, values.strokeSat, values.strokeLight, values.strokeAlpha);
        ctx.lineWidth = g.strokeWidth;
        ctx.lineJoin = "miter";
        ctx.miterLimit = 10;
        tracePath(ctx, g, g.strokeRadius);
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}
```

In `packages/core/src/index.ts` change `export type { ShapeCtx2D } from "./render/scene";` to `export type { ShapeCtx2D, RenderSceneOptions } from "./render/scene";`. (A type-only export: `index.test.ts`'s runtime list does not change.)

- [ ] **Step 6: Run all core tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass (the 264 existing core tests, including every existing `renderScene` test unchanged, plus the new ones).

- [ ] **Step 7: Commit**

```bash
git status --short
git add packages/core
git commit -m "feat(core): shared shape plan, HSL to hex, and a skipBackground render option"
```

---

### Task 2: Export size helpers and browser canvas limits

> **As built:** the plan's code compiled and passed unchanged; no deviations. Core is now 290 tests (278 + 12: 1 format, 11 size); web stays 311.

**Files:**
- Create: `packages/core/src/export/format.ts`, `format.test.ts`, `size.ts`, `size.test.ts`
- Modify: `packages/core/src/index.ts`, `packages/core/src/index.test.ts`

- [ ] **Step 1: Write the failing tests**

`packages/core/src/export/format.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { formatBytes } from "./format";

describe("formatBytes", () => {
  it("uses B, KB, MB and GB with decimal multiples", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(999)).toBe("999 B");
    expect(formatBytes(1_000)).toBe("1 KB");
    expect(formatBytes(820_400)).toBe("820 KB");
    expect(formatBytes(1_400_000)).toBe("1.4 MB");
    expect(formatBytes(58_982_400)).toBe("59.0 MB");
    expect(formatBytes(200_000_000)).toBe("200.0 MB");
    expect(formatBytes(2_500_000_000)).toBe("2.5 GB");
  });
});
```

`packages/core/src/export/size.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { createHexGrid } from "../grid/hex";
import { createSquareGrid } from "../grid/square";
import {
  describeExportRisk, EXPORT_WIDTH_PRESETS, exportSize, MAX_EXPORT_AREA, MAX_EXPORT_SIDE, MAX_EXPORT_WIDTH,
  MIN_EXPORT_WIDTH, parseExportWidth, SAFE_EXPORT_AREA,
} from "./size";

describe("limits", () => {
  it("are the documented values", () => {
    expect(EXPORT_WIDTH_PRESETS).toEqual([1080, 2160, 3840]);
    expect([MIN_EXPORT_WIDTH, MAX_EXPORT_WIDTH]).toEqual([64, 8192]);
    expect(MAX_EXPORT_SIDE).toBe(16384);
    expect(MAX_EXPORT_AREA).toBe(134_217_728);
    expect(SAFE_EXPORT_AREA).toBe(4096 * 4096);
    expect(MAX_EXPORT_WIDTH).toBeLessThanOrEqual(MAX_EXPORT_SIDE);
    expect(Object.isFrozen(EXPORT_WIDTH_PRESETS)).toBe(true);
  });
});

describe("exportSize", () => {
  it("is square for a square grid", () => {
    expect(exportSize(createSquareGrid(20, 20), 1080)).toEqual({ width: 1080, height: 1080 });
  });

  it("follows the grid aspect for a rectangular square-cell grid", () => {
    expect(exportSize(createSquareGrid(4, 3), 1200)).toEqual({ width: 1200, height: 900 });
  });

  it("follows the hex grid's non-square aspect", () => {
    const grid = createHexGrid(16, 14, "flat"); // 24.5 x 25.1147 grid units
    expect(exportSize(grid, 1080)).toEqual({ width: 1080, height: 1107 });
    expect(exportSize(grid, 1080).height).toBe(Math.round((1080 * grid.height) / grid.width));
    const pointy = createHexGrid(16, 14, "pointy");
    const s = exportSize(pointy, 2160);
    expect(s.height).toBe(Math.round((2160 * pointy.height) / pointy.width));
    expect(s.height).not.toBe(2160);
  });

  it("rounds the width, keeps at least 1 px of height, and rejects bad widths", () => {
    expect(exportSize(createSquareGrid(1, 1), 100.4)).toEqual({ width: 100, height: 100 });
    expect(exportSize(createSquareGrid(100, 1), 64).height).toBe(1);
    for (const bad of [0, -5, NaN, Infinity, 0.4]) {
      expect(() => exportSize(createSquareGrid(1, 1), bad)).toThrow(RangeError);
    }
  });
});

describe("parseExportWidth", () => {
  it("accepts whole numbers in range, ignoring surrounding spaces", () => {
    expect(parseExportWidth("1080")).toEqual({ ok: true, width: 1080 });
    expect(parseExportWidth(" 64 ")).toEqual({ ok: true, width: 64 });
    expect(parseExportWidth("8192")).toEqual({ ok: true, width: 8192 });
  });

  it("explains every rejection", () => {
    const err = (t: string) => {
      const r = parseExportWidth(t);
      if (r.ok) throw new Error("expected a rejection");
      return r.error;
    };
    for (const bad of ["", "  ", "abc", "10.5", "-100", "1e3", "12px", "0x10"]) {
      expect(err(bad)).toBe("Enter the width as a whole number of pixels");
    }
    expect(err("63")).toBe("Width must be at least 64 px");
    expect(err("0")).toBe("Width must be at least 64 px");
    expect(err("8193")).toBe("Width can be at most 8192 px");
    expect(err("99999999999999999999999")).toBe("Width can be at most 8192 px");
  });
});

describe("describeExportRisk", () => {
  it("is ok, with a summary of pixels, megapixels and memory, for a normal size", () => {
    expect(describeExportRisk({ width: 1080, height: 1080 })).toEqual({
      level: "ok",
      summary: "1080 x 1080 px (1.2 megapixels, about 4.7 MB of memory)",
      message: null,
    });
    expect(describeExportRisk({ width: 3840, height: 3840 })).toEqual({
      level: "ok",
      summary: "3840 x 3840 px (14.7 megapixels, about 59.0 MB of memory)",
      message: null,
    });
  });

  it("warns above SAFE_EXPORT_AREA, still allowing the export", () => {
    const r = describeExportRisk({ width: 8192, height: 8192 });
    expect(r.level).toBe("warn");
    expect(r.summary).toBe("8192 x 8192 px (67.1 megapixels, about 268.4 MB of memory)");
    expect(r.message).toMatch(/^Large image \(67\.1 megapixels\)\./);
    expect(r.message).toMatch(/Safari on iPhone and iPad/);
    expect(describeExportRisk({ width: 4096, height: 4096 }).level).toBe("ok"); // exactly the safe area
    expect(describeExportRisk({ width: 4096, height: 4097 }).level).toBe("warn");
  });

  it("blocks a side longer than MAX_EXPORT_SIDE, whatever the area", () => {
    const r = describeExportRisk({ width: 3840, height: 384000 });
    expect(r.level).toBe("blocked");
    expect(r.message).toBe(
      "The image would be 3840 x 384000 px, but no side may be longer than 16384 px (a browser cannot draw more). Choose a smaller width."
    );
    expect(describeExportRisk({ width: 16384, height: 100 }).level).toBe("ok");
    expect(describeExportRisk({ width: 16385, height: 100 }).level).toBe("blocked");
  });

  it("blocks an area over MAX_EXPORT_AREA", () => {
    const r = describeExportRisk({ width: 16000, height: 8400 }); // 134.4 megapixels, both sides in range
    expect(r.level).toBe("blocked");
    expect(r.message).toBe("The image would have 134.4 megapixels; the limit is 134.2. Choose a smaller width.");
    expect(describeExportRisk({ width: 16384, height: 8192 }).level).toBe("warn"); // exactly the area limit
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/export < /dev/null`
Expected: FAIL, cannot resolve `./format` / `./size`.

- [ ] **Step 3: Implement** `packages/core/src/export/format.ts`

```ts
/** A byte count for people: B, KB, MB or GB, decimal multiples (1 KB = 1000 B). */
export function formatBytes(bytes: number): string {
  if (bytes < 1e3) return `${Math.round(bytes)} B`;
  if (bytes < 1e6) return `${Math.round(bytes / 1e3)} KB`;
  if (bytes < 1e9) return `${(bytes / 1e6).toFixed(1)} MB`;
  return `${(bytes / 1e9).toFixed(1)} GB`;
}
```

`packages/core/src/export/size.ts`:

```ts
import type { Grid } from "../grid/types";
import { formatBytes } from "./format";

/** Smallest and largest image width the app offers for a custom PNG width (whole pixels). */
export const MIN_EXPORT_WIDTH = 64;
export const MAX_EXPORT_WIDTH = 8192;

/** The width choices the UI lists (1080 p, 2 x, and 4K). */
export const EXPORT_WIDTH_PRESETS: readonly number[] = Object.freeze([1080, 2160, 3840]);

/**
 * No image side may be longer than this. Chrome, Firefox and desktop Safari all draw at least 16384 px on one
 * side; beyond it a canvas can silently fail.
 */
export const MAX_EXPORT_SIDE = 16384;

/**
 * No image may have more pixels than this (about 134 megapixels, 512 MB of RGBA). Half of Chrome's hard cap of
 * 268,435,456 pixels, which leaves room for the encoder's copy during `toBlob`. With the width cap above this is
 * a backstop for callers that pass bigger widths (the CLI); the side limit usually trips first.
 */
export const MAX_EXPORT_AREA = 134_217_728;

/** Up to this many pixels (4096 x 4096) every mainstream browser, including iOS Safari, can draw; above it we warn. */
export const SAFE_EXPORT_AREA = 16_777_216;

export interface ExportSize {
  width: number;
  height: number;
}

/**
 * Pixel size of an export: `widthPx` (rounded to a whole pixel) wide, with the height that keeps the grid's
 * aspect ratio (hex grids are not square), at least 1. Throws RangeError for a width below 1 or not finite.
 * It does not apply the browser limits; see `describeExportRisk`.
 */
export function exportSize(grid: Pick<Grid, "width" | "height">, widthPx: number): ExportSize {
  if (!Number.isFinite(widthPx) || widthPx < 1) {
    throw new RangeError(`Export width must be a finite number of at least 1 px, got ${widthPx}`);
  }
  const width = Math.round(widthPx);
  return { width, height: Math.max(1, Math.round((width * grid.height) / grid.width)) };
}

export type ParsedExportWidth = { ok: true; width: number } | { ok: false; error: string };

/** Validate a typed custom width: digits only, from MIN_EXPORT_WIDTH to MAX_EXPORT_WIDTH. */
export function parseExportWidth(text: string): ParsedExportWidth {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: "Enter the width as a whole number of pixels" };
  const width = Number(trimmed);
  if (width < MIN_EXPORT_WIDTH) return { ok: false, error: `Width must be at least ${MIN_EXPORT_WIDTH} px` };
  if (width > MAX_EXPORT_WIDTH) return { ok: false, error: `Width can be at most ${MAX_EXPORT_WIDTH} px` };
  return { ok: true, width };
}

export type RiskLevel = "ok" | "warn" | "blocked";

/** How risky an export is: a one-line summary, and a message for anything but "ok". "blocked" must not be attempted. */
export interface ExportRisk {
  level: RiskLevel;
  summary: string;
  message: string | null;
}

/** Judge a PNG size against the browser canvas limits. */
export function describeExportRisk(size: ExportSize): ExportRisk {
  const area = size.width * size.height;
  const megapixels = (area / 1e6).toFixed(1);
  const summary = `${size.width} x ${size.height} px (${megapixels} megapixels, about ${formatBytes(area * 4)} of memory)`;
  if (size.width > MAX_EXPORT_SIDE || size.height > MAX_EXPORT_SIDE) {
    return {
      level: "blocked",
      summary,
      message: `The image would be ${size.width} x ${size.height} px, but no side may be longer than ${MAX_EXPORT_SIDE} px (a browser cannot draw more). Choose a smaller width.`,
    };
  }
  if (area > MAX_EXPORT_AREA) {
    return {
      level: "blocked",
      summary,
      message: `The image would have ${megapixels} megapixels; the limit is ${(MAX_EXPORT_AREA / 1e6).toFixed(1)}. Choose a smaller width.`,
    };
  }
  if (area > SAFE_EXPORT_AREA) {
    return {
      level: "warn",
      summary,
      message: `Large image (${megapixels} megapixels). It may take a few seconds and use about ${formatBytes(area * 4)} of memory, and some browsers, notably Safari on iPhone and iPad, cannot draw images this large. If the export fails, choose a smaller width.`,
    };
  }
  return { level: "ok", summary, message: null };
}
```

- [ ] **Step 4: Export from the index and update the export test**

Add to `packages/core/src/index.ts`:

```ts
export {
  EXPORT_WIDTH_PRESETS, MIN_EXPORT_WIDTH, MAX_EXPORT_WIDTH, MAX_EXPORT_SIDE, MAX_EXPORT_AREA, SAFE_EXPORT_AREA,
  exportSize, parseExportWidth, describeExportRisk,
} from "./export/size";
export type { ExportSize, ExportRisk, RiskLevel, ParsedExportWidth } from "./export/size";
```

In `packages/core/src/index.test.ts`, "exports exactly the intended runtime set" is sorted by `.sort()`. Insert these entries in sorted positions: `"EXPORT_WIDTH_PRESETS",` after `"DEFAULT_BACKGROUND",`; `"MAX_EXPORT_AREA", "MAX_EXPORT_SIDE", "MAX_EXPORT_WIDTH", "MIN_EXPORT_WIDTH",` after `"MAX_CELLS",`; `"SAFE_EXPORT_AREA",` after `"PipelineError",`; `"describeExportRisk",` after `"createSquareGrid",`; `"exportSize",` after `"evaluateScene",`; `"parseExportWidth",` after `"listShapes",`. (The complete final list is in Task 4 Step 6; compare against it.)

- [ ] **Step 5: Run all core tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git status --short
git add packages/core
git commit -m "feat(core): export size helpers and browser canvas limits"
```

---

### Task 3: The SVG writer, matching the canvas renderer

> **As built:** the plan's code compiled and passed unchanged; no deviations. The golden hex colours (`#269dd9`, `#52e052`, `#121212`) and the hexagon vertices were recomputed independently and are correct. Core is now 311 tests (290 + 21); web stays 311.

**Files:**
- Create: `packages/core/src/render/svg.ts`, `packages/core/src/render/svg.test.ts`
- Modify: `packages/core/src/index.ts`, `packages/core/src/index.test.ts`

- [ ] **Step 1: Write the failing tests** `packages/core/src/render/svg.test.ts`

The golden strings were worked out by hand (hsl 200/70/50 is `#269dd9`, 120/70/60 is `#52e052`, background 0/0/7 is `#121212`, a size-1 hexagon in a 100 px cell has vertices at radius 50). If a golden differs by one hex digit, recompute it from the CSS hsl-to-rgb formula before changing the writer.

```ts
import { describe, expect, it } from "vitest";
import { exportSize } from "../export/size";
import { createHexGrid } from "../grid/hex";
import { createSquareGrid } from "../grid/square";
import type { Grid } from "../grid/types";
import { evaluateScene, type SceneSpec } from "../scene";
import { FakeCtx } from "../testing/fakeCtx";
import { hslPartsToHex } from "./color";
import { renderScene } from "./scene";
import { renderSceneToSvg, type SvgOptions, xmlEscape } from "./svg";

const scene = (grid: Grid, spec: SceneSpec) => evaluateScene(grid, spec, { seed: 1 });
const svg = (grid: Grid, spec: SceneSpec, opts: SvgOptions = {}) => renderSceneToSvg(grid, scene(grid, spec), opts);
const one = createSquareGrid(1, 1);
const head = (w: number, h: number) =>
  `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">\n`;

describe("renderSceneToSvg: golden output", () => {
  it("writes only the background for a scene with no layers", () => {
    expect(svg(createSquareGrid(2, 1), { layers: [] }, { width: 100 })).toBe(
      head(100, 50) + '<rect width="100" height="50" fill="#121212"/>\n</svg>\n'
    );
  });

  it("omits the background rect when transparent", () => {
    expect(svg(createSquareGrid(2, 1), { layers: [] }, { width: 100, transparent: true })).toBe(head(100, 50) + "</svg>\n");
  });

  it("writes a default polygon as a hexagon at the cell centre, inside its layer group", () => {
    expect(svg(one, { layers: [{ shape: "polygon" }] }, { width: 100 })).toBe(
      head(100, 100) +
        '<rect width="100" height="100" fill="#121212"/>\n' +
        '<g data-layer="1" data-shape="polygon" stroke-linejoin="miter" stroke-miterlimit="10">\n' +
        '<polygon points="100,50 75,93.301 25,93.301 0,50 25,6.699 75,6.699" fill="#269dd9"/>\n' +
        "</g>\n</svg>\n"
    );
  });

  it("writes a centred circle with opacity and a stroke as one element", () => {
    const spec: SceneSpec = {
      background: { hue: 220, saturation: 0.3, lightness: 0.08 },
      layers: [{ shape: "circle", formulas: { size: "0.5", fillAlpha: "0.5", strokeWidth: "0.1", strokeAlign: "0.5", strokeHue: "120" } }],
    };
    const out = svg(one, spec, { width: 100 });
    expect(out).toContain(
      '<g data-layer="1" data-shape="circle" stroke-linejoin="miter" stroke-miterlimit="10">\n' +
        '<circle cx="50" cy="50" r="25" fill="#269dd9" fill-opacity="0.5" stroke="#52e052" stroke-width="10"/>\n' +
        "</g>\n"
    );
  });

  it("includes an escaped title after the svg tag", () => {
    const out = svg(one, { layers: [] }, { width: 100, title: 'Tom & "Jerry" <1>' });
    expect(out).toContain('viewBox="0 0 100 100">\n<title>Tom &amp; &quot;Jerry&quot; &lt;1&gt;</title>\n<rect');
    expect(svg(one, { layers: [] }, { width: 100, title: "   " })).not.toContain("<title>");
  });
});

describe("renderSceneToSvg: behaviour", () => {
  it("is deterministic", () => {
    const grid = createHexGrid(4, 4, "pointy");
    const spec: SceneSpec = { layers: [{ shape: "polygon", formulas: { size: "0.5 + 0.4 * noise(u * 4, v * 4)", rotation: "u" } }] };
    expect(svg(grid, spec)).toBe(svg(grid, spec));
  });

  it("uses the grid aspect for the size, with a default width of 1000", () => {
    const grid = createHexGrid(16, 14, "flat");
    const size = exportSize(grid, 1000);
    expect(svg(grid, { layers: [] })).toContain(`width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}"`);
  });

  it("keeps the layer group (empty) when nothing in a layer is drawn, and draws no shapes", () => {
    const out = svg(one, { layers: [{ shape: "polygon", formulas: { visible: "0" } }] }, { width: 100 });
    expect(out).toContain('<g data-layer="1" data-shape="polygon"');
    expect(out).not.toContain("<polygon");
  });

  it("writes layers in order", () => {
    const out = svg(one, { layers: [{ shape: "circle" }, { shape: "polygon" }] }, { width: 100 });
    expect(out.indexOf('data-layer="1" data-shape="circle"')).toBeLessThan(out.indexOf('data-layer="2" data-shape="polygon"'));
  });

  it("uses one element for a centred stroke and two for an inward or outward one", () => {
    const count = (align: string) =>
      svg(one, { layers: [{ shape: "polygon", formulas: { strokeWidth: "0.1", strokeAlign: align } }] }, { width: 100 }).match(/<polygon/g)!.length;
    expect(count("0.5")).toBe(1);
    expect(count("0")).toBe(2);
    expect(count("1")).toBe(2);
  });

  it("writes a stroke-only ring with fill none", () => {
    const out = svg(one, { layers: [{ shape: "circle", formulas: { fillAlpha: "0", strokeWidth: "0.1" } }] }, { width: 100 });
    expect(out).toMatch(/<circle cx="50" cy="50" r="[\d.]+" fill="none" stroke="#[0-9a-f]{6}" stroke-width="10"\/>/);
  });

  it("honours the precision option and trims trailing zeros", () => {
    const spec: SceneSpec = { layers: [{ shape: "circle", formulas: { size: "1/3" } }] };
    expect(svg(one, spec, { width: 100 })).toContain('r="16.667"');
    expect(svg(one, spec, { width: 100, precision: 0 })).toContain('r="17"');
    expect(svg(one, spec, { width: 100, precision: 6 })).toContain('r="16.666667"');
  });

  it("never prints -0 or exponents", () => {
    const out = svg(createHexGrid(6, 6, "flat"), { layers: [{ shape: "polygon", formulas: { rotation: "pi" } }] }, { width: 300 });
    expect(out).not.toMatch(/-0[ ,"]/);
    expect(out).not.toMatch(/\de[+-]\d/); // an exponent always carries a sign in JavaScript ("1e-7"); hex colours like "52e052" do not match
  });

  it("rejects bad options", () => {
    const sc = scene(one, { layers: [] });
    for (const width of [0, -1, NaN, Infinity]) expect(() => renderSceneToSvg(one, sc, { width })).toThrow(RangeError);
    for (const precision of [-1, 7, 1.5]) expect(() => renderSceneToSvg(one, sc, { precision })).toThrow(/precision/);
  });

  it("stops with a RangeError when the output would pass maxChars", () => {
    const sc = scene(createSquareGrid(10, 10), { layers: [{ shape: "polygon" }] });
    expect(() => renderSceneToSvg(createSquareGrid(10, 10), sc, { maxChars: 500 })).toThrow(/too large/);
  });
});

describe("xmlEscape", () => {
  it("escapes the five XML characters and drops characters XML 1.0 forbids", () => {
    expect(xmlEscape(`a<b>&"c'`)).toBe("a&lt;b&gt;&amp;&quot;c&apos;");
    expect(xmlEscape("a\u0001b\u000bc\u0000d")).toBe("abcd");
    expect(xmlEscape("tab\tand\nnewline")).toBe("tab\tand\nnewline");
  });
});

// ---------- structural comparison with the canvas renderer ----------

interface Paint {
  kind: "polygon" | "circle";
  paint: "fill" | "stroke";
  color: string;
  opacity: number;
  lineWidth?: number;
  geom: number[];
}

function colorOf(style: unknown): { color: string; opacity: number } {
  const m = /^hsl\((\S+) (\S+)% (\S+)% \/ (\S+)\)$/.exec(String(style));
  if (!m) throw new Error(`unexpected style ${String(style)}`);
  const [hue, saturation, lightness, alpha] = m.slice(1).map(Number);
  return { color: hslPartsToHex({ hue, saturation, lightness }), opacity: alpha };
}

/** Replay the canvas call log into fills and strokes with world coordinates (translate and rotate applied). */
function paintsFromCanvas(log: FakeCtx["log"]): Paint[] {
  const out: Paint[] = [];
  let tx = 0, ty = 0, rot = 0;
  let path: { op: string; args: number[] }[] = [];
  for (const e of log) {
    if (e.op === "translate") [tx, ty] = e.args;
    else if (e.op === "rotate") rot = e.args[0];
    else if (e.op === "beginPath") path = [];
    else if (e.op === "moveTo" || e.op === "lineTo" || e.op === "arc") path.push(e);
    else if (e.op === "fill" || e.op === "stroke") {
      const kind = path[0].op === "arc" ? "circle" : "polygon";
      const cos = Math.cos(rot), sin = Math.sin(rot);
      const geom = kind === "circle"
        ? [tx, ty, path[0].args[2]]
        : path.flatMap((p) => [tx + p.args[0] * cos - p.args[1] * sin, ty + p.args[0] * sin + p.args[1] * cos]);
      out.push({ kind, paint: e.op, ...colorOf(e.style), lineWidth: e.op === "stroke" ? e.lineWidth : undefined, geom });
    }
  }
  return out;
}

/** Read fills and strokes back out of the SVG text, in document order (a merged element is a fill, then a stroke). */
function paintsFromSvg(text: string): Paint[] {
  const out: Paint[] = [];
  for (const m of text.matchAll(/<(polygon|circle) ([^>]*?)\/>/g)) {
    const attrs: Record<string, string> = Object.fromEntries([...m[2].matchAll(/([\w-]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
    const kind = m[1] as "polygon" | "circle";
    const geom = kind === "polygon" ? attrs.points.split(/[ ,]/).map(Number) : [attrs.cx, attrs.cy, attrs.r].map(Number);
    if (attrs.fill !== "none") out.push({ kind, paint: "fill", color: attrs.fill, opacity: Number(attrs["fill-opacity"] ?? 1), geom });
    if (attrs.stroke !== undefined) {
      out.push({ kind, paint: "stroke", color: attrs.stroke, opacity: Number(attrs["stroke-opacity"] ?? 1), lineWidth: Number(attrs["stroke-width"]), geom });
    }
  }
  return out;
}

const MATRIX: SceneSpec = {
  layers: [
    { shape: "polygon", formulas: { sides: "3 + x", size: "0.8", rotation: "u * pi / 3", fillHue: "u * 300", fillAlpha: "0.4 + 0.3 * v", strokeWidth: "0.1", strokeAlign: "0", strokeAlpha: "0.7", strokeHue: "v * 200" } },
    { shape: "polygon", formulas: { size: "0.6", fillAlpha: "0", strokeWidth: "0.08", strokeAlign: "0.5", strokeHue: "90" } },
    { shape: "polygon", formulas: { size: "0.5", fillAlpha: "0.8", strokeWidth: "0.1", strokeAlign: "1", strokeAlpha: "0.5", rotation: "1" } },
    { shape: "circle", formulas: { size: "0.7", fillAlpha: "0.5", strokeWidth: "0.15", strokeAlign: "1", visible: "u" } },
    { shape: "circle", formulas: { size: "0.9", fillAlpha: "0.3", strokeWidth: "0.2", strokeAlign: "0", strokeHue: "30" } },
  ],
};

describe("renderSceneToSvg matches the canvas renderer call for call", () => {
  const grids: [string, Grid][] = [
    ["square 3x2", createSquareGrid(3, 2)],
    ["hex flat 3x3", createHexGrid(3, 3, "flat")],
    ["hex pointy 3x3", createHexGrid(3, 3, "pointy")],
  ];

  it.each(grids)("%s: same fills and strokes, in the same order, with the same colours, opacity and widths", (_name, grid) => {
    const evaluated = scene(grid, MATRIX);
    const size = exportSize(grid, 600);
    const ctx = new FakeCtx();
    renderScene(ctx, grid, evaluated, size.width, size.height, { skipBackground: true });
    const want = paintsFromCanvas(ctx.log);
    const got = paintsFromSvg(renderSceneToSvg(grid, evaluated, { width: 600, transparent: true }));
    expect(want.length).toBeGreaterThan(20);
    expect(got).toHaveLength(want.length);
    want.forEach((w, i) => {
      const g = got[i];
      expect([g.kind, g.paint, g.color]).toEqual([w.kind, w.paint, w.color]);
      expect(g.opacity).toBeCloseTo(w.opacity, 4);
      if (w.lineWidth !== undefined) expect(Math.abs(g.lineWidth! - w.lineWidth)).toBeLessThan(0.0006);
      expect(g.geom).toHaveLength(w.geom.length);
      g.geom.forEach((v, j) => expect(Math.abs(v - w.geom[j])).toBeLessThan(0.0006));
    });
  });

  it("covers inward, centred and outward strokes with different radii", () => {
    const grid = createSquareGrid(1, 1);
    const radii = (align: string) => {
      const paints = paintsFromSvg(svg(grid, { layers: [{ shape: "circle", formulas: { size: "0.6", strokeWidth: "0.2", strokeAlign: align } }] }, { width: 100 }));
      return paints.map((p) => p.geom[2]);
    };
    expect(radii("0")).toEqual([30, 20]); // fill radius 30, stroke centre line 10 in
    expect(radii("0.5")).toEqual([30, 30]);
    expect(radii("1")).toEqual([30, 40]);
  });

  it("draws the same background colour as the canvas", () => {
    const grid = createSquareGrid(1, 1);
    const evaluated = scene(grid, { background: { hue: 220, saturation: 0.3, lightness: 0.08 }, layers: [] });
    const ctx = new FakeCtx();
    renderScene(ctx, grid, evaluated, 100, 100);
    const bg = colorOf(ctx.log[0].style);
    expect(renderSceneToSvg(grid, evaluated, { width: 100 })).toContain(`<rect width="100" height="100" fill="${bg.color}"/>`);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/render/svg.test.ts < /dev/null`
Expected: FAIL, cannot resolve `./svg`.

- [ ] **Step 3: Implement** `packages/core/src/render/svg.ts`

```ts
import { exportSize } from "../export/size";
import type { Grid } from "../grid/types";
import type { EvaluatedScene } from "../scene";
import { hslaParts, hslPartsToHex } from "./color";
import { planShape, polygonVertices, type Geometry } from "./geometry";

/** Nominal width in pixels when `SvgOptions.width` is not given. */
export const SVG_DEFAULT_WIDTH = 1000;

/** The writer refuses to produce more than this many characters (about 400 MB), whatever else was checked. */
export const SVG_MAX_CHARS = 400_000_000;

export interface SvgOptions {
  /** Nominal width in pixels (the SVG scales to any size); the height follows the grid aspect. Default 1000. */
  width?: number;
  /** Leave out the background rectangle. Default false: the scene background fills the image. */
  transparent?: boolean;
  /** Decimals printed for coordinates (0 to 6). Default 3. */
  precision?: number;
  /** Text for a `<title>` element (escaped). Omitted when empty. */
  title?: string;
  /** Throw a RangeError if the output would pass this many characters. Default `SVG_MAX_CHARS`. */
  maxChars?: number;
}

/** Escape text for XML content and attributes, dropping characters XML 1.0 cannot contain. */
export function xmlEscape(text: string): string {
  return text
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function formatNumber(n: number, precision: number): string {
  const r = Number(n.toFixed(precision));
  return String(r === 0 ? 0 : r); // folds -0 into 0
}

/** `fill="#rrggbb"` plus `fill-opacity` when the alpha is below 1 (same for `stroke`). */
function paintAttrs(kind: "fill" | "stroke", hue: number, saturation: number, lightness: number, alpha: number): string {
  const p = hslaParts(hue, saturation, lightness, alpha);
  return `${kind}="${hslPartsToHex(p)}"${p.alpha < 1 ? ` ${kind}-opacity="${p.alpha}"` : ""}`;
}

/**
 * Write an evaluated scene as an SVG document that looks like what `renderScene` draws.
 *
 * Coordinates are pixels of the nominal size (`viewBox` = `width` x `height`, the height from the grid aspect),
 * so every number equals what the canvas renderer would use at that size. Per cell the shared `planShape`
 * decides what is painted; the fill is a polygon or circle at the fill radius, the stroke a second shape at the
 * stroke radius (the centre line of the stroke band, which is how inward, centred and outward alignment work:
 * no clipping is needed) with the same width, and `miter` joins with limit 10 like the canvas. When both radii
 * print identically (centred stroke) they share one element. Rotation is applied to polygon vertices.
 * Output is deterministic. Throws RangeError for a bad width or precision, or output over `maxChars`.
 */
export function renderSceneToSvg(grid: Grid, scene: EvaluatedScene, opts: SvgOptions = {}): string {
  const precision = opts.precision ?? 3;
  if (!Number.isInteger(precision) || precision < 0 || precision > 6) {
    throw new RangeError(`precision must be a whole number from 0 to 6, got ${precision}`);
  }
  const maxChars = opts.maxChars ?? SVG_MAX_CHARS;
  const size = exportSize(grid, opts.width ?? SVG_DEFAULT_WIDTH);
  const sx = size.width / grid.width;
  const sy = size.height / grid.height;
  const num = (n: number) => formatNumber(n, precision);

  const lines: string[] = [];
  let chars = 0;
  const push = (line: string) => {
    chars += line.length + 1;
    if (chars > maxChars) throw new RangeError(`The SVG is too large: more than ${maxChars.toLocaleString("en-US")} characters`);
    lines.push(line);
  };

  /** The shape's outline attributes at `radius`: points for a polygon, cx cy r for a circle. */
  const outline = (g: Geometry, radius: number): string => {
    if (g.kind === "circle") return `cx="${num(g.cx)}" cy="${num(g.cy)}" r="${num(radius)}"`;
    const cos = Math.cos(g.rotation);
    const sin = Math.sin(g.rotation);
    const points = polygonVertices(g.sides, radius).map((p) => `${num(g.cx + p.x * cos - p.y * sin)},${num(g.cy + p.x * sin + p.y * cos)}`);
    return `points="${points.join(" ")}"`;
  };

  push('<?xml version="1.0" encoding="UTF-8"?>');
  push(`<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}" viewBox="0 0 ${size.width} ${size.height}">`);
  const title = opts.title?.trim();
  if (title) push(`<title>${xmlEscape(title)}</title>`);
  if (!opts.transparent) {
    const bg = scene.background;
    push(`<rect width="${size.width}" height="${size.height}" ${paintAttrs("fill", bg.hue, bg.saturation, bg.lightness, 1)}/>`);
  }

  scene.layers.forEach((layer, index) => {
    push(`<g data-layer="${index + 1}" data-shape="${xmlEscape(layer.shape)}" stroke-linejoin="miter" stroke-miterlimit="10">`);
    for (const { cell, values } of layer.records) {
      const plan = planShape(layer.shape, values, cell, sx, sy);
      if (!plan) continue;
      const { geometry: g, fillOn, strokeOn } = plan;
      const tag = g.kind === "circle" ? "circle" : "polygon";
      const fill = fillOn ? paintAttrs("fill", values.fillHue, values.fillSat, values.fillLight, values.fillAlpha) : "";
      const stroke = strokeOn
        ? `${paintAttrs("stroke", values.strokeHue, values.strokeSat, values.strokeLight, values.strokeAlpha)} stroke-width="${num(g.strokeWidth)}"`
        : "";
      const fillOutline = fillOn ? outline(g, g.fillRadius) : "";
      const strokeOutline = strokeOn ? outline(g, g.strokeRadius) : "";
      if (fillOn && strokeOn && fillOutline === strokeOutline) {
        push(`<${tag} ${fillOutline} ${fill} ${stroke}/>`);
        continue;
      }
      if (fillOn) push(`<${tag} ${fillOutline} ${fill}/>`);
      if (strokeOn) push(`<${tag} ${strokeOutline} fill="none" ${stroke}/>`);
    }
    push("</g>");
  });
  push("</svg>");
  return `${lines.join("\n")}\n`;
}
```

- [ ] **Step 4: Export from the index and update the export test**

Add to `packages/core/src/index.ts`:

```ts
export { renderSceneToSvg } from "./render/svg";
export type { SvgOptions } from "./render/svg";
```

In `packages/core/src/index.test.ts` insert `"renderSceneToSvg",` after `"renderScene",` in the sorted list. Also extend the scene API test list (`"exports the scene API"`) by adding `"renderSceneToSvg"` to its array of function names.

- [ ] **Step 5: Run the SVG tests, then everything**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/render/svg.test.ts < /dev/null`
Expected: all pass. If the "covers inward, centred and outward strokes" test fails on the numbers, recompute: fill radius = size 0.6 x 100 / 2 = 30; stroke width = 0.2 x 100 = 20 (capped by apothem / (1 - align) = 30, 60, and by 100); circle centre line = 30 + 20 x (align - 0.5), so 20, 30 and 40.

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git status --short
git add packages/core
git commit -m "feat(core): SVG writer that matches the canvas renderer"
```

---

### Task 4: SVG size estimate and risk levels

> **As built (review fixes):** (1) `clamp01` in `color.ts` returns 0 for non-finite input, and `hslPartsToHex` treats non-finite saturation/lightness as 0, so a colour is never `#NaNNaNNaN` (new test; the canvas goldens and fingerprints passed unchanged, so no non-finite value reaches `hsla` there). (2) `PER_VERTEX` raised from 16 to 18: a 100 x 100, 64-sided, size 1.4, strokeAlign 0 scene was under-estimated (0.90 to 0.955 of real at widths 16000 to 3840). New test: estimate is not below the real size at widths 1080, 2160, 3840, 8192 (measured ratios 1.178, 1.108, 1.068, 1.064). Shipped preset ratios are now Hexagon rings 1.337, Honeycomb flat 1.249, Honeycomb pointy 1.254, Noise field 1.166. The estimator takes no width; its comments and this plan now say it errs high for the shipped presets and the tested widths only, and may under-estimate heavy scenes above 8192 wide. (3) `renderSceneToSvg` throws a RangeError for a width that is not finite or is 1e15 or more (test added); JSDoc in `svg.ts` and `size.ts` tells callers to run the risk checks first. Core is now 325 tests.

> **As built:** the plan's code compiled and passed unchanged; the byte constants were NOT tuned. Measured estimate / actual ratios (width 1000): Hexagon rings 1.254, Honeycomb flat 1.182, Honeycomb pointy 1.186, Noise field 1.166 (all inside the 1.0 to 1.4 target). Extra probe scenes (20 x 20 square and 15 x 15 pointy hex; polygon with 4, 6, 12, 64 sides and circle; no stroke, centred stroke, inward stroke) ranged 1.05 to 1.87, never under 1.0, so it always errs high. The worst case is 1.87 for a square-grid 4-sided polygon with no stroke (short coordinates, few vertices); it is outside the test's 1.8 bound, which only covers the shipped presets, and an overestimate is the safe direction for the ceiling. Core is now 323 tests (311 + 12); web stays 311.

**Files:**
- Create: `packages/core/src/export/svgRisk.ts`, `packages/core/src/export/svgRisk.test.ts`
- Modify: `packages/core/src/index.ts`, `packages/core/src/index.test.ts`

- [ ] **Step 1: Write the failing tests** `packages/core/src/export/svgRisk.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { createHexGrid } from "../grid/hex";
import { createSquareGrid } from "../grid/square";
import type { Grid } from "../grid/types";
import { SHIPPED_PRESETS } from "../presets/shipped";
import { renderSceneToSvg } from "../render/svg";
import { evaluateScene } from "../scene";
import { describeSvgRisk, estimateSvgBytes, SVG_COMFORT_CELLS, SVG_MAX_BYTES, SVG_WARN_BYTES } from "./svgRisk";

describe("limits", () => {
  it("are the documented values", () => {
    expect(SVG_COMFORT_CELLS).toBe(150 * 150);
    expect(SVG_WARN_BYTES).toBe(20_000_000);
    expect(SVG_MAX_BYTES).toBe(200_000_000);
  });
});

describe("estimateSvgBytes", () => {
  const gridOf = (p: (typeof SHIPPED_PRESETS)[number]): Grid =>
    p.grid.kind === "square" ? createSquareGrid(p.grid.cols, p.grid.rows) : createHexGrid(p.grid.cols, p.grid.rows, p.grid.kind === "hex-pointy" ? "pointy" : "flat");

  it.each(SHIPPED_PRESETS.map((p) => [p.name, p] as const))("%s: errs high but stays close to the real size", (_name, preset) => {
    const grid = gridOf(preset);
    const scene = evaluateScene(grid, { background: preset.background, layers: preset.layers }, {
      seed: preset.seed,
      sliders: Object.fromEntries(preset.sliders.map((s) => [s.name, s.value])),
    });
    const actual = renderSceneToSvg(grid, scene, { width: 1000 }).length;
    const estimate = estimateSvgBytes(scene);
    expect(estimate).toBeGreaterThanOrEqual(actual * 0.9);
    expect(estimate).toBeLessThanOrEqual(actual * 1.8);
  });

  it("grows with the cell count and the layer count", () => {
    const spec = (n: number) => ({ layers: Array.from({ length: n }, () => ({ shape: "polygon", formulas: { strokeWidth: "0.1" } })) });
    const est = (cols: number, layers: number) => {
      const grid = createSquareGrid(cols, cols);
      return estimateSvgBytes(evaluateScene(grid, spec(layers), { seed: 1 }));
    };
    expect(est(20, 1)).toBeGreaterThan(est(10, 1) * 3);
    expect(est(10, 4)).toBeGreaterThan(est(10, 2) * 1.8);
  });

  it("counts nothing for hidden or empty cells", () => {
    const grid = createSquareGrid(10, 10);
    const hidden = estimateSvgBytes(evaluateScene(grid, { layers: [{ shape: "polygon", formulas: { visible: "0" } }] }, { seed: 1 }));
    const empty = estimateSvgBytes(evaluateScene(grid, { layers: [] }, { seed: 1 }));
    expect(hidden).toBeLessThan(empty + 200);
    expect(estimateSvgBytes(evaluateScene(grid, { layers: [{ shape: "polygon", formulas: { size: "0" } }] }, { seed: 1 }))).toBe(hidden);
  });

  it("counts more for more sides", () => {
    const grid = createSquareGrid(10, 10);
    const sides = (n: number) => estimateSvgBytes(evaluateScene(grid, { layers: [{ shape: "polygon", formulas: { sides: String(n) } }] }, { seed: 1 }));
    expect(sides(64)).toBeGreaterThan(sides(6) * 3);
  });
});

describe("describeSvgRisk", () => {
  const grid = (cols: number, rows: number) => ({ cols, rows });

  it("is ok for a small SVG, with a summary", () => {
    expect(describeSvgRisk(grid(20, 20), 1_400_000)).toEqual({ level: "ok", summary: "about 1.4 MB (400 cells)", message: null });
  });

  it("warns above the comfortable cell count (150 x 150 is still fine)", () => {
    expect(describeSvgRisk(grid(150, 150), 1_000_000).level).toBe("ok");
    const r = describeSvgRisk(grid(151, 150), 1_000_000);
    expect(r.level).toBe("warn");
    expect(r.summary).toBe("about 1.0 MB (22,650 cells)");
    expect(r.message).toMatch(/^Large SVG: about 1\.0 MB\./);
    expect(r.message).toMatch(/slow to open/);
  });

  it("warns above the byte threshold even for a small grid", () => {
    expect(describeSvgRisk(grid(10, 10), SVG_WARN_BYTES).level).toBe("ok");
    expect(describeSvgRisk(grid(10, 10), SVG_WARN_BYTES + 1).level).toBe("warn");
  });

  it("blocks above the hard ceiling and says what to do", () => {
    expect(describeSvgRisk(grid(100, 100), SVG_MAX_BYTES).level).toBe("warn");
    const r = describeSvgRisk(grid(100, 100), SVG_MAX_BYTES + 1);
    expect(r.level).toBe("blocked");
    expect(r.message).toBe(
      "This SVG would be about 200.0 MB, over the 200.0 MB limit, so it will not be created (it would take very long and could freeze the page). Use fewer cells or layers, or export a PNG."
    );
    expect(describeSvgRisk(grid(100, 100), 300_000_000).message).toMatch(/about 300\.0 MB, over the 200\.0 MB limit/);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/export/svgRisk.test.ts < /dev/null`
Expected: FAIL, cannot resolve `./svgRisk`.

- [ ] **Step 3: Implement** `packages/core/src/export/svgRisk.ts`

```ts
import type { Grid } from "../grid/types";
import type { EvaluatedScene } from "../scene";
import { formatBytes } from "./format";
import type { ExportRisk } from "./size";

/** An SVG of more cells than this (150 x 150) gets a warning. It is still exported. */
export const SVG_COMFORT_CELLS = 22_500;

/** An SVG estimated above this many bytes (20 MB) gets a warning. */
export const SVG_WARN_BYTES = 20_000_000;

/**
 * An SVG estimated above this many bytes (200 MB, about 1,000,000 elements) is refused. The writer works in one
 * synchronous pass, so this bounds how long a page can be frozen; no browser or editor opens such a file anyway.
 * The estimate stays within 1.8 x of the real size (tested), far below the JavaScript string limit.
 */
export const SVG_MAX_BYTES = 200_000_000;

// Byte costs per element at 3 decimals, rounded up a little. A polygon is its tag and colour attributes plus
// about 16 bytes per vertex ("1234.567,1234.567 "); a stroke element adds the stroke attributes.
const FIXED = 400;
const GROUP = 90;
const POLYGON_FILL = 60;
const POLYGON_STROKE = 95;
const CIRCLE_FILL = 70;
const CIRCLE_STROKE = 110;
const PER_VERTEX = 16;

/**
 * Estimate the size of the SVG `renderSceneToSvg` would write, in bytes, without writing it. It walks the
 * records once (no geometry), so it takes a few milliseconds even for hundreds of thousands of records. It counts
 * a fill element and a stroke element per cell whenever the properties say they would show, so it errs high
 * (a centred stroke is really one element, and a clamped stroke may vanish).
 */
export function estimateSvgBytes(scene: EvaluatedScene): number {
  let total = FIXED + scene.layers.length * GROUP;
  for (const layer of scene.layers) {
    const polygon = layer.shape === "polygon";
    for (const { values } of layer.records) {
      if (!(values.visible > 0.5) || !(values.size > 0)) continue;
      const fill = values.fillAlpha > 0;
      const stroke = values.strokeAlpha > 0 && values.strokeWidth > 0;
      if (!fill && !stroke) continue;
      const sides = Number.isFinite(values.sides) ? Math.min(Math.max(Math.round(values.sides), 3), 64) : 6;
      const vertices = polygon ? sides * PER_VERTEX : 0;
      if (fill) total += (polygon ? POLYGON_FILL : CIRCLE_FILL) + vertices;
      if (stroke) total += (polygon ? POLYGON_STROKE : CIRCLE_STROKE) + vertices;
    }
  }
  return total;
}

/** Judge an SVG estimate: warn for a large cell count or size, block above the hard ceiling. */
export function describeSvgRisk(grid: Pick<Grid, "cols" | "rows">, estimatedBytes: number): ExportRisk {
  const cells = grid.cols * grid.rows;
  const size = formatBytes(estimatedBytes);
  const summary = `about ${size} (${cells.toLocaleString("en-US")} cells)`;
  if (estimatedBytes > SVG_MAX_BYTES) {
    return {
      level: "blocked",
      summary,
      message: `This SVG would be about ${size}, over the ${formatBytes(SVG_MAX_BYTES)} limit, so it will not be created (it would take very long and could freeze the page). Use fewer cells or layers, or export a PNG.`,
    };
  }
  if (cells > SVG_COMFORT_CELLS || estimatedBytes > SVG_WARN_BYTES) {
    return {
      level: "warn",
      summary,
      message: `Large SVG: about ${size}. It may take a while to create and may be slow to open in a browser or an editor. A PNG is much lighter at this size.`,
    };
  }
  return { level: "ok", summary, message: null };
}
```

- [ ] **Step 4: Run the new tests**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/export/svgRisk.test.ts < /dev/null`
Expected: pass. If the shipped-preset ratio test fails (estimate under 0.9 x or over 1.8 x of the real size), print the actual and estimated sizes with a temporary `console.log`, adjust the byte constants above so the ratio is between about 1.0 and 1.4 for all four presets, remove the log, and note the new constants in an "As built" line. Do not widen the test range.

- [ ] **Step 5: Export from the index**

Add to `packages/core/src/index.ts`:

```ts
export { SVG_COMFORT_CELLS, SVG_WARN_BYTES, SVG_MAX_BYTES, estimateSvgBytes, describeSvgRisk } from "./export/svgRisk";
```

- [ ] **Step 6: Update the export test to the final list**

The "exports exactly the intended runtime set" array in `packages/core/src/index.test.ts` must now be exactly (UTF-16 sort order):

```ts
    expect(Object.keys(core).sort()).toEqual([
      "BUILTIN_VARIABLES",
      "CONSTANT_DOCS",
      "CONSTANT_VALUES",
      "DEFAULT_BACKGROUND",
      "EXPORT_WIDTH_PRESETS",
      "FUNCTION_ARITY",
      "FUNCTION_DOCS",
      "FormulaError",
      "HEX_VARIABLES",
      "MAX_CELLS",
      "MAX_EXPORT_AREA",
      "MAX_EXPORT_SIDE",
      "MAX_EXPORT_WIDTH",
      "MIN_EXPORT_WIDTH",
      "PRESET_LIMITS",
      "PRESET_VERSION",
      "PROPERTY_DEFAULTS",
      "PipelineError",
      "SAFE_EXPORT_AREA",
      "SHIPPED_PRESETS",
      "SVG_COMFORT_CELLS",
      "SVG_MAX_BYTES",
      "SVG_WARN_BYTES",
      "VARIABLE_DOCS",
      "compileFormula",
      "createFunctions",
      "createHexGrid",
      "createNoise",
      "createSquareGrid",
      "describeExportRisk",
      "describeSvgRisk",
      "estimateSvgBytes",
      "evaluateGrid",
      "evaluateScene",
      "exportSize",
      "getProperty",
      "getShape",
      "hsla",
      "listProperties",
      "listShapes",
      "parseExportWidth",
      "parsePreset",
      "polygonVertices",
      "renderScene",
      "renderSceneToSvg",
      "resolveGeometry",
      "serializePreset",
    ]);
```

Also add a small check to the same file's "exports the remaining runtime values" test:

```ts
    expect(core.MAX_EXPORT_SIDE).toBe(16384);
    expect(core.SVG_MAX_BYTES).toBe(200_000_000);
```

- [ ] **Step 7: Run all core tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass. Record the core total in an "As built" line (264 plus the new tests).

- [ ] **Step 8: Commit**

```bash
git status --short
git add packages/core
git commit -m "feat(core): SVG size estimate and risk levels"
```

---

### Task 5: Web file helpers, fake canvas `toBlob`, and the shared preset name

> **As built:** the plan's code compiled and passed unchanged; no deviations. `safeFileName` as written here only matched exact reserved base names (as in Phase 4a); the review fix 36a28e0 added NFKD normalisation (accents dropped) and dotted reserved names (CON.x, COM1.v2), and `downloadBlob` keeps the 1000 ms revoke (`downloadText` now delegates to it). No test file for `PresetsPanel` renders it directly, so none needed the new props. Web is now 317 tests (311 + 6: 2 safeFileName, 1 downloadBlob, 3 fake canvas); core stays 325.

**Files:**
- Modify: `packages/web/src/files.ts`, `files.test.ts`, `test/fakeCanvas.ts`, `test/setup.ts`, `App.tsx`, `components/PresetsPanel.tsx`
- Create: `packages/web/src/test/fakeCanvas.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `packages/web/src/files.test.ts` (add `downloadBlob` to its import from `./files`):

```ts
describe("safeFileName with an extension and fallback", () => {
  it("builds image names", () => {
    expect(safeFileName("My scene!", ".png", "image")).toBe("My-scene.png");
    expect(safeFileName("  ../x  ", ".svg", "image")).toBe("x.svg");
    expect(safeFileName("", ".png", "image")).toBe("image.png");
    expect(safeFileName(undefined, ".svg", "image")).toBe("image.svg");
    expect(safeFileName("???", ".png", "image")).toBe("image.png");
    expect(safeFileName("CON", ".png", "image")).toBe("image-CON.png");
  });
  it("keeps the JSON defaults", () => {
    expect(safeFileName("a")).toBe("a.gcc.json");
    expect(safeFileName("")).toBe("preset.gcc.json");
    expect(safeFileName("nul")).toBe("preset-nul.gcc.json");
  });
});

describe("downloadBlob", () => {
  it("downloads the blob itself under the file name and revokes the URL after 1000 ms", () => {
    vi.useFakeTimers();
    try {
      const created: Blob[] = [];
      URL.createObjectURL = vi.fn((b: Blob) => { created.push(b); return "blob:img"; });
      URL.revokeObjectURL = vi.fn();
      const clicks: { download: string; href: string }[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        clicks.push({ download: this.download, href: this.href });
      });
      const blob = new Blob(["x"], { type: "image/png" });
      downloadBlob("a.png", blob);
      expect(clicks).toEqual([{ download: "a.png", href: "blob:img" }]);
      expect(created[0]).toBe(blob);
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:img");
      expect(document.querySelector("a[download]")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});
```

Create `packages/web/src/test/fakeCanvas.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { readFileText } from "../files";
import { canvasBehavior, contextOf } from "./fakeCanvas";

const toBlob = (canvas: HTMLCanvasElement, type?: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type));

describe("fake canvas", () => {
  it("encodes a fake PNG that records the size at the time of the call", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 30;
    canvas.height = 20;
    const pending = toBlob(canvas, "image/png");
    canvas.width = 0;
    const blob = await pending;
    expect(await readFileText(blob!)).toBe("fake-png 30x20 image/png");
    expect(blob!.type).toBe("image/png");
  });

  it("can be told to fail", async () => {
    const canvas = document.createElement("canvas");
    canvasBehavior.toBlobNull = true;
    expect(await toBlob(canvas, "image/png")).toBeNull();
    canvasBehavior.toBlobNull = false;
    canvasBehavior.noContext = true;
    expect(canvas.getContext("2d")).toBeNull();
  });

  it("reads back an opaque pixel unless the canvas is dead, and the switches reset after each test", () => {
    const canvas = document.createElement("canvas");
    expect(canvasBehavior).toEqual({ toBlobNull: false, noContext: false, deadCanvas: false });
    const ctx = contextOf(canvas) as unknown as CanvasRenderingContext2D;
    expect(ctx.getImageData(0, 0, 1, 1).data[3]).toBe(255);
    canvasBehavior.deadCanvas = true;
    expect(ctx.getImageData(0, 0, 1, 1).data[3]).toBe(0);
  });
});
```

(The third test also proves `setup.ts` resets the switches: the second test leaves `toBlobNull`/`noContext` changed and the third starts with all false only if `afterEach` resets them. Vitest runs the tests of a file in order.)

- [ ] **Step 2: Run to see them fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/files.test.ts src/test/fakeCanvas.test.ts < /dev/null`
Expected: FAIL (`downloadBlob`, `canvasBehavior` do not exist; the extension arguments are ignored).

- [ ] **Step 3: Implement `files.ts`**

Replace `safeFileName` and `downloadText` in `packages/web/src/files.ts` with: (superseded in the review fix 36a28e0: the code below is the final version, with NFKD normalisation and dotted reserved names; the original used an exact-match regex and no normalisation)

```ts
/**
 * `<name><extension>` (default `.gcc.json`) with anything unsafe for a file name replaced by "-"; `fallback`
 * (default "preset") when nothing usable is left, and as a prefix for names Windows reserves.
 */
export function safeFileName(name: string | undefined, extension = ".gcc.json", fallback = "preset"): string {
  const base = (name ?? "")
    .normalize("NFKD")
    .replace(/p{M}+/gu, "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 60)
    .replace(/[-.]+$/g, "");
  // Windows treats a name as the device when the part before the FIRST dot is reserved: CON, NUL.x, COM1.v2.
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(..*)?$/i.test(base);
  return `${base === "" ? fallback : reserved ? `${fallback}-${base}` : base}${extension}`;
}

/** Offer `blob` as a file download through a temporary link. */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000); // give the browser time to start the download
}

/** Offer `text` as a file download through a temporary link. */
export function downloadText(filename: string, text: string, mime = "application/json"): void {
  downloadBlob(filename, new Blob([text], { type: mime }));
}
```

(`readFileText` stays as it is.)

- [ ] **Step 4: Extend the fake canvas**

In `packages/web/src/test/fakeCanvas.ts`:

Add `getImageData` to the object returned by `makeFakeContext()` (after `stroke: vi.fn(),`):

```ts
    /** One opaque black pixel, or a transparent one when `canvasBehavior.deadCanvas` is set (a canvas that failed silently). */
    getImageData: vi.fn((_x: number, _y: number, _w: number, _h: number) => ({
      data: Uint8ClampedArray.of(0, 0, 0, canvasBehavior.deadCanvas ? 0 : 255),
    })),
```

Add above `makeFakeContext` (it is referenced lazily, so order only matters for readability):

```ts
/** Switches that make the fake canvas fail like a real browser can. `setup.ts` resets them after every test. */
export const canvasBehavior = { toBlobNull: false, noContext: false, deadCanvas: false };

export function resetCanvasBehavior(): void {
  canvasBehavior.toBlobNull = false;
  canvasBehavior.noContext = false;
  canvasBehavior.deadCanvas = false;
}
```

Replace `installFakeCanvas` with:

```ts
/** Make `canvas.getContext("2d")` return a per-canvas fake and `canvas.toBlob` produce a fake PNG. Call once from the test setup. */
export function installFakeCanvas(): void {
  contexts = new WeakMap();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    if (canvasBehavior.noContext) return null;
    let ctx = contexts.get(this);
    if (!ctx) {
      ctx = makeFakeContext();
      contexts.set(this, ctx);
    }
    return ctx;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
  // jsdom's toBlob is "not implemented". The fake blob's text records the size at the time of the call.
  HTMLCanvasElement.prototype.toBlob = function (this: HTMLCanvasElement, callback: BlobCallback, type?: string) {
    const mime = type ?? "image/png";
    const blob = canvasBehavior.toBlobNull ? null : new Blob([`fake-png ${this.width}x${this.height} ${mime}`], { type: mime });
    queueMicrotask(() => callback(blob)); // a microtask: it keeps working under fake timers
  };
}
```

In `packages/web/src/test/setup.ts` change the import to `import { installFakeCanvas, resetCanvasBehavior } from "./fakeCanvas";` and the afterEach to:

```ts
afterEach(() => {
  cleanup();
  window.localStorage.clear(); // no test may see another test's saved presets or draft
  resetCanvasBehavior();
});
```

- [ ] **Step 5: Lift the preset name into `App`**

`packages/web/src/components/PresetsPanel.tsx`: add to `Props`:

```ts
  /** The preset name typed in the panel; shared with the Export image panel for file names. */
  name: string;
  onNameChange: (name: string) => void;
```

change the signature to `export function PresetsPanel({ state, dispatch, store, name, onNameChange: setName, startupNotice = null, autosaveNote = null }: Props) {` and delete the line `const [name, setName] = useState("");`. (`useState` stays imported: it is used for `listing`, `message` and `undo`.)

`packages/web/src/App.tsx`: add `const [name, setName] = useState("");` after the `store`/`draft` state lines and change the panel line to:

```tsx
          <PresetsPanel state={state} dispatch={dispatch} store={store} name={name} onNameChange={setName} startupNotice={draft.notice} autosaveNote={autosaveNote} />
```

- [ ] **Step 6: Run all web tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass (311 existing plus the new ones; none of the existing tests changed).

- [ ] **Step 7: Commit**

```bash
git status --short
git add packages/web
git commit -m "feat(web): file helpers for images, fake canvas toBlob, shared preset name"
```

---

### Task 6: Web export modules: scheduler, pending-frame rule, PNG, SVG, settings

**Files (all new, under `packages/web/src/export/`):** `errors.ts`, `scheduler.ts`, `scheduler.test.ts`, `frameForExport.ts`, `frameForExport.test.ts`, `png.ts`, `png.test.ts`, `svg.ts`, `svg.test.ts`, `settings.ts`, `settings.test.ts`

> **As built:** the plan's code compiled and passed unchanged; no deviations (the `vi.doMock("@gcc/core")` tests in `svg.test.ts` apply as written). Web is now 343 tests (317 + 26: 3 scheduler, 5 frameForExport, 10 png, 4 svg, 4 settings); core stays 325.

- [ ] **Step 1: Write the failing tests**

`packages/web/src/export/scheduler.test.ts`:

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scheduler } from "./scheduler";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("scheduler.nextPaint", () => {
  it("waits for an animation frame, then one more tick", async () => {
    let frame: (() => void) | undefined;
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => { frame = cb; return 1; });
    let done = false;
    void scheduler.nextPaint().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(50);
    expect(done).toBe(false); // no frame yet
    frame!();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });

  it("does not wait forever in a background tab (no animation frames): a fallback timer resolves it", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 1); // never calls back
    let done = false;
    void scheduler.nextPaint().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(99);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });

  it("works without requestAnimationFrame", async () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    let done = false;
    void scheduler.nextPaint().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });
});
```

`packages/web/src/export/frameForExport.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { computeFrame, type FrameResult } from "../evaluate";
import { initialState, reducer } from "../state/editorState";
import { frameForExport } from "./frameForExport";

const input = initialState();
const shown = computeFrame(input);

describe("frameForExport", () => {
  it("reuses the shown result when nothing is pending, without evaluating again", () => {
    const compute = vi.fn();
    expect(frameForExport(input, shown, false, compute)).toBe(shown);
    expect(compute).not.toHaveBeenCalled();
  });

  it("returns a shown error as it is (nothing pending)", () => {
    const failed: FrameResult = { ok: false, error: "layer 1: nope" };
    const compute = vi.fn();
    expect(frameForExport(input, failed, false, compute)).toBe(failed);
    expect(compute).not.toHaveBeenCalled();
  });

  it("evaluates the current input when the shown result is stale", () => {
    const fresh: FrameResult = { ok: false, error: "fresh" };
    const compute = vi.fn(() => fresh);
    expect(frameForExport(input, shown, true, compute)).toBe(fresh);
    expect(compute).toHaveBeenCalledTimes(1);
    expect(compute).toHaveBeenCalledWith(input);
  });

  it("with the real evaluation, a pending edit exports the new grid, not the shown one", () => {
    const edited = reducer(reducer(input, { type: "setCols", text: "60" }), { type: "setRows", text: "60" });
    const r = frameForExport(edited, shown, true);
    expect(r.ok && [r.frame.grid.cols, r.frame.grid.rows]).toEqual([60, 60]);
    expect(shown.ok && shown.frame.grid.cols).toBe(20);
  });

  it("refuses a pending edit that is an error, instead of falling back to the last good image", () => {
    const broken = reducer(input, { type: "setFormula", index: 0, property: "size", text: "nope(" });
    const r = frameForExport(broken, shown, true);
    expect(r.ok).toBe(false);
  });
});
```

`packages/web/src/export/png.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { createSquareGrid, evaluateScene } from "@gcc/core";
import { readFileText } from "../files";
import { canvasBehavior, contextOf } from "../test/fakeCanvas";
import { ExportError } from "./errors";
import { renderPng } from "./png";

const frameOf = (cols = 4, rows = 2) => {
  const grid = createSquareGrid(cols, rows);
  return { grid, scene: evaluateScene(grid, { layers: [{ shape: "polygon" }] }, { seed: 1 }) };
};

describe("renderPng", () => {
  it("renders at the requested width with the grid aspect and returns a PNG blob", async () => {
    const canvas = document.createElement("canvas");
    const r = await renderPng(frameOf(4, 2), { widthPx: 400, transparent: false }, () => canvas);
    expect([r.width, r.height]).toEqual([400, 200]);
    expect(r.blob.type).toBe("image/png");
    expect(await readFileText(r.blob)).toBe("fake-png 400x200 image/png");
    const ctx = contextOf(canvas);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 400, 200);
    expect(ctx.fill).toHaveBeenCalledTimes(8);
  });

  it("scales the drawing with the size (coordinates are in target pixels)", async () => {
    const canvas = document.createElement("canvas");
    await renderPng(frameOf(1, 1), { widthPx: 300, transparent: false }, () => canvas);
    expect(contextOf(canvas).translate).toHaveBeenCalledWith(150, 150);
  });

  it("skips the background fill when transparent", async () => {
    const canvas = document.createElement("canvas");
    await renderPng(frameOf(), { widthPx: 400, transparent: true }, () => canvas);
    expect(contextOf(canvas).fillRect).not.toHaveBeenCalled();
    expect(contextOf(canvas).fill).toHaveBeenCalled();
  });

  it("releases the canvas memory afterwards", async () => {
    const canvas = document.createElement("canvas");
    await renderPng(frameOf(), { widthPx: 400, transparent: false }, () => canvas);
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });

  it("refuses a size over the browser limits without creating a canvas", async () => {
    const create = vi.fn(() => document.createElement("canvas"));
    await expect(renderPng(frameOf(1, 100), { widthPx: 3840, transparent: false }, create)).rejects.toThrow(ExportError);
    await expect(renderPng(frameOf(1, 100), { widthPx: 3840, transparent: false }, create)).rejects.toThrow(/no side may be longer than 16384 px/);
    expect(create).not.toHaveBeenCalled();
  });

  it("explains a canvas that cannot be created, and still releases it", async () => {
    const canvas = document.createElement("canvas");
    canvasBehavior.noContext = true;
    await expect(renderPng(frameOf(), { widthPx: 400, transparent: false }, () => canvas)).rejects.toThrow(/browser could not create an image this large/);
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });

  it("explains a toBlob that returns null", async () => {
    const canvas = document.createElement("canvas");
    canvasBehavior.toBlobNull = true;
    await expect(renderPng(frameOf(), { widthPx: 400, transparent: false }, () => canvas)).rejects.toThrow(/browser could not create an image this large/);
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });

  it("detects a canvas that silently failed (the opaque background reads back transparent)", async () => {
    canvasBehavior.deadCanvas = true;
    await expect(renderPng(frameOf(), { widthPx: 400, transparent: false }, () => document.createElement("canvas"))).rejects.toThrow(/browser could not create an image this large/);
  });

  it("does not run the read-back check for a transparent export (alpha 0 is correct there)", async () => {
    canvasBehavior.deadCanvas = true;
    const r = await renderPng(frameOf(), { widthPx: 400, transparent: true }, () => document.createElement("canvas"));
    expect(r.width).toBe(400);
  });

  it("turns an error thrown while drawing into an ExportError and releases the canvas", async () => {
    const canvas = document.createElement("canvas");
    contextOf(canvas).fillRect.mockImplementation(() => { throw new Error("boom"); });
    await expect(renderPng(frameOf(), { widthPx: 400, transparent: false }, () => canvas)).rejects.toThrow("Could not draw the image: boom");
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });
});
```

`packages/web/src/export/svg.test.ts`:

```ts
import { describe, expect, it, vi } from "vitest";
import { createSquareGrid, evaluateScene } from "@gcc/core";
import { readFileText } from "../files";
import { buildSvg } from "./svg";

const frameOf = (cols = 3, rows = 2) => {
  const grid = createSquareGrid(cols, rows);
  return { grid, scene: evaluateScene(grid, { layers: [{ shape: "polygon", formulas: { strokeWidth: "0.1" } }] }, { seed: 1 }) };
};

describe("buildSvg", () => {
  it("returns the SVG text and a blob with the right type and size", async () => {
    const r = buildSvg(frameOf(), { widthPx: 600, transparent: false, title: "My scene" });
    expect(r.text.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg ')).toBe(true);
    expect(r.text).toContain('width="600" height="400"');
    expect(r.text).toContain("<title>My scene</title>");
    expect(r.text).toContain("<rect ");
    expect(r.blob.type).toBe("image/svg+xml");
    expect(r.bytes).toBe(r.blob.size);
    expect(await readFileText(r.blob)).toBe(r.text);
  });

  it("omits the background rect when transparent", () => {
    expect(buildSvg(frameOf(), { widthPx: 600, transparent: true }).text).not.toContain("<rect ");
  });
});

describe("buildSvg limits", () => {
  it("refuses an SVG over the hard ceiling with the explanation, without writing it", async () => {
    vi.resetModules();
    vi.doMock("@gcc/core", async (orig) => ({ ...(await orig<typeof import("@gcc/core")>()), estimateSvgBytes: () => 300_000_000 }));
    const { buildSvg: guarded } = await import("./svg");
    let failure: Error | undefined;
    try {
      guarded(frameOf(), { widthPx: 600, transparent: false });
    } catch (err) {
      failure = err as Error;
    }
    // Checked by name: resetModules gave the re-imported module its own ExportError class.
    expect(failure?.name).toBe("ExportError");
    expect(failure?.message).toMatch(/over the 200\.0 MB limit/);
    vi.doUnmock("@gcc/core");
  });

  it("still exports a large SVG (warn level) without refusing", async () => {
    vi.resetModules();
    vi.doMock("@gcc/core", async (orig) => ({ ...(await orig<typeof import("@gcc/core")>()), estimateSvgBytes: () => 50_000_000 }));
    const { buildSvg: guarded } = await import("./svg");
    expect(guarded(frameOf(), { widthPx: 600, transparent: false }).text).toContain("<svg");
    vi.doUnmock("@gcc/core");
  });
});
```

`packages/web/src/export/settings.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { MemoryStorage } from "../test/memoryStorage";
import { DEFAULT_EXPORT_SETTINGS, EXPORT_SETTINGS_KEY, loadExportSettings, saveExportSettings } from "./settings";

describe("export settings", () => {
  it("starts with the defaults", () => {
    expect(loadExportSettings(new MemoryStorage())).toEqual({ width: 1080, transparent: false });
    expect(DEFAULT_EXPORT_SETTINGS).toEqual({ width: 1080, transparent: false });
    expect(loadExportSettings(null)).toEqual(DEFAULT_EXPORT_SETTINGS);
  });

  it("round-trips under a versioned key", () => {
    const mem = new MemoryStorage();
    expect(saveExportSettings(mem, { width: 3840, transparent: true })).toBe(true);
    expect(EXPORT_SETTINGS_KEY).toBe("gcc.export.v1");
    expect(JSON.parse(mem.getItem(EXPORT_SETTINGS_KEY)!)).toEqual({ version: 1, width: 3840, transparent: true });
    expect(loadExportSettings(mem)).toEqual({ width: 3840, transparent: true });
  });

  it("falls back field by field for invalid data", () => {
    const mem = new MemoryStorage();
    mem.setItem(EXPORT_SETTINGS_KEY, JSON.stringify({ version: 1, width: 10, transparent: true }));
    expect(loadExportSettings(mem)).toEqual({ width: 1080, transparent: true });
    mem.setItem(EXPORT_SETTINGS_KEY, JSON.stringify({ version: 1, width: 5000.5, transparent: "yes" }));
    expect(loadExportSettings(mem)).toEqual(DEFAULT_EXPORT_SETTINGS);
    mem.setItem(EXPORT_SETTINGS_KEY, JSON.stringify({ version: 2, width: 3840, transparent: true }));
    expect(loadExportSettings(mem)).toEqual(DEFAULT_EXPORT_SETTINGS);
    mem.setItem(EXPORT_SETTINGS_KEY, "{ nope");
    expect(loadExportSettings(mem)).toEqual(DEFAULT_EXPORT_SETTINGS);
    mem.setItem(EXPORT_SETTINGS_KEY, "null");
    expect(loadExportSettings(mem)).toEqual(DEFAULT_EXPORT_SETTINGS);
  });

  it("copes with blocked or full storage", () => {
    const mem = new MemoryStorage();
    mem.failWrites = true;
    expect(saveExportSettings(mem, { width: 2160, transparent: false })).toBe(false);
    expect(saveExportSettings(null, { width: 2160, transparent: false })).toBe(false);
    mem.failReads = true;
    expect(loadExportSettings(mem)).toEqual(DEFAULT_EXPORT_SETTINGS);
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/export < /dev/null`
Expected: FAIL, the modules do not exist.

- [ ] **Step 3: Implement the modules**

`packages/web/src/export/errors.ts`:

```ts
/** A failure with a message that is safe to show the user as it is. */
export class ExportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ExportError";
  }
}
```

`packages/web/src/export/scheduler.ts`:

```ts
/**
 * Timing helpers kept in an object so tests can replace them (`vi.spyOn(scheduler, "nextPaint")`).
 */
export const scheduler = {
  /**
   * Resolve once the browser has had a chance to paint: after an animation frame and one more task. Falls back
   * to a 100 ms timer when frames do not run (a background tab), so an export never waits for the tab to be shown.
   */
  nextPaint(): Promise<void> {
    return new Promise<void>((resolve) => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(fallback);
        resolve();
      };
      const fallback = setTimeout(finish, 100);
      if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => setTimeout(finish, 0));
      else setTimeout(finish, 0);
    });
  },
};
```

`packages/web/src/export/frameForExport.ts`:

```ts
import { computeFrame, type FrameInput, type FrameResult } from "../evaluate";

/**
 * The frame to export: always the one for the CURRENT editor input.
 * - Not pending: the shown result is for the current input, so it is reused (no second evaluation; the scene
 *   was already evaluated for the screen). A shown error is returned as it is.
 * - Pending (a large grid is mid-debounce): the shown result is stale, so the current input is evaluated now.
 *   If that is an error, the caller refuses the export; the last good image is never exported.
 */
export function frameForExport(
  input: FrameInput,
  shown: FrameResult,
  pending: boolean,
  compute: (input: FrameInput) => FrameResult = computeFrame
): FrameResult {
  return pending ? compute(input) : shown;
}
```

`packages/web/src/export/png.ts`:

```ts
import { describeExportRisk, exportSize, renderScene, type EvaluatedScene, type Grid } from "@gcc/core";
import { ExportError } from "./errors";

const TOO_BIG = "The browser could not create an image this large. Choose a smaller width.";

export interface PngResult {
  blob: Blob;
  width: number;
  height: number;
}

/**
 * Render the scene to a PNG at `widthPx` wide (the height follows the grid aspect) through an off-screen canvas.
 * The existing frame is reused: nothing is evaluated here. Throws ExportError with a readable message when the
 * size is over the browser limits or the browser fails (no context, a drawing error, a canvas that silently
 * failed, `toBlob` returning null). The canvas is shrunk to 0 x 0 afterwards, success or not, to release its memory.
 */
export async function renderPng(
  frame: { grid: Grid; scene: EvaluatedScene },
  opts: { widthPx: number; transparent: boolean },
  createCanvas: () => HTMLCanvasElement = () => document.createElement("canvas")
): Promise<PngResult> {
  const size = exportSize(frame.grid, opts.widthPx);
  const risk = describeExportRisk(size);
  if (risk.level === "blocked") throw new ExportError(risk.message ?? TOO_BIG);

  const canvas = createCanvas();
  try {
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ExportError(TOO_BIG);
    try {
      renderScene(ctx, frame.grid, frame.scene, size.width, size.height, { skipBackground: opts.transparent });
    } catch (err) {
      throw new ExportError(`Could not draw the image: ${err instanceof Error ? err.message : String(err)}`);
    }
    // An opaque export starts with a fully opaque background; if the corner reads back transparent, the canvas failed silently.
    if (!opts.transparent && !isOpaqueAtCorner(ctx)) throw new ExportError(TOO_BIG);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new ExportError(TOO_BIG);
    return { blob, width: size.width, height: size.height };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function isOpaqueAtCorner(ctx: CanvasRenderingContext2D): boolean {
  try {
    return ctx.getImageData(0, 0, 1, 1).data[3] === 255;
  } catch {
    return false;
  }
}
```

`packages/web/src/export/svg.ts`:

```ts
import { describeSvgRisk, estimateSvgBytes, renderSceneToSvg, type EvaluatedScene, type Grid } from "@gcc/core";
import { ExportError } from "./errors";

export interface SvgExport {
  text: string;
  blob: Blob;
  bytes: number;
}

/**
 * Write the scene as an SVG blob. Refuses (ExportError) above the hard size ceiling before writing anything;
 * larger-than-comfortable SVGs are allowed (the panel warns about them). `widthPx` is the nominal size.
 */
export function buildSvg(
  frame: { grid: Grid; scene: EvaluatedScene },
  opts: { widthPx: number; transparent: boolean; title?: string }
): SvgExport {
  const risk = describeSvgRisk(frame.grid, estimateSvgBytes(frame.scene));
  if (risk.level === "blocked") throw new ExportError(risk.message ?? "This SVG is too large to create.");
  let text: string;
  try {
    text = renderSceneToSvg(frame.grid, frame.scene, { width: opts.widthPx, transparent: opts.transparent, title: opts.title });
  } catch (err) {
    throw new ExportError(`Could not create the SVG: ${err instanceof Error ? err.message : String(err)}`);
  }
  const blob = new Blob([text], { type: "image/svg+xml" });
  return { text, blob, bytes: blob.size };
}
```

`packages/web/src/export/settings.ts`:

```ts
import { MAX_EXPORT_WIDTH, MIN_EXPORT_WIDTH } from "@gcc/core";
import type { StorageLike } from "../storage/presetStore";

export const EXPORT_SETTINGS_KEY = "gcc.export.v1";

export interface ExportSettings {
  /** PNG width in pixels, and the SVG's nominal width. */
  width: number;
  transparent: boolean;
}

export const DEFAULT_EXPORT_SETTINGS: Readonly<ExportSettings> = Object.freeze({ width: 1080, transparent: false });

/** The saved settings, each field falling back to its default when missing or invalid. Never throws. */
export function loadExportSettings(storage: StorageLike | null): ExportSettings {
  const defaults = { ...DEFAULT_EXPORT_SETTINGS };
  if (!storage) return defaults;
  let data: unknown;
  try {
    const raw = storage.getItem(EXPORT_SETTINGS_KEY);
    if (raw === null) return defaults;
    data = JSON.parse(raw);
  } catch {
    return defaults;
  }
  if (data === null || typeof data !== "object" || (data as { version?: unknown }).version !== 1) return defaults;
  const { width, transparent } = data as { width?: unknown; transparent?: unknown };
  return {
    width: typeof width === "number" && Number.isInteger(width) && width >= MIN_EXPORT_WIDTH && width <= MAX_EXPORT_WIDTH ? width : defaults.width,
    transparent: typeof transparent === "boolean" ? transparent : defaults.transparent,
  };
}

/** Save the settings; false when storage is unavailable, blocked or full. */
export function saveExportSettings(storage: StorageLike | null, settings: ExportSettings): boolean {
  if (!storage) return false;
  try {
    storage.setItem(EXPORT_SETTINGS_KEY, JSON.stringify({ version: 1, width: settings.width, transparent: settings.transparent }));
    return true;
  } catch {
    return false;
  }
}
```

- [ ] **Step 4: Run the export tests, then everything**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/export < /dev/null`
Expected: pass. Notes: in `png.test.ts` the "1 x 100 grid at 3840" case has height 384,000, which is blocked, and `contextOf(canvas).fillRect.mockImplementation` uses the fake's `vi.fn`. In `svg.test.ts` the `vi.doMock` tests re-import `./svg` so the mocked `estimateSvgBytes` is used; if `vi.doMock` of a workspace package does not apply, mock with `vi.mock("@gcc/core", ...)` hoisted in a separate file instead and report the change as an "As built" note.

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass.

- [ ] **Step 5: Commit**

```bash
git status --short
git add packages/web
git commit -m "feat(web): PNG and SVG export modules, pending-frame rule and settings storage"
```

---

### Task 7: The "Export image" panel

> **As built:** two deviations. (1) The plan's first test asserted `getAllByRole("status")` has length 1 ("the warnings line"), but `StatusBar` renders its `role="status"` only while there are warnings, so the default scene has none; the test now asserts `queryAllByRole("status")` has length 0 (the panel adds none). (2) `ExportPanel.run` also guards with a `useRef` flag set synchronously, so two clicks in the same tick cannot start two exports (the `busy` state alone updates only after render). No new timing dependence: the pending tests use fake timers as written. Web is now 371 tests (343 + 28: 22 panel, 3 pending, 3 SVG risk); core stays 325.
>
> **Review fixes (Tasks 5-7):** `safeFileName` now treats a name as reserved when the part before the first dot is a device name (`con.v2`, `NUL.x`, `COM1.v2`; `console` and `my.con` are not), and normalises with NFKD, dropping combining marks, before the ASCII filter ("café" gives "cafe"; "日本語" still falls back). `App` initialises the preset name from the restored draft (`draft.preset?.name`). `ExportPanel` clears the "Exported ..." message when the frame input or the preset name changes. Web is now 377 tests (371 + 6). Limits of the jsdom tests: the fake canvas's `getImageData` does not reflect drawing, and browser limits are not simulated; those are covered by Task 8's real-browser checks.

**Files:**
- Create: `packages/web/src/components/ExportPanel.tsx`, `ExportPanel.test.tsx`, `ExportPanel.pending.test.tsx`, `ExportPanel.svgRisk.test.tsx`
- Modify: `packages/web/src/App.tsx`

- [ ] **Step 1: Write the failing tests** `packages/web/src/components/ExportPanel.test.tsx`

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { exportSize, createHexGrid } from "@gcc/core";
import { App } from "../App";
import { EXPORT_SETTINGS_KEY } from "../export/settings";
import { scheduler } from "../export/scheduler";
import { readFileText } from "../files";
import { createPresetStore } from "../storage/presetStore";
import { canvasBehavior } from "../test/fakeCanvas";
import { MemoryStorage } from "../test/memoryStorage";

let blobs: Blob[];
let clicks: string[];
beforeEach(() => {
  blobs = [];
  clicks = [];
  URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return "blob:test"; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this.download); });
  vi.spyOn(scheduler, "nextPaint").mockResolvedValue();
});
afterEach(() => vi.restoreAllMocks());

const mount = (exportMem = new MemoryStorage(), presetMem = new MemoryStorage()) => {
  const view = render(<App store={createPresetStore(presetMem)} exportStorage={exportMem} />);
  return { exportMem, presetMem, unmount: view.unmount, user: userEvent.setup() };
};
const panel = () => within(screen.getByRole("region", { name: "Export image" }));
const pngButton = () => panel().getByRole("button", { name: "Export PNG" }) as HTMLButtonElement;
const svgButton = () => panel().getByRole("button", { name: "Export SVG" }) as HTMLButtonElement;

describe("export panel: layout and sizes", () => {
  it("starts at 1080 px, opaque, with the size and SVG estimate shown and no alert", () => {
    mount();
    expect((panel().getByLabelText("Image width") as HTMLSelectElement).value).toBe("1080");
    expect((panel().getByLabelText("Transparent background") as HTMLInputElement).checked).toBe(false);
    expect(panel().getByText("PNG: 1080 x 1080 px (1.2 megapixels, about 4.7 MB of memory)")).toBeTruthy();
    expect(panel().getByText(/^SVG: about [\d.]+ (KB|MB) \(400 cells\)$/)).toBeTruthy();
    expect(panel().queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getAllByRole("status")).toHaveLength(1); // still only the warnings line
  });

  it("offers the width presets and a custom option", () => {
    mount();
    const options = within(panel().getByLabelText("Image width")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["1080 px", "2160 px", "3840 px (4K)", "Custom..."]);
  });

  it("shows the size for the chosen width", async () => {
    const { user } = mount();
    await user.selectOptions(panel().getByLabelText("Image width"), "3840");
    expect(panel().getByText("PNG: 3840 x 3840 px (14.7 megapixels, about 59.0 MB of memory)")).toBeTruthy();
  });

  it("follows the hex grid's aspect, so the image is not square", async () => {
    const { user } = mount();
    await user.selectOptions(screen.getByLabelText("Grid"), "hex-flat");
    const size = exportSize(createHexGrid(20, 20, "flat"), 1080);
    expect(size.height).not.toBe(1080);
    expect(panel().getByText(new RegExp(`^PNG: 1080 x ${size.height} px`))).toBeTruthy();
  });

  it("says why there is no size while the scene has an error", async () => {
    const { user } = mount();
    await user.clear(screen.getByLabelText("Rows"));
    expect(panel().getByText("Fix the errors in the scene to see the export sizes.")).toBeTruthy();
  });
});

describe("export panel: custom width", () => {
  it("accepts a valid custom width and shows its size", async () => {
    const { user } = mount();
    await user.selectOptions(panel().getByLabelText("Image width"), "custom");
    const field = panel().getByLabelText("Custom width (px)") as HTMLInputElement;
    expect(field.value).toBe("1080"); // starts from the width that was selected
    await user.clear(field);
    await user.type(field, "2000");
    expect(panel().queryByRole("alert")).toBeNull();
    expect(panel().getByText(/^PNG: 2000 x 2000 px/)).toBeTruthy();
  });

  it("rejects bad custom widths with a message and disables PNG export", async () => {
    const { user } = mount();
    await user.selectOptions(panel().getByLabelText("Image width"), "custom");
    const field = panel().getByLabelText("Custom width (px)");
    for (const [text, message] of [
      ["abc", "Enter the width as a whole number of pixels"],
      ["10", "Width must be at least 64 px"],
      ["9000", "Width can be at most 8192 px"],
    ] as const) {
      await user.clear(field);
      await user.type(field, text);
      expect(panel().getByRole("alert").textContent).toBe(message);
      expect(field.getAttribute("aria-invalid")).toBe("true");
      expect(pngButton().disabled).toBe(true);
      expect(svgButton().disabled).toBe(true);
    }
    await user.clear(field);
    await user.type(field, "64");
    expect(panel().queryByRole("alert")).toBeNull();
    expect(pngButton().disabled).toBe(false);
  });

  it("warns about a huge image but still allows it", async () => {
    const { user } = mount();
    await user.selectOptions(panel().getByLabelText("Image width"), "custom");
    const field = panel().getByLabelText("Custom width (px)");
    await user.clear(field);
    await user.type(field, "8192");
    expect(panel().getByText("PNG: 8192 x 8192 px (67.1 megapixels, about 268.4 MB of memory)")).toBeTruthy();
    expect(panel().getByText(/^Large image \(67\.1 megapixels\)/)).toBeTruthy();
    expect(pngButton().disabled).toBe(false);
  });

  it("blocks a PNG that no browser could draw, with the reason, but leaves SVG available", async () => {
    const { user } = mount();
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "100" } });
    await user.selectOptions(panel().getByLabelText("Image width"), "3840");
    expect(panel().getByText(/no side may be longer than 16384 px/)).toBeTruthy();
    expect(pngButton().disabled).toBe(true);
    expect(svgButton().disabled).toBe(false);
  });
});

describe("export panel: PNG", () => {
  it("downloads image.png at the chosen size and reports it", async () => {
    const { user } = mount();
    await user.click(pngButton());
    await waitFor(() => expect(clicks).toEqual(["image.png"]));
    expect(await readFileText(blobs[0])).toBe("fake-png 1080x1080 image/png");
    expect(panel().getByText("Exported image.png (1080 x 1080 px).")).toBeTruthy();
    expect(panel().queryByRole("alert")).toBeNull();
    expect(pngButton().disabled).toBe(false);
  });

  it("names the file after the preset name", async () => {
    const { user } = mount();
    await user.type(screen.getByLabelText("Preset name"), "My scene");
    await user.selectOptions(panel().getByLabelText("Image width"), "2160");
    await user.click(pngButton());
    await waitFor(() => expect(clicks).toEqual(["My-scene.png"]));
    expect(await readFileText(blobs[0])).toBe("fake-png 2160x2160 image/png");
  });

  it("exports a hex grid at its own aspect", async () => {
    const { user } = mount();
    await user.selectOptions(screen.getByLabelText("Grid"), "hex-pointy");
    await user.click(pngButton());
    await waitFor(() => expect(clicks).toHaveLength(1));
    const text = await readFileText(blobs[0]);
    const m = /^fake-png (\d+)x(\d+) /.exec(text)!;
    expect(Number(m[1])).toBe(1080);
    expect(Number(m[2])).not.toBe(1080);
  });

  it("shows an alert when the browser cannot encode the image, and downloads nothing", async () => {
    const { user } = mount();
    canvasBehavior.toBlobNull = true;
    await user.click(pngButton());
    expect((await panel().findByRole("alert")).textContent).toBe("The browser could not create an image this large. Choose a smaller width.");
    expect(clicks).toEqual([]);
    expect(pngButton().disabled).toBe(false); // usable again
  });

  it("shows a busy state while it works, then clears it", async () => {
    let release!: () => void;
    vi.spyOn(scheduler, "nextPaint").mockReturnValue(new Promise<void>((r) => { release = r; }));
    const { user } = mount();
    await user.click(pngButton());
    expect(pngButton().disabled).toBe(true);
    expect(svgButton().disabled).toBe(true);
    expect(panel().getByText("Creating the PNG...")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Export image" }).getAttribute("aria-busy")).toBe("true");
    release();
    await waitFor(() => expect(clicks).toEqual(["image.png"]));
    expect(pngButton().disabled).toBe(false);
    expect(screen.getByRole("region", { name: "Export image" }).getAttribute("aria-busy")).toBe("false");
  });

  it("refuses to export a scene that has an error, naming the error", async () => {
    const { user } = mount();
    await user.clear(screen.getByLabelText("Rows"));
    await user.click(pngButton());
    expect((await panel().findByRole("alert")).textContent).toBe("Cannot export: Rows must be a number from 1 to 100");
    expect(clicks).toEqual([]);
  });
});

describe("export panel: SVG", () => {
  it("downloads image.svg with the scene background, sized to the chosen width", async () => {
    const { user } = mount();
    await user.click(svgButton());
    await waitFor(() => expect(clicks).toEqual(["image.svg"]));
    const text = await readFileText(blobs[0]);
    expect(blobs[0].type).toBe("image/svg+xml");
    expect(text).toContain('width="1080" height="1080" viewBox="0 0 1080 1080"');
    expect(text).toContain("<rect ");
    expect(text).toContain('data-shape="polygon"');
    expect(panel().getByText(/^Exported image\.svg \([\d,]+ bytes\)\.$/)).toBeTruthy();
  });

  it("uses the preset name for the file name and the title", async () => {
    const { user } = mount();
    await user.type(screen.getByLabelText("Preset name"), "Hex & rings");
    await user.click(svgButton());
    await waitFor(() => expect(clicks).toEqual(["Hex-rings.svg"]));
    expect(await readFileText(blobs[0])).toContain("<title>Hex &amp; rings</title>");
  });

  it("leaves out the background rect when Transparent background is checked", async () => {
    const { user } = mount();
    await user.click(panel().getByLabelText("Transparent background"));
    await user.click(svgButton());
    await waitFor(() => expect(clicks).toHaveLength(1));
    expect(await readFileText(blobs[0])).not.toContain("<rect ");
  });
});

describe("export panel: settings and the rest of the app", () => {
  it("saves the settings under gcc.export.v1 only when they change, and restores them", async () => {
    const exportMem = new MemoryStorage();
    const { user, unmount } = mount(exportMem);
    expect(exportMem.getItem(EXPORT_SETTINGS_KEY)).toBeNull();
    await user.selectOptions(panel().getByLabelText("Image width"), "2160");
    await user.click(panel().getByLabelText("Transparent background"));
    expect(JSON.parse(exportMem.getItem(EXPORT_SETTINGS_KEY)!)).toEqual({ version: 1, width: 2160, transparent: true });
    // A new mount reads them back.
    unmount();
    render(<App store={createPresetStore(new MemoryStorage())} exportStorage={exportMem} />);
    expect((panel().getByLabelText("Image width") as HTMLSelectElement).value).toBe("2160");
    expect((panel().getByLabelText("Transparent background") as HTMLInputElement).checked).toBe(true);
  });

  it("restores and saves a custom width, and does not save an invalid one", async () => {
    const exportMem = new MemoryStorage();
    const { user, unmount } = mount(exportMem);
    await user.selectOptions(panel().getByLabelText("Image width"), "custom");
    const field = panel().getByLabelText("Custom width (px)");
    fireEvent.change(field, { target: { value: "5000" } }); // one change at a time: typing would save the valid prefixes too
    expect(JSON.parse(exportMem.getItem(EXPORT_SETTINGS_KEY)!).width).toBe(5000);
    fireEvent.change(field, { target: { value: "99999" } });
    expect(panel().getByRole("alert").textContent).toBe("Width can be at most 8192 px");
    expect(JSON.parse(exportMem.getItem(EXPORT_SETTINGS_KEY)!).width).toBe(5000); // the invalid value was not saved
    fireEvent.change(field, { target: { value: "5000" } });
    unmount();
    render(<App store={createPresetStore(new MemoryStorage())} exportStorage={exportMem} />);
    expect((panel().getByLabelText("Image width") as HTMLSelectElement).value).toBe("custom");
    expect((panel().getByLabelText("Custom width (px)") as HTMLInputElement).value).toBe("5000");
  });

  it("never touches the autosaved draft or the saved presets", async () => {
    const presetMem = new MemoryStorage();
    const { user } = mount(new MemoryStorage(), presetMem);
    const before = new Map(presetMem.data);
    await user.click(pngButton());
    await user.click(svgButton());
    await waitFor(() => expect(clicks).toHaveLength(2));
    expect(presetMem.data).toEqual(before);
  });

  it("does not change the scene: the on-screen canvas is not redrawn by an export", async () => {
    const { user } = mount();
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    const widthBefore = canvas.width;
    await user.click(pngButton());
    await waitFor(() => expect(clicks).toHaveLength(1));
    expect(canvas.width).toBe(widthBefore);
    expect(document.querySelectorAll("canvas")).toHaveLength(1); // the export canvas was never in the page
  });
});
```

`packages/web/src/components/ExportPanel.pending.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "../App";
import { scheduler } from "../export/scheduler";
import { readFileText } from "../files";
import { createPresetStore } from "../storage/presetStore";
import { MemoryStorage } from "../test/memoryStorage";

let blobs: Blob[];
let clicks: string[];
beforeEach(() => {
  blobs = [];
  clicks = [];
  URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return "blob:test"; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this.download); });
  vi.spyOn(scheduler, "nextPaint").mockResolvedValue();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("export while the frame is pending (debounced large grid)", () => {
  it("exports the current editor state, not the stale image on screen", async () => {
    render(<App frameDelayMs={120} store={createPresetStore(new MemoryStorage())} exportStorage={new MemoryStorage()} />);
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "60" } }); // 60 x 20: computed at once, shown
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "60" } }); // 60 x 60 = 3600 cells: waits
    expect(screen.getByText("Updating...")).toBeTruthy();

    const panel = within(screen.getByRole("region", { name: "Export image" }));
    await act(async () => { fireEvent.click(panel.getByRole("button", { name: "Export SVG" })); });
    expect(clicks).toEqual(["image.svg"]);

    vi.useRealTimers(); // FileReader needs real timers
    const text = await readFileText(blobs[0]);
    expect(text).toContain('width="1080" height="1080"'); // 60 x 60, not the shown 60 x 20 (height 360)
    expect(text).not.toContain('height="360"');
  });

  it("reuses the shown frame when nothing is pending (the export is of the picture on screen)", async () => {
    render(<App frameDelayMs={120} store={createPresetStore(new MemoryStorage())} exportStorage={new MemoryStorage()} />);
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "30" } }); // small: computed at once
    expect(screen.queryByText("Updating...")).toBeNull();
    const panel = within(screen.getByRole("region", { name: "Export image" }));
    await act(async () => { fireEvent.click(panel.getByRole("button", { name: "Export SVG" })); });
    vi.useRealTimers();
    expect(await readFileText(blobs[0])).toContain('width="1080" height="720"'); // 30 x 20
  });

  it("exports a pending seed change: the file differs from the one for the shown (old) seed", async () => {
    render(<App frameDelayMs={120} store={createPresetStore(new MemoryStorage())} exportStorage={new MemoryStorage()} />);
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "60" } });
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "60" } });
    act(() => { vi.advanceTimersByTime(120); }); // the 60 x 60 frame is now shown (seed 1)
    expect(screen.queryByText("Updating...")).toBeNull();
    const panel = within(screen.getByRole("region", { name: "Export image" }));
    await act(async () => { fireEvent.click(panel.getByRole("button", { name: "Export SVG" })); });
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "7" } }); // pending: the shown frame is still seed 1
    expect(screen.getByText("Updating...")).toBeTruthy();
    await act(async () => { fireEvent.click(panel.getByRole("button", { name: "Export SVG" })); });
    expect(clicks).toEqual(["image.svg", "image.svg"]);
    vi.useRealTimers();
    const [seed1, seed7] = await Promise.all(blobs.map((b) => readFileText(b)));
    expect(seed7).not.toBe(seed1); // the default scene uses noise(), so the seed changes the picture
  });
});
```

(The rule for an error while pending is unit-tested in `frameForExport.test.ts`.)

`packages/web/src/components/ExportPanel.svgRisk.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { estimateSvgBytes } from "@gcc/core";
import { App } from "../App";
import { scheduler } from "../export/scheduler";
import { createPresetStore } from "../storage/presetStore";
import { MemoryStorage } from "../test/memoryStorage";

vi.mock("@gcc/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@gcc/core")>()),
  estimateSvgBytes: vi.fn(() => 1_000_000),
}));

let clicks: string[];
beforeEach(() => {
  clicks = [];
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this.download); });
  vi.spyOn(scheduler, "nextPaint").mockResolvedValue();
});
afterEach(() => vi.restoreAllMocks());

const mount = (bytes: number) => {
  vi.mocked(estimateSvgBytes).mockReturnValue(bytes);
  render(<App store={createPresetStore(new MemoryStorage())} exportStorage={new MemoryStorage()} />);
  const panel = within(screen.getByRole("region", { name: "Export image" }));
  return { panel, user: userEvent.setup() };
};

describe("SVG size warnings", () => {
  it("shows the estimate with no warning for a small SVG", () => {
    const { panel } = mount(1_400_000);
    expect(panel.getByText("SVG: about 1.4 MB (400 cells)")).toBeTruthy();
    expect(panel.queryByText(/^Large SVG/)).toBeNull();
  });

  it("warns about a large SVG but still exports it", async () => {
    const { panel, user } = mount(30_000_000);
    expect(panel.getByText(/^Large SVG: about 30\.0 MB\./)).toBeTruthy();
    const button = panel.getByRole("button", { name: "Export SVG" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    await user.click(button);
    await waitFor(() => expect(clicks).toEqual(["image.svg"]));
  });

  it("refuses an absurd SVG with the reason, disables the button, and leaves PNG alone", async () => {
    const { panel } = mount(500_000_000);
    expect(panel.getByText(/This SVG would be about 500\.0 MB, over the 200\.0 MB limit/)).toBeTruthy();
    expect((panel.getByRole("button", { name: "Export SVG" }) as HTMLButtonElement).disabled).toBe(true);
    expect((panel.getByRole("button", { name: "Export PNG" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
```

- [ ] **Step 2: Run to see them fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/components/ExportPanel < /dev/null`
Expected: FAIL (`App` has no `exportStorage` prop and there is no "Export image" region).

- [ ] **Step 3: Implement** `packages/web/src/components/ExportPanel.tsx`

```tsx
import { useEffect, useMemo, useRef, useState } from "react";
import {
  describeExportRisk, describeSvgRisk, estimateSvgBytes, EXPORT_WIDTH_PRESETS, exportSize, MAX_EXPORT_WIDTH,
  MIN_EXPORT_WIDTH, parseExportWidth, type ExportRisk,
} from "@gcc/core";
import type { FrameInput, FrameResult } from "../evaluate";
import { ExportError } from "../export/errors";
import { frameForExport } from "../export/frameForExport";
import { renderPng } from "../export/png";
import { scheduler } from "../export/scheduler";
import { loadExportSettings, saveExportSettings } from "../export/settings";
import { buildSvg } from "../export/svg";
import { downloadBlob, safeFileName } from "../files";
import { browserStorage, type StorageLike } from "../storage/presetStore";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50";
const box = "min-w-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1";
const CUSTOM = "custom";

type Message = { tone: "info" | "error"; text: string };

interface Props {
  /** The editor state that decides the image (see `useFrameInput`). */
  input: FrameInput;
  /** The result shown on screen, and whether it is stale (a debounced edit is waiting). */
  result: FrameResult;
  pending: boolean;
  /** The preset name typed in the Presets panel: the file name and the SVG title. */
  name: string;
  /** Where the settings are kept. Defaults to the browser's localStorage; null disables saving. */
  storage?: StorageLike | null;
}

function riskClass(risk: ExportRisk): string {
  return risk.level === "blocked" ? "text-red-400" : "text-amber-300";
}

export function ExportPanel({ input, result, pending, name, storage }: Props) {
  const [store] = useState(() => (storage === undefined ? browserStorage() : storage));
  const [initial] = useState(() => loadExportSettings(store));
  const startsOnPreset = EXPORT_WIDTH_PRESETS.includes(initial.width);
  const [choice, setChoice] = useState(startsOnPreset ? String(initial.width) : CUSTOM);
  const [customText, setCustomText] = useState(startsOnPreset ? "" : String(initial.width));
  const [transparent, setTransparent] = useState(initial.transparent);
  const [busy, setBusy] = useState<"png" | "svg" | null>(null);
  const [message, setMessage] = useState<Message | null>(null);

  const parsed = choice === CUSTOM ? parseExportWidth(customText) : ({ ok: true, width: Number(choice) } as const);
  const width = parsed.ok ? parsed.width : null;

  // Save a setting only when it changed to a valid value (never on mount).
  const saved = useRef({ width: initial.width, transparent: initial.transparent });
  useEffect(() => {
    if (width === null) return;
    if (saved.current.width === width && saved.current.transparent === transparent) return;
    saved.current = { width, transparent };
    saveExportSettings(store, { width, transparent });
  }, [width, transparent, store]);

  const frame = result.ok ? result.frame : null;
  const pngRisk = frame && width !== null ? describeExportRisk(exportSize(frame.grid, width)) : null;
  const svgBytes = useMemo(() => (frame ? estimateSvgBytes(frame.scene) : null), [frame]);
  const svgRisk = frame && svgBytes !== null ? describeSvgRisk(frame.grid, svgBytes) : null;

  const choose = (value: string) => {
    setMessage(null);
    if (value === CUSTOM && customText === "" && width !== null) setCustomText(String(width)); // start from the current width
    setChoice(value);
  };

  const run = async (kind: "png" | "svg") => {
    if (busy !== null || width === null) return;
    // Everything the export uses is captured now, so edits made while it runs do not change it.
    const snapshot = { input, result, pending, width, transparent, name: name.trim() };
    setBusy(kind);
    setMessage({ tone: "info", text: `Creating the ${kind.toUpperCase()}...` });
    try {
      await scheduler.nextPaint(); // let the busy state paint before the heavy synchronous work
      const current = frameForExport(snapshot.input, snapshot.result, snapshot.pending);
      if (!current.ok) throw new ExportError(`Cannot export: ${current.error}`);
      if (kind === "png") {
        const png = await renderPng(current.frame, { widthPx: snapshot.width, transparent: snapshot.transparent });
        const filename = safeFileName(snapshot.name, ".png", "image");
        downloadBlob(filename, png.blob);
        setMessage({ tone: "info", text: `Exported ${filename} (${png.width} x ${png.height} px).` });
      } else {
        const svg = buildSvg(current.frame, { widthPx: snapshot.width, transparent: snapshot.transparent, title: snapshot.name });
        const filename = safeFileName(snapshot.name, ".svg", "image");
        downloadBlob(filename, svg.blob);
        setMessage({ tone: "info", text: `Exported ${filename} (${svg.bytes.toLocaleString("en-US")} bytes).` });
      }
    } catch (err) {
      setMessage({ tone: "error", text: err instanceof ExportError ? err.message : `Export failed: ${err instanceof Error ? err.message : String(err)}` });
    } finally {
      setBusy(null);
    }
  };

  const disabledPng = busy !== null || width === null || pngRisk?.level === "blocked";
  const disabledSvg = busy !== null || width === null || svgRisk?.level === "blocked";

  return (
    <section aria-labelledby="export-heading" aria-busy={busy !== null} className="flex flex-col gap-2 text-sm">
      <h2 id="export-heading" className="font-semibold">Export image</h2>
      <div className="flex items-center gap-2">
        <label htmlFor="export-width">Image width</label>
        <select id="export-width" className={`${box} flex-1`} value={choice} onChange={(e) => choose(e.target.value)}>
          {EXPORT_WIDTH_PRESETS.map((w) => (
            <option key={w} value={String(w)}>{w === 3840 ? "3840 px (4K)" : `${w} px`}</option>
          ))}
          <option value={CUSTOM}>Custom...</option>
        </select>
      </div>
      {choice === CUSTOM && (
        <div className="flex items-center gap-2">
          <label htmlFor="export-custom">Custom width (px)</label>
          <input id="export-custom" type="text" inputMode="numeric" autoComplete="off" className={`${box} w-28`} value={customText}
            aria-invalid={!parsed.ok} aria-describedby={parsed.ok ? "export-width-note" : "export-width-error"}
            onChange={(e) => { setMessage(null); setCustomText(e.target.value); }} />
          <span className="text-neutral-400">{MIN_EXPORT_WIDTH} to {MAX_EXPORT_WIDTH}</span>
        </div>
      )}
      {!parsed.ok && <p id="export-width-error" role="alert" className="text-red-400">{parsed.error}</p>}
      <p id="export-width-note" className="text-neutral-400">The height follows the grid. An SVG scales to any size; the width sets its nominal size.</p>
      <div className="flex items-center gap-2">
        <input id="export-transparent" type="checkbox" checked={transparent}
          onChange={(e) => { setMessage(null); setTransparent(e.target.checked); }} />
        <label htmlFor="export-transparent">Transparent background</label>
      </div>
      <div className="flex gap-2">
        <button type="button" className={btn} disabled={disabledPng} onClick={() => void run("png")}>Export PNG</button>
        <button type="button" className={btn} disabled={disabledSvg} onClick={() => void run("svg")}>Export SVG</button>
      </div>
      <div aria-live="polite" className="flex min-h-5 flex-col gap-1 text-neutral-300">
        {frame ? (
          <>
            {pngRisk && <p>{`PNG: ${pngRisk.summary}`}</p>}
            {pngRisk?.message && <p className={riskClass(pngRisk)}>{pngRisk.message}</p>}
            {svgRisk && <p>{`SVG: ${svgRisk.summary}`}</p>}
            {svgRisk?.message && <p className={riskClass(svgRisk)}>{svgRisk.message}</p>}
          </>
        ) : (
          <p>Fix the errors in the scene to see the export sizes.</p>
        )}
        {message?.tone === "info" && <p>{message.text}</p>}
      </div>
      {message?.tone === "error" && <p role="alert" className="text-red-400">{message.text}</p>}
    </section>
  );
}
```

- [ ] **Step 4: Wire it into `App`**

In `packages/web/src/App.tsx`: change the imports `import { useFrameState } from "./useFrame";` to `import { useFrameInput, useFrameState } from "./useFrame";`, add `import { ExportPanel } from "./components/ExportPanel";` and `import { createPresetStore, type PresetStore, type StorageLike } from "./storage/presetStore";` (replacing the existing presetStore import line), add to `AppProps`:

```ts
  /** Where the export settings (width, transparency) are kept. Defaults to the browser's localStorage. */
  exportStorage?: StorageLike | null;
```

change the signature to `export function App({ frameDelayMs = 0, store: injected, exportStorage }: AppProps) {`, add `const input = useFrameInput(state);` after the `useFrameState` line, and insert after the `PresetsPanel` line:

```tsx
          <ExportPanel input={input} result={result} pending={pending} name={name} storage={exportStorage} />
```

- [ ] **Step 5: Run the panel tests, then everything**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/components/ExportPanel < /dev/null`
Expected: all pass. The pending file uses `fireEvent` and `act` only (no `userEvent`, no `waitFor`), because those can hang under fake timers; it switches to real timers before reading a blob with `FileReader`. If a timing detail differs (for example the debounce needs one more `advanceTimersByTime`), fix the test, not the code, and note it as "As built".

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass, with no change to any pre-existing test. In particular check the existing tests that count `role="status"`, `alert`, `canvas` elements and layout text still pass.

- [ ] **Step 6: Commit**

```bash
git status --short
git add packages/web
git commit -m "feat(web): Export image panel with PNG and SVG export"
```

---

### Task 8: Real-browser verification (what jsdom cannot show)

No new code is expected. If something is wrong, fix it in the relevant module with a test first (a failing jsdom test where one is possible), commit as `fix(...)`, and add an "As built" note here.

**Setup.** Dev server on `http://localhost:5173` (start `pnpm --filter @gcc/web dev` only if it is not up). Navigate, run `localStorage.clear()` with `browser_evaluate`, reload, then install the capture hook (it is lost on every reload, so re-run it after any reload) with `browser_evaluate`:

```js
() => {
  window.__blobs = [];
  const original = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (b) => { window.__blobs.push(b); return original(b); };
  // Compare the last exported SVG, drawn at the on-screen canvas size, with the on-screen canvas.
  window.__cmp = async () => {
    const blob = window.__blobs.at(-1);
    const screenCanvas = document.querySelector('canvas[aria-label="Generated image"]');
    const w = screenCanvas.width, h = screenCanvas.height;
    const url = original(new Blob([await blob.text()], { type: "image/svg+xml" }));
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const cx = c.getContext("2d", { willReadFrequently: true });
    cx.drawImage(img, 0, 0, w, h);
    const a = cx.getImageData(0, 0, w, h).data;
    const b = screenCanvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, w, h).data;
    let sum = 0, big = 0, maxd = 0;
    for (let i = 0; i < a.length; i += 4) {
      let d = 0;
      for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(a[i + k] - b[i + k]));
      sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
      if (d > 40) big++;
      if (d > maxd) maxd = d;
    }
    const px = w * h;
    URL.revokeObjectURL(url);
    return { w, h, meanAbs: +(sum / (px * 3)).toFixed(3), fractionBig: +(big / px).toFixed(5), maxDiff: maxd, bytes: blob.size };
  };
}
```

- [ ] **Step 1: SVG fidelity, four shipped presets.** For each of the four presets: select it in the Preset select (`#preset`), click "Export SVG", wait for "Exported", then `browser_evaluate` `() => window.__cmp()`. Expected for each: `meanAbs` below 2 and `fractionBig` below 0.02. Record all four result objects. If a preset exceeds either threshold, take a screenshot of the canvas and of the SVG (open the downloaded file or draw the diff into a canvas), LOOK at both, and find the cause (not the threshold): check colour conversion first, then stroke alignment, then miter limit. Do not loosen the thresholds to pass.

- [ ] **Step 2: SVG fidelity matrix with `browser_run_code_unsafe`.** Square, hex flat and hex pointy, each with strokeAlign 0, 0.5 and 1, translucent fills and strokes, rotation, a polygon layer and a circle layer (nine scenes). Run:

```js
async (page) => {
  const results = [];
  const scene = (kind, align) => ({
    version: 1, name: `m-${kind}-${align}`, grid: { kind, cols: 8, rows: 6 }, seed: 3,
    background: { hue: 220, saturation: 0.3, lightness: 0.08 },
    layers: [
      { shape: "polygon", formulas: { sides: "6", size: "0.9", rotation: "u * pi / 3", fillHue: "u * 300", fillAlpha: "0.6", strokeWidth: "0.15", strokeAlign: String(align), strokeAlpha: "0.7", strokeHue: "v * 300", strokeLight: "0.6" } },
      { shape: "circle", formulas: { size: "0.5", fillAlpha: "0.5", strokeWidth: "0.1", strokeAlign: String(align), strokeAlpha: "0.8" } },
    ],
    sliders: [],
  });
  for (const kind of ["square", "hex-flat", "hex-pointy"]) {
    for (const align of [0, 0.5, 1]) {
      await page.fill("#import-text", JSON.stringify(scene(kind, align)));
      await page.getByRole("button", { name: "Import pasted JSON" }).click();
      const n = await page.evaluate(() => window.__blobs.length);
      await page.getByRole("button", { name: "Export SVG" }).click();
      await page.waitForFunction((n) => window.__blobs.length > n, n);
      results.push({ kind, align, ...(await page.evaluate(() => window.__cmp())) });
    }
  }
  return results;
}
```

Expected: the same thresholds for all nine. If a selector differs, take an accessibility snapshot and adjust the code (not the checks). Take one screenshot per grid kind of the canvas next to the diff, and LOOK for: inward versus outward ring thickness, miter corners on triangles, and seams (below).

- [ ] **Step 3: Seams.** With the pointy-top honeycomb preset at the on-screen size and again zoomed (`page.evaluate(() => document.querySelector('canvas').style.width = '1800px')` is not needed; export a PNG at 3840 and view a crop), look at the shared edges of neighbouring hexagons with opaque fills and with `fillAlpha` 0.6. Record honestly whether a hairline shows, and whether the SVG (opened in a new tab as `blob:` URL via `window.open(URL.createObjectURL(...))`, or drawn to a canvas at 2x) shows the same. Expected per the design decision: identical behaviour in canvas, PNG and SVG; no change is made. If the SVG is worse than the canvas, report it before changing anything.

- [ ] **Step 4: PNG size, decoding and transparency.** For the default preset and for pointy hex, each of 1080, 2160, 3840 and a custom 2000, click "Export PNG" and run `browser_evaluate`:

```js
async () => {
  const blob = window.__blobs.at(-1);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const sig = Array.from(bytes.slice(0, 8)).join(",");
  const view = new DataView(bytes.buffer);
  const ihdr = { w: view.getUint32(16), h: view.getUint32(20) };
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bmp.width; c.height = bmp.height;
  const cx = c.getContext("2d", { willReadFrequently: true });
  cx.drawImage(bmp, 0, 0);
  const px = (x, y) => Array.from(cx.getImageData(x, y, 1, 1).data);
  return { type: blob.type, size: blob.size, sig, ihdr, bitmap: [bmp.width, bmp.height], corner: px(0, 0), center: px(bmp.width >> 1, bmp.height >> 1), farCorner: px(bmp.width - 1, bmp.height - 1) };
}
```

Expected: `sig` is `137,80,78,71,13,10,26,10`; `ihdr` equals `bitmap` equals the size the panel announced (compare with the `Exported ... (W x H px)` message and with `Math.round(width * grid.height / grid.width)`); square grids give W = H; hex grids do not; opaque export: all corner alphas 255 and the corner equals the background colour. Then tick "Transparent background", export again: corners have alpha 0 and the centre pixel of a cell with a shape has alpha above 0. Also confirm the transparent SVG has no `<rect` (`(await window.__blobs.at(-1).text()).includes("<rect")` is false).

- [ ] **Step 5: Limits.** (a) Custom 8192 on the default 20 x 20: the panel shows 8192 x 8192 (67.1 megapixels, about 268.4 MB of memory) and the "Large image" warning; export it and record whether it succeeds, the time (`performance.now()` around the click until the blob exists, via `browser_run_code_unsafe`), and that the page stayed responsive. If it fails in this browser, the failure must show the readable alert, not a hang or a blank file. (b) 1 column x 100 rows at 3840: the PNG button is disabled with the side-limit message. (c) With 1 x 100, custom 163 (163 x 16300 px, just inside the side limit): export succeeds. (d) After exporting, check memory was released: take two `performance.memory.usedJSHeapSize` readings is not meaningful for canvas memory; instead confirm no extra `canvas` element is in the DOM (`document.querySelectorAll('canvas').length` is 1).

- [ ] **Step 6: SVG size, time and the ceiling.** With `browser_run_code_unsafe` import a scene with grid 100 x 100 hex-flat and N polygon layers (`sides: "24"`, `strokeWidth: "0.1"`, `strokeAlign: "0"`), for N = 1, 4 and 8. For each, note the panel's SVG estimate, click Export SVG and record the real blob size and the elapsed time (the same `performance.now()` approach), so you can state bytes per millisecond and the estimator's error. Check: the page shows "Creating the SVG..." and the buttons are disabled while it runs; the estimate is within 1.8x of the real size and not below it. Extrapolate the time for 200 MB (the hard ceiling). If it is above about 20 seconds, lower `SVG_MAX_BYTES` in `packages/core/src/export/svgRisk.ts` (and the numbers in its tests, `index.test.ts` and this plan's text) in a separate `fix(core)` commit with a test first, and record it. Also record the first warning level: the "Large SVG" text appears once the estimate passes 20 MB. (The 150 x 150 cell warning cannot be reached from the web editor, which caps grids at 100 x 100; it is covered by the core tests.)

- [ ] **Step 7: Pending frame and errors.** On a 100 x 100 grid (so that "Updating..." shows), change the seed in the Seed field and, within 100 ms, click Export SVG (`browser_run_code_unsafe`: `await page.fill('#seed', '77'); await page.getByRole('button', { name: 'Export SVG' }).click();`). The exported SVG must reflect seed 77: export again after the "Updating..." hint disappears and compare the two files (equal text). Then break a formula (for example `size` = `nope(`) and click both export buttons: each shows `Cannot export: ...` with the layer and property, and downloads nothing (`window.__blobs.length` unchanged).

- [ ] **Step 8: Settings, filenames, keyboard, and the rest of the app.** Reload: the width and transparent choices persist (also a custom width); `localStorage["gcc.export.v1"]` holds `{"version":1,...}`; set it to `{ nope` and reload: defaults, no error. Name the scene "My scene!" in the Presets panel: files are `My-scene.png` and `My-scene.svg` (check the Playwright download `suggestedFilename()` once with `page.waitForEvent("download")`); with no name: `image.png`, `image.svg`. Keyboard only: Tab reaches the width select, the custom field, the checkbox and both buttons; Enter and Space activate the buttons; the live region text changes are announced (check the accessibility snapshot: the "Export image" region has the size lines and the result line, with no extra `status` role). Confirm the autosaved draft is unchanged by exports (`localStorage["gcc.draft.v1"]` before and after is identical), the canvas bitmap size equals the rendered size in every state, and the console shows no errors besides the favicon 404 and the known `willReadFrequently` warning.

- [ ] **Step 9: Record and clean up.** Move screenshots from `C:\Users\mgiesman\claudedev` to `C:\Users\mgiesman\scratch-shots`. Write the numbers (diff results, timings, sizes, estimator error, memory observations) into a short list for Task 9's findings. `git status --short` must be empty (a fix commit, if any, is already made).

> **As built (verified 2026-12-04 in Chromium via Playwright, headless, viewport 1400 x 1000; no product code changed, no fix needed):**
> - Step 1, SVG vs on-screen canvas, four presets (meanAbs / fractionBig / maxDiff): Hexagon rings 0.834 / 0.00055 / 58; Honeycomb flat 1.226 / 0.00109 / 64; Honeycomb pointy 1.119 / 0.00138 / 65; Noise field 0.775 / 0.00269 / 72. All under 2 and 0.02.
> - Step 2, nine-scene matrix (meanAbs / fractionBig): square align 0, 0.5, 1: 0.659 / 0, 0.048 / 0, 0.047 / 0; hex-flat: 0.887 / 0.00001, 0.115 / 0, 0.131 / 0.00008; hex-pointy: 0.932 / 0.00002, 0.099 / 0.00022, 0.067 / 0. Side-by-side screenshots of canvas and SVG per grid kind looked identical (ring thickness, miter corners).
> - Step 3, seams (pointy hex, size 1, no stroke, 3840 px, share of pixels in the central 60% that differ from the cell colour by more than 3 / more than 20 levels): opaque: screen 0.0356 / 0.0275, PNG 0.0056 / 0.0043, SVG 0.0062 / 0.0042; fillAlpha 0.6: screen 0.0344 / 0.0036, PNG 0.0049 / 0.0003, SVG 0.0055 / 0.0004. A one pixel darker hairline shows on shared edges in all three, identical in PNG and SVG at 3840 (viewed in crops). Nothing changed, as decided.
> - Step 4, PNG: signature, IHDR, decoded bitmap and the panel message agree for default 20 x 20 (1080, 2160, 3840, custom 2000: square sizes, 426,723 / 935,350 / 1,894,004 / 848,825 bytes) and pointy hex (1080 x 812, 2160 x 1625, 3840 x 2889, 2000 x 1505). Opaque: corners and far corners alpha 255 and equal to the background (14,18,27 default; 13,15,22 pointy). Transparent: corner and far corner (0,0,0,0), a cell centre has alpha 255, and the transparent SVGs contain no `<rect`. One PNG at 1080 took 2.0 s click to blob (one 58 ms long task).
> - Step 5: 8192 on 20 x 20 showed 8192 x 8192 (67.1 megapixels, about 268.4 MB) and the "Large image" warning; it succeeded in 1.8 s (one 626 ms long task, page responsive), 5,139,117 bytes, IHDR 8192 x 8192. 1 x 100 at 3840: PNG button disabled with the 16384 side-limit message, SVG button enabled. 1 x 100 at 163: 163 x 16300 succeeded in 0.69 s (430,953 bytes). `document.querySelectorAll("canvas").length` is 1 afterwards in every case.
> - Step 6 (100 x 100 hex-flat, polygon 24 sides, width 1080; estimate / real / time): N=1 10.2 MB / 8.66 MB / 0.58 s; N=4 40.8 / 34.6 / 2.06 s; N=8 81.5 / 69.3 / 4.06 s; N=16 163.0 / 138.6 / 7.96 s (estimate 1.18x real, never below). At width 163 the ratio is 1.27. N=32: estimate 326.1 MB, SVG button disabled with the over-200 MB message. About 17.4 KB/ms, so the 200 MB ceiling (about 170 MB real) takes about 10 s: under the 20 s line, so `SVG_MAX_BYTES` stays 200 MB. "Creating the SVG...", disabled buttons and `aria-busy` were all seen during every export. "Large SVG" first shown at N=4 (40.8 MB), not at N=1 (10.2 MB). Every file parsed with `DOMParser` without a parsererror, root `svg`, 20,004 / 80,007 / 160,011 / 320,019 elements, ends with a newline; parsing took 0.5 / 2.2 / 4.1 / 8.4 s.
> - Step 7: on 100 x 100, `fill('#seed','77')` then Export SVG with "Updating..." showing exported seed 77 (identical to the export after the hint disappeared, 560,587 bytes; a seed 1 export differs). With `size` = `nope(` both buttons show "Cannot export: layer 1, size: Unexpected end of expression (at char 5)" and `window.__blobs.length` did not change.
> - Step 8: width 2160 and transparent persist across reload; custom 2345 persists; `gcc.export.v1` holds `{"version":1,"width":2345,"transparent":true}`; with `{ nope` the defaults (1080, unchecked) load with no alert and no page error. Files: `image.png`/`image.svg` without a name, `My-scene.png`/`My-scene.svg` for "My scene!" (SVG `<title>My scene!</title>`). Keyboard only: select, custom field, checkbox, Export PNG, Export SVG in Tab order; End picks Custom...; Space ticks the box; Enter exported a 1500 x 1500 PNG; Space exported the SVG. One `aria-live="polite"` block inside the region, no `role="status"` anywhere. `gcc.draft.v1` identical before and after exports; export keys are separate. Console after the last navigation: 0 errors, 0 warnings (the known `willReadFrequently` warning appeared once during testing). Note: with a 12 x 20 grid the canvas bitmap is 600 x 1000 but rendered 593 x 988 because `main` has a vertical scrollbar and the canvas has `max-width: 100%`; the aspect is kept. This is Phase 2 behaviour, unrelated to export, and was not changed.

---

### Task 9: Docs, final review, finish the branch

- [ ] **Step 1: Run everything.** `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm install --frozen-lockfile < /dev/null`, `pnpm test < /dev/null`, `pnpm typecheck < /dev/null`, `pnpm --filter @gcc/web build < /dev/null` (record the JS size line, then delete `packages/web/dist`); `git status --short` empty. Record the final counts (more than 264 core and 311 web).

- [ ] **Step 2: Update the design doc** `docs/plans/2026-12-02-generative-cell-canvas-design.md`.
  - Phases list: replace the line starting `4b. (NEXT) Export:` with `4b. (DONE <date>, branch phase-4b-export; see "Phase 4b decisions" and "Phase 4b findings") Export: PNG at 1080, 2160, 3840 or a custom width up to 8192 (height from the grid aspect), SVG writer in core, transparent-background option, size and limit warnings.` and the line starting `5. CLI/MCP:` with `5. (NEXT) CLI/MCP: render, validate and list commands over core. The CLI reuses core's `renderSceneToSvg`, `exportSize`, `describeExportRisk` and `describeSvgRisk`; PNG in Node goes through `@napi-rs/canvas` and `renderScene` (the same `skipBackground` option); the SVG warning above 150 x 150 cells is reachable there (the web caps at 100 x 100).`
  - "Open items": delete or mark done "Raise the SVG cap after measuring..." (replaced by the warning and ceiling, measured in Task 8) and "Confirm the real PNG canvas size ceiling on the target machine" (record what Task 8 Step 5 found; the limits are `MAX_EXPORT_SIDE`/`MAX_EXPORT_AREA`).
  - In "Decisions" table row "Export": append `(Decided 2026-12-05: SVG above 150 x 150 cells is exported with a warning, with a hard ceiling by estimated size.)`.
  - In the Phase 1 findings, on the line about "shared-edge rounding" append `(Resolved in 4b: not needed; see "Phase 4b decisions".)`.
  - Add "Phase 4b decisions (export)" with the bullets from this plan's "Design decisions made in this plan" (SVG stroke alignment by geometry with no clip, `planShape` as the single source of truth and the structural test, colours as hex plus opacity, SVG coordinates and number format, seams, PNG size and presets, browser limits with the three constants and why, SVG warning and ceiling with the 200 MB reasoning, transparent background option API, pending-frame rule, busy state, panel and file names, settings key, the decisions made by the user on 2026-12-05).
  - Add "Phase 4b findings (carry into 5)": final test counts, bundle size before (the Phase 4a figure) and after, everything measured in Task 8 (diff numbers for the four presets and the nine-scene matrix, PNG decode and alpha results, the 8192 export result and time, SVG bytes per millisecond, estimator error, the extrapolated time for the ceiling and whether `SVG_MAX_BYTES` changed), seam observations, deviations from the plan (read each task's "As built" notes), and known limits: the SVG is written in one synchronous pass (a worker or chunked writer is the next step if the ceiling is raised); a PNG that a browser fails to encode is reported only when the browser reports it (the corner read-back guard catches the silent failure we know of); no animated or multi-frame export; fonts are not involved; `hsl()` colours were converted to hex (one 8-bit step difference at most); an SVG at the nominal width has coordinates rounded to 3 decimals (visible only at extreme zoom); Safari limits were set from documentation, not tested on a device; the web cannot reach the 150 x 150 cell warning; for Phase 5, the CLI reuses `renderSceneToSvg`, `exportSize`, `describeExportRisk`, `describeSvgRisk`, `renderScene` with `skipBackground`, and `PRESET_VERSION` is still 1.

- [ ] **Step 3: Commit**

```bash
git status --short
git add docs
git commit -m "docs: record Phase 4b decisions and findings"
```

- [ ] **Step 4: Final whole-branch review** against this plan and the design doc (reviewers must not leave probe, scratch or temp files; `git status --short` clean). Check in particular: `planShape` is the only place that decides which shapes are drawn; the SVG structural test covers all three grid kinds; no jsdom-only behaviour hides a real-browser gap; no new `role="status"`; autosave and presets untouched; limits and messages are consistent between core tests, web tests and this plan. Fix findings with tests first, then finish the branch (merge, PR or keep) per the project workflow.

---

## Self-review (against the Phase 4b scope)

- **Vector writer in core:** Task 3 (`renderSceneToSvg`: polygons, circles, stroke alignment by radius with the cheapest correct approach and the reasoning, fill/stroke alpha as opacity attributes, rotation baked into vertices, `visible` and empty-shape rules shared through `planShape`, layer groups in order, background rect and `transparent`, viewBox in pixels of a stated nominal width, fixed precision, XML escaping, determinism, golden strings, canvas call-log structural comparison on square and both hex orientations with opacity and all three alignments). Shared-edge seams: decision stated (do nothing, same as the canvas) and checked in Task 8 Step 3.
- **Export-size helpers in core:** Task 2 (`exportSize`, constants, `parseExportWidth`, `describeExportRisk`), Task 4 (`estimateSvgBytes`, `describeSvgRisk`, limits), index exports and the exact-list test updated in Tasks 2, 3 and 4 (final list in Task 4 Step 6).
- **PNG path:** Task 1 (`skipBackground` with tests; `renderScene` already scales everything, verified), Task 6 (`renderPng`: off-DOM canvas, target size, `toBlob`, every failure mode turned into a readable error, memory release, transparent option), Task 7 (wiring).
- **Pending frame:** decided (reuse when not pending; recompute from a click-time snapshot when pending; refuse errors; never the stale image) in the decisions, implemented in `frameForExport` (Task 6) and tested at unit level and through `App` with fake timers (Task 7).
- **Web panel:** Task 7 (width select plus custom with validation, transparent checkbox, both buttons, size and warning text in one `aria-live` region without `role="status"`, busy state, file names through `safeFileName`, download through `downloadBlob` with the 1000 ms revoke, settings under `gcc.export.v1`, draft and presets untouched and tested). Task 5 (helpers, fake canvas, shared name).
- **jsdom limits:** fake canvas extended minimally (`toBlob`, `getImageData`, behaviour switches that reset after each test); logic is tested in jsdom; what jsdom cannot show (real PNG decoding and size, alpha corners, SVG rendering fidelity by pixel diff for the four presets and a nine-scene matrix, seams, limits, timings) is in Task 8.
- **Final task:** Task 9 (full run, design doc with 4b done and Phase 5 next, commit, whole-branch review, finish).
- **Placeholder scan:** every code step has complete code or an exact edit; commands have expected results. The only values left to the implementer are judgment calls the plan states how to settle: the SVG byte constants if the estimator-ratio test fails (Task 4 Step 4), the possible `SVG_MAX_BYTES` change after measurement (Task 8 Step 6), and the hand-computed golden hex digits (Task 3 Step 1 says how to recompute).
- **Type consistency:** `RenderSceneOptions` (Task 1) is used by `renderPng` (Task 6) and the structural test (Task 3). `ExportSize`, `ExportRisk`, `RiskLevel` (Task 2) are returned by `describeExportRisk` and `describeSvgRisk` (Task 4) and read by `ExportPanel` (Task 7). `SvgOptions` (Task 3) is used by `buildSvg` (Task 6: `width`, `transparent`, `title`). `estimateSvgBytes(scene)` has one parameter everywhere (Tasks 4, 6, 7, and the mocks in Tasks 6 and 7); `describeSvgRisk(grid, bytes)` takes `{ cols, rows }`. `safeFileName(name, extension, fallback)` (Task 5) is called with `".png"`/`".svg"` and `"image"` in Task 7. `ExportPanel` props (`input`, `result`, `pending`, `name`, `storage`) match the `App` wiring; `App` props `exportStorage` and `store` match every test that mounts it; `PresetsPanel` props `name`/`onNameChange` match `App`. `canvasBehavior` fields (`toBlobNull`, `noContext`, `deadCanvas`) are the same in `fakeCanvas.ts`, its test, `png.test.ts` and `ExportPanel.test.tsx`. Messages asserted in web tests are produced by the core functions they come from (for example the side-limit text from `describeExportRisk`).
- **Known risks to watch while implementing:** hand-computed golden hex digits (Task 3), the estimator ratio range (Task 4), `vi.doMock` of the workspace package in `export/svg.test.ts` (Task 6, fallback described), `userEvent` with fake timers (Task 7, written with `fireEvent` for that file), and whether jsdom's `requestAnimationFrame` exists (the scheduler tests stub it, and the panel tests mock `nextPaint`).
