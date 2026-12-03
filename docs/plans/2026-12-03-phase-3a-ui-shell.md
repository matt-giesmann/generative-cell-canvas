# Generative Cell Canvas, Phase 3a: UI Shell Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (or superpowers:subagent-driven-development in one session).

**Goal:** Replace the scene-JSON textarea page with a real editor: Tailwind styling, a resizable split pane (image left, controls right), layer tabs (add, remove, reorder, pick the shape), one formula field per property built from the registry, background, grid, seed and slider controls, a scene JSON import/export panel and a presets menu. Formulas are still plain text inputs; CodeMirror editors with error markers and autocomplete are Phase 3b.

**Architecture:** All editor logic lives in pure, unit-tested modules: `state/editorState.ts` (state, a reducer, conversion to a core `SceneSpec`), `state/presets.ts`, and `evaluate.ts` (editor state to a drawn-ready frame or a located error). React components are thin: they dispatch reducer actions and show what `computeFrame` returns. The last good frame stays on screen when an error occurs, as before. Core gets one change first: aspect-correct `r` and `theta`.

**Tech Stack:** TypeScript 7, React 19, Vite 8, Tailwind CSS (v4, via `@tailwindcss/vite`), Vitest 5 + jsdom + Testing Library (new, web package only). Core is unchanged apart from Task 1.

**Design reference:** `docs/plans/2026-12-02-generative-cell-canvas-design.md` ("UI" section, "Phase 2a findings", "Phase 2b findings"). Decisions made with the user on 2026-12-03:
- Phase 3 is split: **3a (this plan)** = UI shell with plain inputs; **3b** = CodeMirror 6 formula editors (error markers, autocomplete from the registry).
- **`r` and `theta` become aspect-correct** (Task 1): `r` is the true distance from the grid center divided by half the grid's smaller side (so `r = 1` at the edge of the largest inscribed circle), and `theta` is computed from true distances, so polar patterns are round on any grid.
- **The web package gets its own tests** (Vitest + Testing Library).

**Before starting:** `git checkout -b phase-3a-ui-shell` (do not work on `master`). Confirm `node -v` is 22.x and `pnpm test` passes (227 tests).

**Notes that apply to every task**
- Bash cwd resets between calls in this environment: prefix commands with `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && ...`. Run pnpm with `< /dev/null` (except a background dev server). Use node/head/cat for file work, not Python. Never write probe or scratch files inside the repo.
- Core stays DOM-free. Web code may use DOM and React.
- Tests first: write the test, run it, see it fail, implement, see it pass. Do not weaken a test to make it pass; if a plan assertion is wrong, work out which side is right and report exactly what differs. Component code in this plan is a complete starting point, but the tests are the contract: if the compiler or a test forces a change to the component code, make the minimal change and report it.
- A dev server may already be running on port 5173 (it serves this repo and hot-reloads). If so, use it and leave it running; if not, start `pnpm --filter @gcc/web dev` in the background and stop it afterwards.
- Playwright screenshots can only be saved under `C:\Users\mgiesman\claudedev`; move them to `C:\Users\mgiesman\scratch-shots\` afterwards and view them with the Read tool. LOOK at every screenshot and describe honestly what you see. Compare a canvas's bitmap size with its rendered size (`canvas.width` vs `getBoundingClientRect().width`): an earlier phase shipped a CSS stretch bug that a quick glance missed.
- Commit message trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Check `git status --short` before each commit so only intended files are included.
- Where a task says "sync the plan", update this file's task blocks to match what was committed (only that section, keep LF line endings).

---

### Task 1: Aspect-correct `r` and `theta` (core)

**Files:**
- Modify: `packages/core/src/pipeline.ts`
- Modify tests: `packages/core/src/pipeline.test.ts`

**Definition.** With grid extent `W x H`, a cell center `(cx, cy)`: `dx = cx - W/2`, `dy = cy - H/2`, `r = hypot(dx, dy) / (min(W, H) / 2)`, `theta = atan2(dy, dx)`. `u` and `v` are unchanged. On a square grid `r` is now twice the old value (corners about 1.41 instead of 0.71); on a non-square grid, equal true distances give equal `r`. `theta` runs clockwise on screen (y points down), range (-PI, PI], 0 points right, as before.

**Step 1: Update and extend the tests (derive expectations from the definition above, not by copying the code's output).**
- In `pipeline.test.ts` find the existing tests that assert `r` and `theta` (search for `"r"`, `theta`, `hypot`: the tests "provides polar r and theta around the center", "gives r and theta distinct values on an off-center grid", "computes exact u, v, r, theta on a non-square grid") and update their expected values to the new definition. Keep each test's intent.
- Add:
```ts
  describe("aspect-correct r and theta", () => {
    it("is 0 at the center and 1 at distance min(W, H) / 2", () => {
      // 3x3 grid: extent 3x3, center (1.5, 1.5), half the smaller side = 1.5.
      const recs = evaluateGrid(createSquareGrid(3, 3), { formulas: { fillHue: "r", fillSat: "theta" }, seed: 1 });
      const at = (col: number, row: number) => recs[row * 3 + col].values;
      expect(at(1, 1).fillHue).toBeCloseTo(0, 12);
      expect(at(0, 1).fillHue).toBeCloseTo(1 / 1.5, 12); // dx = -1
      expect(at(0, 1).fillSat).toBeCloseTo(Math.PI, 12);
      expect(at(2, 1).fillSat).toBeCloseTo(0, 12);
      expect(at(0, 0).fillHue).toBeCloseTo(Math.SQRT2 / 1.5, 12); // corner
    });

    it("gives equal r for equal true distances on a non-square grid", () => {
      // 4x2 grid: extent 4x2, center (2, 1), half the smaller side = 1.
      const recs = evaluateGrid(createSquareGrid(4, 2), { formulas: { fillHue: "r", fillSat: "theta" }, seed: 1 });
      const a = recs[0].values; // cell (0,0): center (0.5, 0.5), dx -1.5, dy -0.5
      const b = recs[7].values; // cell (3,1): center (3.5, 1.5), dx 1.5, dy 0.5
      expect(a.fillHue).toBeCloseTo(Math.hypot(1.5, 0.5), 12);
      expect(b.fillHue).toBeCloseTo(a.fillHue, 12);
      expect(a.fillSat).toBeCloseTo(Math.atan2(-0.5, -1.5), 12);
      expect(b.fillSat).toBeCloseTo(Math.atan2(0.5, 1.5), 12);
    });

    it("uses true distances on hex grids too", () => {
      const grid = createHexGrid(5, 5, "flat");
      const recs = evaluateGrid(grid, { formulas: { fillHue: "r" }, seed: 1 });
      const half = Math.min(grid.width, grid.height) / 2;
      grid.cells().forEach((c, i) => {
        expect(recs[i].values.fillHue).toBeCloseTo(Math.hypot(c.cx - grid.width / 2, c.cy - grid.height / 2) / half, 12);
      });
    });
  });
```
(Use the file's existing imports; add `createHexGrid` if it is not already imported.)

**Step 2: Run to verify the new tests fail** (and the updated old ones fail until the code changes).

**Step 3: Implement.** In `pipeline.ts`, before the cell loop add
```ts
  const halfW = grid.width / 2;
  const halfH = grid.height / 2;
  const rScale = Math.min(grid.width, grid.height) / 2;
```
and replace the two scope lines with
```ts
    const dx = cell.cx - halfW;
    const dy = cell.cy - halfH;
    scope.r = Math.hypot(dx, dy) / rScale;
    scope.theta = Math.atan2(dy, dx);
```
Update the scope comment block: `r` is the true distance from the grid center divided by half the smaller side of the extent (0 at the center, 1 at the edge of the largest inscribed circle, about 1.41 at the corners of a square grid), the same on every grid; `theta` is `atan2(dy, dx)` of the true offsets, clockwise on screen, range (-PI, PI], 0 points right.

**Step 4: Run** `pnpm test` and `pnpm typecheck`. Grep the repo (`packages/web/src`, docs, tests, the hexagonRing and honeycomb scenes) for any scene or formula using `r` or `theta` whose appearance would change; none of the shipped examples use them, but report any finding.

**Step 5: Commit**
```bash
git add packages/core/src
git commit -m "feat(core): make r and theta aspect-correct (r = 1 at the inscribed circle)"
```

---

### Task 2: Web test infrastructure

**Files:**
- Modify: `packages/web/package.json`, `packages/web/vite.config.ts`
- Create: `packages/web/src/test/fakeCanvas.ts`, `packages/web/src/test/setup.ts`, `packages/web/src/App.test.tsx`

**Step 1: Install dev dependencies** (resolved versions get recorded in `pnpm-lock.yaml`; note them in your report):
```bash
cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web add -D vitest jsdom @testing-library/react @testing-library/dom @testing-library/user-event < /dev/null
```
Add `"test": "vitest run"` to the web package's scripts (the root `pnpm test` runs `pnpm -r test`, so web tests join the root run). Keep the root `vitest` version in sync with the web one (same major).

**Step 2: Vitest config.** Replace `packages/web/vite.config.ts` with
```ts
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
  },
});
```

**Step 3: The canvas stub.** jsdom has no canvas. `src/test/fakeCanvas.ts`:
```ts
import { vi } from "vitest";

/** A stand-in 2D context: every drawing method is a spy, style properties are plain fields. */
export function makeFakeContext() {
  return {
    fillStyle: "" as string,
    strokeStyle: "" as string,
    lineWidth: 1,
    lineJoin: "miter",
    miterLimit: 10,
    fillRect: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    beginPath: vi.fn(),
    moveTo: vi.fn(),
    lineTo: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
  };
}

export type FakeContext = ReturnType<typeof makeFakeContext>;

let contexts = new WeakMap<HTMLCanvasElement, FakeContext>();

/** Make `canvas.getContext("2d")` return a per-canvas fake. Call once from the test setup. */
export function installFakeCanvas(): void {
  contexts = new WeakMap();
  HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement) {
    let ctx = contexts.get(this);
    if (!ctx) {
      ctx = makeFakeContext();
      contexts.set(this, ctx);
    }
    return ctx;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
}

/** The fake context of a canvas (creating it if needed). */
export function contextOf(canvas: HTMLCanvasElement): FakeContext {
  return canvas.getContext("2d") as unknown as FakeContext;
}
```
`src/test/setup.ts`:
```ts
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { installFakeCanvas } from "./fakeCanvas";

installFakeCanvas();
afterEach(() => cleanup());
```

**Step 4: Smoke test the existing page** `src/App.test.tsx`:
```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { App } from "./App";
import { contextOf } from "./test/fakeCanvas";

describe("App", () => {
  it("renders the page and draws the default scene to the canvas", () => {
    render(<App />);
    const el = document.querySelector("canvas") as HTMLCanvasElement;
    expect(el).not.toBeNull();
    const ctx = contextOf(el);
    expect(ctx.fillRect).toHaveBeenCalled(); // the background
    expect(ctx.fill).toHaveBeenCalled(); // at least one shape
    expect(el.width).toBe(600);
  });

  it("shows no error for the default scene", () => {
    render(<App />);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
```
(Later tasks find the canvas by its accessible label, "Generated image".)

**Step 5: Run** `pnpm test` (core and web), `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `packages/web/dist`). Confirm vitest's reporter prints details (Node 22).

**Step 6: Commit**
```bash
git add -A
git commit -m "test(web): add Vitest, jsdom and Testing Library with a fake canvas"
```
(`git status --short` first: expect only `package.json`, `pnpm-lock.yaml`, `vite.config.ts` and the three new files.)

---

### Task 3: Editor state (pure module)

**Files:**
- Create: `packages/web/src/state/editorState.ts`, `packages/web/src/state/presets.ts`
- Test: `packages/web/src/state/editorState.test.ts`

**Step 1: Write the failing test** `editorState.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { reducer, initialState, toSceneSpec, toSliderValues, parseSceneJson, type EditorState } from "./editorState";
import { PRESETS } from "./presets";

const start = (): EditorState => initialState();

describe("initialState", () => {
  it("is the first preset on a 20x20 square grid", () => {
    const s = start();
    expect(s.gridKind).toBe("square");
    expect(s.colsText).toBe("20");
    expect(s.rowsText).toBe("20");
    expect(s.seed).toBe(1);
    expect(s.layers).toHaveLength(2);
    expect(s.layers.every((l) => l.shape === "polygon")).toBe(true);
    expect(s.selected).toBe(0);
    expect(s.sliders).toEqual([]);
    expect(new Set(s.layers.map((l) => l.id)).size).toBe(2);
  });
});

describe("grid, seed and background actions", () => {
  it("sets the grid kind, columns, rows and seed", () => {
    let s = reducer(start(), { type: "setGridKind", kind: "hex-pointy" });
    s = reducer(s, { type: "setCols", text: "7" });
    s = reducer(s, { type: "setRows", text: "9" });
    s = reducer(s, { type: "setSeed", seed: 42 });
    expect([s.gridKind, s.colsText, s.rowsText, s.seed]).toEqual(["hex-pointy", "7", "9", 42]);
  });

  it("patches the background without losing the other channels", () => {
    const s = reducer(start(), { type: "setBackground", patch: { hue: 10 } });
    expect(s.background).toEqual({ ...start().background, hue: 10 });
  });
});

describe("layer actions", () => {
  it("adds a polygon layer with no formulas and selects it", () => {
    const s = reducer(start(), { type: "addLayer" });
    expect(s.layers).toHaveLength(3);
    expect(s.layers[2]).toMatchObject({ shape: "polygon", formulas: {} });
    expect(s.selected).toBe(2);
    expect(new Set(s.layers.map((l) => l.id)).size).toBe(3);
  });

  it("removes the selected layer and keeps a valid selection", () => {
    let s = reducer(start(), { type: "addLayer" }); // 3 layers, selected 2
    s = reducer(s, { type: "removeLayer", index: 2 });
    expect(s.layers).toHaveLength(2);
    expect(s.selected).toBe(1);
  });

  it("shifts the selection when an earlier layer is removed", () => {
    let s = reducer(start(), { type: "addLayer" }); // selected 2
    const keptId = s.layers[2].id;
    s = reducer(s, { type: "removeLayer", index: 0 });
    expect(s.selected).toBe(1);
    expect(s.layers[s.selected].id).toBe(keptId);
  });

  it("leaves the selection alone when a later layer is removed", () => {
    let s = reducer(start(), { type: "addLayer" });
    s = reducer(s, { type: "selectLayer", index: 0 });
    s = reducer(s, { type: "removeLayer", index: 2 });
    expect(s.selected).toBe(0);
  });

  it("allows removing every layer", () => {
    let s = reducer(start(), { type: "removeLayer", index: 0 });
    s = reducer(s, { type: "removeLayer", index: 0 });
    expect(s.layers).toEqual([]);
    expect(s.selected).toBe(0);
  });

  it("ignores an invalid removal or selection", () => {
    const s = start();
    expect(reducer(s, { type: "removeLayer", index: 9 })).toBe(s);
    expect(reducer(s, { type: "selectLayer", index: -1 })).toBe(s);
    expect(reducer(s, { type: "selectLayer", index: 2 })).toBe(s);
  });

  it("moves a layer and the selection follows it", () => {
    let s = start();
    const [a, b] = s.layers.map((l) => l.id);
    s = reducer(s, { type: "moveLayer", index: 0, delta: 1 });
    expect(s.layers.map((l) => l.id)).toEqual([b, a]);
    expect(s.selected).toBe(1); // the moved layer was selected
    s = reducer(s, { type: "selectLayer", index: 0 });
    s = reducer(s, { type: "moveLayer", index: 1, delta: -1 }); // swaps back; selection (0) was the other layer
    expect(s.layers.map((l) => l.id)).toEqual([a, b]);
    expect(s.selected).toBe(1);
  });

  it("ignores a move past either end", () => {
    const s = start();
    expect(reducer(s, { type: "moveLayer", index: 0, delta: -1 })).toBe(s);
    expect(reducer(s, { type: "moveLayer", index: 1, delta: 1 })).toBe(s);
  });

  it("sets a layer's shape and formulas without mutating the old state", () => {
    const before = start();
    const snapshot = JSON.stringify(before);
    let s = reducer(before, { type: "setShape", index: 1, shape: "circle" });
    s = reducer(s, { type: "setFormula", index: 1, property: "size", text: "0.5" });
    expect(s.layers[1].shape).toBe("circle");
    expect(s.layers[1].formulas.size).toBe("0.5");
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});

describe("slider actions", () => {
  it("adds sliders with unique names, and reuses a freed name", () => {
    let s = reducer(start(), { type: "addSlider" });
    s = reducer(s, { type: "addSlider" });
    expect(s.sliders.map((x) => x.name)).toEqual(["k1", "k2"]);
    s = reducer(s, { type: "removeSlider", id: s.sliders[0].id });
    s = reducer(s, { type: "addSlider" });
    expect(s.sliders.map((x) => x.name).sort()).toEqual(["k1", "k2"]);
  });

  it("starts a slider at 0.5 in 0..1 with step 0.01", () => {
    const s = reducer(start(), { type: "addSlider" });
    expect(s.sliders[0]).toMatchObject({ value: 0.5, min: 0, max: 1, step: 0.01 });
  });

  it("updates a slider by id", () => {
    let s = reducer(start(), { type: "addSlider" });
    const id = s.sliders[0].id;
    s = reducer(s, { type: "updateSlider", id, patch: { name: "wave", value: 0.9 } });
    expect(s.sliders[0]).toMatchObject({ name: "wave", value: 0.9, min: 0 });
  });
});

describe("loadScene", () => {
  it("replaces layers and background, resets the selection, keeps the seed and sliders", () => {
    let s = reducer(start(), { type: "setSeed", seed: 9 });
    s = reducer(s, { type: "addSlider" });
    s = reducer(s, { type: "selectLayer", index: 1 });
    const oldIds = s.layers.map((l) => l.id);
    s = reducer(s, {
      type: "loadScene",
      scene: { background: { hue: 1, saturation: 0.2, lightness: 0.3 }, layers: [{ shape: "circle", formulas: { size: "0.4" } }] },
    });
    expect(s.layers).toHaveLength(1);
    expect(s.layers[0]).toMatchObject({ shape: "circle", formulas: { size: "0.4" } });
    expect(oldIds).not.toContain(s.layers[0].id);
    expect(s.background).toEqual({ hue: 1, saturation: 0.2, lightness: 0.3 });
    expect(s.selected).toBe(0);
    expect(s.seed).toBe(9);
    expect(s.sliders).toHaveLength(1);
  });

  it("changes the grid only when the scene carries one", () => {
    const plain = reducer(start(), { type: "loadScene", scene: { background: { hue: 0, saturation: 0, lightness: 0 }, layers: [] } });
    expect([plain.gridKind, plain.colsText, plain.rowsText]).toEqual(["square", "20", "20"]);
    const withGrid = reducer(start(), {
      type: "loadScene",
      scene: { gridKind: "hex-flat", cols: 16, rows: 14, background: { hue: 0, saturation: 0, lightness: 0 }, layers: [] },
    });
    expect([withGrid.gridKind, withGrid.colsText, withGrid.rowsText]).toEqual(["hex-flat", "16", "14"]);
  });

  it("copies formulas so later edits never touch the preset", () => {
    const preset = PRESETS[0];
    const before = JSON.stringify(preset);
    let s = reducer(start(), { type: "loadScene", scene: preset });
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "0.1" });
    expect(JSON.stringify(preset)).toBe(before);
  });
});

describe("toSceneSpec and toSliderValues", () => {
  it("omits blank formulas and returns copies", () => {
    let s = reducer(start(), { type: "addLayer" });
    s = reducer(s, { type: "setFormula", index: 2, property: "size", text: "0.5" });
    s = reducer(s, { type: "setFormula", index: 2, property: "fillHue", text: "   " });
    const spec = toSceneSpec(s);
    expect(spec.layers[2]).toEqual({ shape: "polygon", formulas: { size: "0.5" } });
    spec.layers[2].formulas!.size = "changed";
    spec.background!.hue = 999;
    expect(s.layers[2].formulas.size).toBe("0.5");
    expect(s.background.hue).not.toBe(999);
  });

  it("maps slider names to values, skipping blank names; the last duplicate wins", () => {
    let s = reducer(start(), { type: "addSlider" });
    s = reducer(s, { type: "addSlider" });
    s = reducer(s, { type: "addSlider" });
    const [a, b, c] = s.sliders.map((x) => x.id);
    s = reducer(s, { type: "updateSlider", id: a, patch: { name: "k", value: 0.1 } });
    s = reducer(s, { type: "updateSlider", id: b, patch: { name: "k", value: 0.7 } });
    s = reducer(s, { type: "updateSlider", id: c, patch: { name: "  ", value: 5 } });
    expect(toSliderValues(s.sliders)).toEqual({ k: 0.7 });
  });
});

describe("parseSceneJson", () => {
  it("round-trips toSceneSpec", () => {
    const s = start();
    const parsed = parseSceneJson(JSON.stringify(toSceneSpec(s)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.scene.layers).toEqual(toSceneSpec(s).layers);
      expect(parsed.scene.background).toEqual(s.background);
    }
  });

  it("uses the default background when none is given", () => {
    const parsed = parseSceneJson('{"layers": []}');
    expect(parsed).toMatchObject({ ok: true, scene: { background: { hue: 0, saturation: 0, lightness: 0.07 } } });
  });

  it.each([
    ["not json {", /^Not valid JSON/],
    ["5", /must be an object/i],
    ["[]", /must be an object/i],
    ["{}", /layers/i],
    ['{"layers": {}}', /layers/i],
    ['{"layers": [5]}', /layer 1/i],
    ['{"layers": [{"shape": 3}]}', /layer 1.*shape/i],
    ['{"layers": [{"shape": "polygon", "formulas": 4}]}', /layer 1.*formulas/i],
    ['{"layers": [{"shape": "polygon", "formulas": {"size": 4}}]}', /layer 1.*size.*text/i],
    ['{"background": {"hue": "a"}, "layers": []}', /background/i],
    ['{"background": 5, "layers": []}', /background/i],
  ])("rejects %s", (text, message) => {
    const parsed = parseSceneJson(text);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(message);
  });
});
```

**Step 2: Run to verify it fails** (cannot resolve `./editorState`).

**Step 3: Implement.**

`packages/web/src/state/editorState.ts`:
```ts
import { DEFAULT_BACKGROUND, type Background, type SceneSpec } from "@gcc/core";
import { PRESETS } from "./presets";

export type GridKindChoice = "square" | "hex-flat" | "hex-pointy";

export interface LayerState {
  id: number;
  shape: string;
  formulas: Record<string, string>;
}

export interface SliderState {
  id: number;
  name: string;
  value: number;
  min: number;
  max: number;
  step: number;
}

export interface EditorState {
  gridKind: GridKindChoice;
  /** Raw text of the columns/rows inputs, so typing is never fought by validation. */
  colsText: string;
  rowsText: string;
  seed: number;
  background: Background;
  layers: LayerState[];
  /** Index of the layer shown in the editor (0 when there are no layers). */
  selected: number;
  sliders: SliderState[];
  nextId: number;
}

/** A scene to load: layers and background, optionally a grid. Presets and imported JSON use this. */
export interface SceneLoad {
  gridKind?: GridKindChoice;
  cols?: number;
  rows?: number;
  background: Background;
  layers: { shape: string; formulas?: Record<string, string> }[];
}

export type Action =
  | { type: "setGridKind"; kind: GridKindChoice }
  | { type: "setCols"; text: string }
  | { type: "setRows"; text: string }
  | { type: "setSeed"; seed: number }
  | { type: "setBackground"; patch: Partial<Background> }
  | { type: "addLayer" }
  | { type: "removeLayer"; index: number }
  | { type: "moveLayer"; index: number; delta: -1 | 1 }
  | { type: "selectLayer"; index: number }
  | { type: "setShape"; index: number; shape: string }
  | { type: "setFormula"; index: number; property: string; text: string }
  | { type: "addSlider" }
  | { type: "updateSlider"; id: number; patch: Partial<Omit<SliderState, "id">> }
  | { type: "removeSlider"; id: number }
  | { type: "loadScene"; scene: SceneLoad };

const clampIndex = (i: number, n: number) => (n === 0 ? 0 : Math.min(Math.max(i, 0), n - 1));

function layersFrom(scene: SceneLoad, firstId: number): LayerState[] {
  return scene.layers.map((l, i) => ({ id: firstId + i, shape: l.shape, formulas: { ...(l.formulas ?? {}) } }));
}

export function initialState(): EditorState {
  const scene = PRESETS[0];
  const layers = layersFrom(scene, 1);
  return {
    gridKind: scene.gridKind ?? "square",
    colsText: String(scene.cols ?? 20),
    rowsText: String(scene.rows ?? 20),
    seed: 1,
    background: { ...scene.background },
    layers,
    selected: 0,
    sliders: [],
    nextId: layers.length + 1,
  };
}

export function reducer(state: EditorState, action: Action): EditorState {
  switch (action.type) {
    case "setGridKind":
      return { ...state, gridKind: action.kind };
    case "setCols":
      return { ...state, colsText: action.text };
    case "setRows":
      return { ...state, rowsText: action.text };
    case "setSeed":
      return { ...state, seed: action.seed };
    case "setBackground":
      return { ...state, background: { ...state.background, ...action.patch } };
    case "addLayer": {
      const layer: LayerState = { id: state.nextId, shape: "polygon", formulas: {} };
      return { ...state, layers: [...state.layers, layer], selected: state.layers.length, nextId: state.nextId + 1 };
    }
    case "removeLayer": {
      if (!state.layers[action.index]) return state;
      const layers = state.layers.filter((_, i) => i !== action.index);
      const shifted = action.index < state.selected ? state.selected - 1 : state.selected;
      return { ...state, layers, selected: clampIndex(shifted, layers.length) };
    }
    case "moveLayer": {
      const from = action.index;
      const to = from + action.delta;
      if (!state.layers[from] || !state.layers[to]) return state;
      const layers = [...state.layers];
      [layers[from], layers[to]] = [layers[to], layers[from]];
      const selected = state.selected === from ? to : state.selected === to ? from : state.selected;
      return { ...state, layers, selected };
    }
    case "selectLayer":
      return state.layers[action.index] ? { ...state, selected: action.index } : state;
    case "setShape":
      return updateLayer(state, action.index, (l) => ({ ...l, shape: action.shape }));
    case "setFormula":
      return updateLayer(state, action.index, (l) => ({ ...l, formulas: { ...l.formulas, [action.property]: action.text } }));
    case "addSlider": {
      const used = new Set(state.sliders.map((s) => s.name));
      let n = 1;
      while (used.has(`k${n}`)) n++;
      const slider: SliderState = { id: state.nextId, name: `k${n}`, value: 0.5, min: 0, max: 1, step: 0.01 };
      return { ...state, sliders: [...state.sliders, slider], nextId: state.nextId + 1 };
    }
    case "updateSlider":
      return { ...state, sliders: state.sliders.map((s) => (s.id === action.id ? { ...s, ...action.patch } : s)) };
    case "removeSlider":
      return { ...state, sliders: state.sliders.filter((s) => s.id !== action.id) };
    case "loadScene": {
      const s = action.scene;
      const layers = layersFrom(s, state.nextId);
      return {
        ...state,
        gridKind: s.gridKind ?? state.gridKind,
        colsText: s.cols !== undefined ? String(s.cols) : state.colsText,
        rowsText: s.rows !== undefined ? String(s.rows) : state.rowsText,
        background: { ...s.background },
        layers,
        selected: 0,
        nextId: state.nextId + layers.length,
      };
    }
  }
}

function updateLayer(state: EditorState, index: number, change: (l: LayerState) => LayerState): EditorState {
  if (!state.layers[index]) return state;
  return { ...state, layers: state.layers.map((l, i) => (i === index ? change(l) : l)) };
}

/** The scene as core's SceneSpec: blank formulas are omitted, everything is copied. */
export function toSceneSpec(state: EditorState): SceneSpec {
  return {
    background: { ...state.background },
    layers: state.layers.map((l) => ({
      shape: l.shape,
      formulas: Object.fromEntries(Object.entries(l.formulas).filter(([, text]) => text.trim() !== "")),
    })),
  };
}

/** Slider name to value for core's `sliders` option. Blank names are skipped; a later duplicate wins. */
export function toSliderValues(sliders: SliderState[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const s of sliders) if (s.name.trim() !== "") out[s.name] = s.value;
  return out;
}

export type ParseResult = { ok: true; scene: SceneLoad } | { ok: false; error: string };

/** Parse pasted scene JSON (`{ background?, layers }`). Light shape checks only; core validates the rest. */
export function parseSceneJson(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: `Not valid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "Scene must be an object with a 'layers' array" };
  }
  const obj = data as { background?: unknown; layers?: unknown };
  if (!Array.isArray(obj.layers)) return { ok: false, error: "Scene must have a 'layers' array" };

  let background: Background = { ...DEFAULT_BACKGROUND };
  if (obj.background !== undefined) {
    const b = obj.background as Partial<Background> | null;
    const ok =
      b !== null && typeof b === "object" &&
      [b.hue, b.saturation, b.lightness].every((n) => typeof n === "number" && Number.isFinite(n));
    if (!ok) return { ok: false, error: "Background needs numeric hue, saturation and lightness" };
    background = { hue: b!.hue!, saturation: b!.saturation!, lightness: b!.lightness! };
  }

  const layers: SceneLoad["layers"] = [];
  for (let i = 0; i < obj.layers.length; i++) {
    const layer = obj.layers[i] as { shape?: unknown; formulas?: unknown } | null;
    if (layer === null || typeof layer !== "object" || Array.isArray(layer)) {
      return { ok: false, error: `Layer ${i + 1} must be an object` };
    }
    if (typeof layer.shape !== "string") return { ok: false, error: `Layer ${i + 1}: shape must be text` };
    const formulas: Record<string, string> = {};
    if (layer.formulas !== undefined) {
      if (layer.formulas === null || typeof layer.formulas !== "object" || Array.isArray(layer.formulas)) {
        return { ok: false, error: `Layer ${i + 1}: formulas must be an object of property name to text` };
      }
      for (const [name, value] of Object.entries(layer.formulas)) {
        if (typeof value !== "string") return { ok: false, error: `Layer ${i + 1}: the formula for ${name} must be text` };
        formulas[name] = value;
      }
    }
    layers.push({ shape: layer.shape, formulas });
  }
  return { ok: true, scene: { background, layers } };
}
```

`packages/web/src/state/presets.ts`: the three examples from the current `App.tsx`, now as data. Take the exact formulas from `packages/web/src/App.tsx` (`DEFAULT_SCENE` and `honeycomb(rotation)`), do not retype them from memory:
```ts
import type { SceneLoad } from "./editorState";

export interface Preset extends SceneLoad {
  label: string;
}

// `import type` above is erased at build time, so editorState.ts and presets.ts do not form a runtime cycle.
export const PRESETS: Preset[] = [
  { label: "Hexagon rings (square grid)", gridKind: "square", cols: 20, rows: 20, background: { hue: 220, saturation: 0.3, lightness: 0.08 }, layers: [/* the two layers of DEFAULT_SCENE */] },
  { label: "Honeycomb (flat-top hex grid)", gridKind: "hex-flat", cols: 16, rows: 14, background: { hue: 230, saturation: 0.25, lightness: 0.07 }, layers: honeycombLayers("0") },
  { label: "Honeycomb (pointy-top hex grid)", gridKind: "hex-pointy", cols: 16, rows: 14, background: { hue: 230, saturation: 0.25, lightness: 0.07 }, layers: honeycombLayers("pi / 6") },
];
```
with a local `honeycombLayers(rotation: string)` returning the two honeycomb layers (polygon, then circle) exactly as in `App.tsx`.

**Deviations as committed:** extra files `src/useFrame.ts` (+ `useFrame.test.ts`, identity unchanged when only `selected` differs) and `src/vite-env.d.ts` (`/// <reference types="vite/client" />`, needed for the CSS import under tsc); `toSliderValues` builds on `Object.create(null)` so a `__proto__` slider reaches core's reserved-name check (tests in editorState.test.ts and evaluate.test.ts). Installed tailwindcss and @tailwindcss/vite 4.3.5.

Follow-up commit: `components/NumberField.tsx` (text input with `inputMode="decimal"` that keeps its own raw text, dispatches only parsable numbers, reverts junk on blur, resyncs when the `value` prop changes) is used for Seed and the Background fields; the fake context records `fillStyles` per fillRect.

**Step 4: Run** `pnpm --filter @gcc/web test`, `pnpm test`, `pnpm typecheck`. (`App.tsx` is untouched in this task and still has its own copies; the next tasks remove them.)

**Step 5: Commit**
```bash
git add packages/web/src/state
git commit -m "feat(web): add the editor state module, reducer and presets"
```

---

### Task 4: Frame evaluation (pure module)

**Files:**
- Create: `packages/web/src/evaluate.ts`
- Test: `packages/web/src/evaluate.test.ts`

This module moves the evaluation logic out of `App.tsx`: grid building, the cols/rows parsing and clamping, sliders, warnings, the canvas size rule and the error messages. Read `App.tsx` (`parseDim`, `describeError`, the effect body, the canvas sizing and cap) and keep its behavior and message strings exactly. It returns data instead of touching React or the canvas.

**Step 1: Write the failing test** `evaluate.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { computeFrame, parseDim, canvasSize, MAX_CANVAS_HEIGHT, SIZE } from "./evaluate";
import { initialState, reducer, type EditorState } from "./state/editorState";

const base = (): EditorState => initialState();
const withFormula = (s: EditorState, index: number, property: string, text: string) =>
  reducer(s, { type: "setFormula", index, property, text });

describe("parseDim", () => {
  it("accepts integers in range", () => {
    expect(parseDim("20")).toEqual({ value: 20, clamped: false, rounded: false });
  });
  it("clamps to 1..100 and reports it", () => {
    expect(parseDim("0")).toMatchObject({ value: 1, clamped: true });
    expect(parseDim("5000")).toMatchObject({ value: 100, clamped: true });
  });
  it("rounds fractions and reports it", () => {
    expect(parseDim("20.5")).toMatchObject({ value: 21, rounded: true, clamped: false });
  });
  it("rejects empty and non-numeric text", () => {
    expect(parseDim("")).toBeNull();
    expect(parseDim("abc")).toBeNull();
    expect(parseDim("  ")).toBeNull();
  });
});

describe("canvasSize", () => {
  it("is 600 wide with the grid's aspect", () => {
    expect(canvasSize({ width: 20, height: 20 })).toEqual({ width: SIZE, height: SIZE, capped: false });
    const s = canvasSize({ width: 28.58, height: 21.5 });
    expect(s.width).toBe(600);
    expect(s.height).toBe(Math.round((600 * 21.5) / 28.58));
  });
  it("caps very tall grids and narrows the canvas to keep the aspect", () => {
    const s = canvasSize({ width: 1, height: 100 });
    expect(s).toEqual({ width: 40, height: MAX_CANVAS_HEIGHT, capped: true });
  });
  it("never returns less than 1 pixel", () => {
    const s = canvasSize({ width: 100, height: 0.001 });
    expect(s.height).toBeGreaterThanOrEqual(1);
  });
});

describe("computeFrame", () => {
  it("evaluates the default scene on a 600x600 canvas without warnings", () => {
    const r = computeFrame(base());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.frame.width).toBe(600);
      expect(r.frame.height).toBe(600);
      expect(r.frame.warnings).toEqual([]);
      expect(r.frame.scene.layers).toHaveLength(2);
      expect(r.frame.grid.cols).toBe(20);
    }
  });

  it("builds hex grids and sizes the canvas to their aspect", () => {
    const s = reducer(reducer(reducer(base(), { type: "setGridKind", kind: "hex-pointy" }), { type: "setCols", text: "16" }), { type: "setRows", text: "14" });
    const r = computeFrame(s);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.frame.grid.kind).toBe("hex");
      expect(r.frame.width).toBe(600);
      expect(r.frame.height).toBe(451);
    }
  });

  it("warns when columns or rows are clamped or rounded, and when the canvas is capped", () => {
    let s = reducer(base(), { type: "setCols", text: "1" });
    s = reducer(s, { type: "setRows", text: "100" });
    let r = computeFrame(s);
    expect(r.ok && r.frame.warnings.join(";")).toMatch(/canvas height limited to 4000 px; width reduced to 40 px/);
    r = computeFrame(reducer(base(), { type: "setCols", text: "5000" }));
    expect(r.ok && r.frame.warnings).toContain("columns limited to 100");
    r = computeFrame(reducer(base(), { type: "setRows", text: "20.5" }));
    expect(r.ok && r.frame.warnings).toContain("rows rounded to 21");
  });

  it("reports bad columns and rows as errors", () => {
    const r = computeFrame(reducer(base(), { type: "setCols", text: "" }));
    expect(r).toMatchObject({ ok: false, error: "Columns must be a number from 1 to 100" });
    expect(computeFrame(reducer(base(), { type: "setRows", text: "x" }))).toMatchObject({ ok: false, error: "Rows must be a number from 1 to 100" });
  });

  it("locates a formula error by layer and property", () => {
    const r = computeFrame(withFormula(base(), 1, "strokeWidth", "nope"));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.layerIndex).toBe(1);
      expect(r.property).toBe("strokeWidth");
      expect(r.error).toMatch(/layer 2, strokeWidth: .*Unknown variable 'nope'/);
    }
  });

  it("locates an unknown property or shape error by layer", () => {
    let s = reducer(base(), { type: "setShape", index: 0, shape: "star" });
    let r = computeFrame(s);
    expect(r).toMatchObject({ ok: false, error: "Layer 1: unknown shape 'star'", layerIndex: 0 });
    s = withFormula(base(), 0, "sparkle", "1");
    r = computeFrame(s);
    expect(r).toMatchObject({ ok: false, layerIndex: 0, property: "sparkle" });
  });

  it("passes sliders to formulas and reports slider errors", () => {
    let s = reducer(base(), { type: "addSlider" }); // k1 = 0.5
    s = withFormula(s, 0, "size", "k1");
    const r = computeFrame(s);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.frame.scene.layers[0].records[0].values.size).toBe(0.5);

    const bad = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { name: "a b" } });
    expect(computeFrame(bad)).toMatchObject({ ok: false, error: "Invalid slider name 'a b'" });
  });

  it("offers q and s on hex grids only", () => {
    const hex = reducer(withFormula(base(), 0, "size", "0.5 + q * 0.01"), { type: "setGridKind", kind: "hex-flat" });
    expect(computeFrame(hex).ok).toBe(true);
    const square = withFormula(base(), 0, "size", "q");
    expect(computeFrame(square)).toMatchObject({ ok: false, layerIndex: 0, property: "size" });
  });

  it("warns about non-finite results with the layer and property", () => {
    const r = computeFrame(withFormula(base(), 1, "size", "sqrt(0 - 1)"));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.frame.warnings.join(";")).toMatch(/layer 2 size: 400 of 400 cells were not finite numbers/);
  });

  it("uses the seed", () => {
    const a = computeFrame(base());
    const b = computeFrame(reducer(base(), { type: "setSeed", seed: 2 }));
    expect(a.ok && b.ok && JSON.stringify(a.frame.scene) !== JSON.stringify(b.frame.scene)).toBe(true);
  });

  it("evaluates with no layers: background only", () => {
    const s = reducer(reducer(base(), { type: "removeLayer", index: 0 }), { type: "removeLayer", index: 0 });
    const r = computeFrame(s);
    expect(r.ok && r.frame.scene.layers).toEqual([]);
  });
});
```

**Step 2: Run to verify it fails.**

**Step 3: Implement** `packages/web/src/evaluate.ts`:
```ts
import {
  createSquareGrid, createHexGrid, evaluateScene, FormulaError, PipelineError,
  type EvaluatedScene, type Grid,
} from "@gcc/core";
import { toSceneSpec, toSliderValues, type EditorState } from "./state/editorState";

export const SIZE = 600;
export const MIN_DIM = 1;
export const MAX_DIM = 100;
export const MAX_CANVAS_HEIGHT = 4000;

export interface Frame {
  grid: Grid;
  scene: EvaluatedScene;
  /** Bitmap size to draw at. */
  width: number;
  height: number;
  warnings: string[];
}

export type FrameResult =
  | { ok: true; frame: Frame }
  | { ok: false; error: string; layerIndex?: number; property?: string };

/** Parse a columns/rows input: null if empty or not a number; otherwise rounded and clamped to 1..100, with flags. */
export function parseDim(text: string): { value: number; clamped: boolean; rounded: boolean } | null {
  /* reuse the existing parseDim logic from App.tsx so behavior is identical */
}

/** Canvas bitmap size for a grid: SIZE wide with the grid's aspect, shrunk if the height would exceed the cap. */
export function canvasSize(grid: Pick<Grid, "width" | "height">): { width: number; height: number; capped: boolean } {
  const scale = Math.min(SIZE / grid.width, MAX_CANVAS_HEIGHT / grid.height);
  return {
    width: Math.max(1, Math.round(grid.width * scale)),
    height: Math.max(1, Math.round(grid.height * scale)),
    capped: scale < SIZE / grid.width,
  };
}

/** Turn any error from core into a message and, when known, the layer and property it came from. */
export function describeError(err: unknown): { error: string; layerIndex?: number; property?: string } {
  /* reuse the existing describeError text logic from App.tsx; add layerIndex and property:
     FormulaError: err.layerIndex, err.property.
     PipelineError: err.layerIndex, and propertyName when kind is "property" or "formulas". */
}

/** Evaluate the whole editor state. Never throws: errors come back as `{ ok: false }`. */
export function computeFrame(state: EditorState): FrameResult {
  /* Move the body of App.tsx's effect here:
     1. parseDim cols and rows; null -> { ok: false, error: `${Columns|Rows} must be a number from 1 to 100` }.
     2. Build the grid (square, or hex flat/pointy).
     3. warnings: "columns limited to N", "rows limited to N", "columns rounded to N", "rows rounded to N".
     4. evaluateScene(grid, toSceneSpec(state), { seed: state.seed, sliders: toSliderValues(state.sliders), onNonFinite }) with the
        same non-finite warning text as App.tsx ("layer N property: C of T cells were not finite numbers; the default is used there").
     5. canvasSize(grid) and, if capped, the warning "canvas height limited to 4000 px; width reduced to N px".
     6. Wrap everything after step 1 in try/catch -> { ok: false, ...describeError(err) }. */
}
```
The comments above stand in for code that already exists in `App.tsx`: move it, do not rewrite it from scratch, so messages stay identical. Do not import React or touch the DOM in this file.

**Step 4: Run** `pnpm --filter @gcc/web test`, `pnpm test`, `pnpm typecheck`.

**Step 5: Commit**
```bash
git add packages/web/src/evaluate.ts packages/web/src/evaluate.test.ts
git commit -m "feat(web): add computeFrame, parseDim, canvasSize and located errors"
```

---

### Task 5: Tailwind, layout shell, canvas, grid, seed and background panels

**Files:**
- Modify: `packages/web/package.json`, `packages/web/vite.config.ts`, `packages/web/index.html`, `packages/web/src/main.tsx`, `packages/web/src/App.tsx` (rewrite), `packages/web/src/App.test.tsx`
- Create: `packages/web/src/index.css`, `packages/web/src/components/CanvasView.tsx`, `StatusBar.tsx`, `GridPanel.tsx`, `BackgroundPanel.tsx`, `packages/web/src/components/shell.test.tsx`

**Step 1: Tailwind.** `pnpm --filter @gcc/web add -D tailwindcss @tailwindcss/vite < /dev/null`. In `vite.config.ts` add `import tailwindcss from "@tailwindcss/vite";` and `plugins: [react(), tailwindcss()]`. Create `src/index.css` containing `@import "tailwindcss";`; import it in `main.tsx` (`import "./index.css";`). In `index.html` replace the inline `style` on `<body>` with `class="bg-neutral-950 text-neutral-200 font-sans antialiased"`. Note the installed versions.

**Step 2: Write the failing tests** `components/shell.test.tsx` (the old `App.test.tsx` is replaced by tests below; delete its content and keep the file for the App-level tests in this task):
```tsx
import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import { contextOf } from "../test/fakeCanvas";

const canvas = () => screen.getByLabelText("Generated image") as HTMLCanvasElement;

describe("App shell", () => {
  it("draws the default scene on load at 600 px wide", () => {
    render(<App />);
    expect(canvas().width).toBe(600);
    expect(contextOf(canvas()).fillRect).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("switches to a hex grid and resizes the canvas to its aspect", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText("Grid"), "hex-pointy");
    const cols = screen.getByLabelText("Columns");
    const rows = screen.getByLabelText("Rows");
    await user.clear(cols); await user.type(cols, "16");
    await user.clear(rows); await user.type(rows, "14");
    expect(canvas().width).toBe(600);
    expect(canvas().height).toBe(451);
  });

  it("shows an error for bad columns and keeps the last frame", async () => {
    const user = userEvent.setup();
    render(<App />);
    const ctx = contextOf(canvas());
    const drawsBefore = ctx.fillRect.mock.calls.length;
    await user.clear(screen.getByLabelText("Columns"));
    expect(screen.getByRole("alert").textContent).toMatch(/Columns must be a number from 1 to 100/);
    expect(ctx.fillRect.mock.calls.length).toBe(drawsBefore); // nothing redrawn, previous image stays
    await user.type(screen.getByLabelText("Columns"), "8");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows warnings in a status region", async () => {
    const user = userEvent.setup();
    render(<App />);
    const cols = screen.getByLabelText("Columns");
    await user.clear(cols); await user.type(cols, "5000");
    expect(screen.getByRole("status").textContent).toMatch(/columns limited to 100/);
  });

  it("changes the seed and redraws", async () => {
    const user = userEvent.setup();
    render(<App />);
    const ctx = contextOf(canvas());
    const before = ctx.fillRect.mock.calls.length;
    await user.click(screen.getByRole("button", { name: /random seed/i }));
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(before);
    expect((screen.getByLabelText("Seed") as HTMLInputElement).value).not.toBe("1");
  });

  it("edits the background and redraws with the new color", async () => {
    const user = userEvent.setup();
    render(<App />);
    const hue = screen.getByLabelText("Background hue");
    await user.clear(hue); await user.type(hue, "100");
    const bg = contextOf(canvas()).fillRect.mock.calls.length;
    expect(bg).toBeGreaterThan(1);
    // the background fillStyle was last set from the new hue before the final fillRect of the frame
    expect(within(document.body).getByLabelText("Background saturation")).toBeTruthy();
  });
});
```
(The last test only checks wiring; the color math is covered in core. Keep it simple if the fake context cannot expose the style at the time of the call.)

**Step 3: Implement.**

`components/CanvasView.tsx`:
```tsx
import { useEffect, useRef } from "react";
import { renderScene } from "@gcc/core";
import type { Frame } from "../evaluate";

/** Draws `frame` to a canvas. A frame that is no longer current stays on screen until a newer good one replaces it. */
export function CanvasView({ frame }: { frame: Frame | null }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx || !frame) return;
    canvas.width = frame.width; // resizing clears the canvas, so do it only for a good frame
    canvas.height = frame.height;
    renderScene(ctx, frame.grid, frame.scene, frame.width, frame.height);
  }, [frame]);
  return <canvas ref={ref} aria-label="Generated image" className="block h-auto max-w-full self-start" />;
}
```
(`self-start` is required: without it the flex-column parent stretches the canvas wider than its bitmap. `max-w-full` with `h-auto` keeps the aspect when the pane is narrower than the bitmap; never set both CSS width and height.)

`components/StatusBar.tsx`: props `{ error: string | null; warnings: string[] }`; renders `<p role="alert" className="text-red-400 text-sm">` for the error and `<p role="status" className="text-amber-300 text-sm">{warnings.join("; ")}</p>` only when non-empty.

`components/GridPanel.tsx`: props `{ state: EditorState; dispatch: Dispatch<Action> }`. Fields, each with a visible `<label htmlFor>`: "Grid" select (`square` "Square", `hex-flat` "Hex, flat-top", `hex-pointy` "Hex, pointy-top"), "Columns" and "Rows" (`type="number"`, `min=1 max=100`, value from `colsText`/`rowsText`, dispatch `setCols`/`setRows` with the raw text), "Seed" (`type="number"`, dispatch `setSeed` with `Number(value)` only when finite) and a button "Random seed" (dispatches `setSeed` with `Math.floor(Math.random() * 1_000_000)`).

`components/BackgroundPanel.tsx`: three number inputs labelled "Background hue" (any number), "Background saturation" and "Background lightness" (0..1, step 0.01); onChange dispatches `setBackground` with the number when the input text is a finite number, otherwise ignores the keystroke.

`App.tsx` (rewrite; it no longer holds any evaluation code):
```tsx
import { useEffect, useReducer, useState } from "react";
import { reducer, initialState } from "./state/editorState";
import { computeFrame, type Frame } from "./evaluate";
import { CanvasView } from "./components/CanvasView";
import { StatusBar } from "./components/StatusBar";
import { GridPanel } from "./components/GridPanel";
import { BackgroundPanel } from "./components/BackgroundPanel";

export function App() {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const result = useFrame(state); // src/useFrame.ts: useMemo over the image fields only, so selectLayer does not recompute
  const [frame, setFrame] = useState<Frame | null>(null);
  useEffect(() => {
    if (result.ok) setFrame(result.frame);
  }, [result]);

  return (
    <div className="flex min-h-screen items-start gap-4 p-4">
      <main className="flex min-w-0 flex-1 flex-col gap-2">
        <CanvasView frame={frame} />
        <StatusBar error={result.ok ? null : result.error} warnings={result.ok ? result.frame.warnings : []} />
      </main>
      <aside className="flex w-[28rem] max-w-full flex-col gap-4">
        <GridPanel state={state} dispatch={dispatch} />
        <BackgroundPanel state={state} dispatch={dispatch} />
      </aside>
    </div>
  );
}
```
(The split pane arrives in Task 8; layers and sliders in Tasks 6 and 7. Until then the page has no scene editing: that is expected for this commit. The presets and JSON panel return in Task 7.) Remove the old code from `App.tsx` entirely.

**Step 4: Run** `pnpm --filter @gcc/web test`, `pnpm test`, `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `dist`).

**Step 5: Commit**
```bash
git add -A
git commit -m "feat(web): Tailwind layout shell with canvas, grid, seed and background panels"
```

---

### Task 6: Layer tabs and the per-property layer editor

**Files:**
- Create: `packages/web/src/components/LayerTabs.tsx`, `LayerEditor.tsx`, `packages/web/src/components/layers.test.tsx`
- Modify: `packages/web/src/App.tsx`

**Step 1: Write the failing tests** `components/layers.test.tsx`:
```tsx
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import { contextOf } from "../test/fakeCanvas";

const canvas = () => screen.getByLabelText("Generated image") as HTMLCanvasElement;
const tabs = () => screen.getAllByRole("tab").map((t) => t.textContent);

describe("layer tabs", () => {
  it("shows one tab per layer, in draw order, with the first selected", () => {
    render(<App />);
    expect(tabs()).toEqual(["Layer 1: polygon", "Layer 2: polygon"]);
    expect(screen.getAllByRole("tab")[0].getAttribute("aria-selected")).toBe("true");
  });

  it("adds a layer, selects it, and draws nothing extra for an empty polygon layer's formulas", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    expect(tabs()).toHaveLength(3);
    expect(screen.getAllByRole("tab")[2].getAttribute("aria-selected")).toBe("true");
  });

  it("removes the selected layer", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Remove layer" }));
    expect(tabs()).toEqual(["Layer 1: polygon"]);
  });

  it("reorders layers with the move buttons and the tab follows", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    await user.selectOptions(screen.getByLabelText("Shape"), "circle"); // layer 3 becomes a circle
    await user.click(screen.getByRole("button", { name: "Move layer earlier" }));
    expect(tabs()).toEqual(["Layer 1: polygon", "Layer 2: circle", "Layer 3: polygon"]);
    expect(screen.getAllByRole("tab")[1].getAttribute("aria-selected")).toBe("true");
  });

  it("disables the move buttons at the ends", () => {
    render(<App />);
    expect((screen.getByRole("button", { name: "Move layer earlier" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("can have zero layers and still shows the background", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Remove layer" }));
    await user.click(screen.getByRole("button", { name: "Remove layer" }));
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
    expect(screen.getByText(/no layers/i)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("layer editor", () => {
  it("has a field for every registry property, with its default as the placeholder", () => {
    render(<App />);
    for (const name of ["fillHue", "fillSat", "fillLight", "fillAlpha", "strokeHue", "strokeSat", "strokeLight", "strokeAlpha", "strokeWidth", "strokeAlign", "size", "rotation", "sides", "visible"]) {
      expect(screen.getByLabelText(name)).toBeTruthy();
    }
    expect((screen.getByLabelText("fillHue") as HTMLInputElement).placeholder).toBe("200");
    expect((screen.getByLabelText("sides") as HTMLInputElement).placeholder).toBe("6");
  });

  it("shows the selected layer's formulas", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect((screen.getByLabelText("size") as HTMLInputElement).value).toBe("0.5 + 0.4 * noise(u * 4, v * 4)");
    await user.click(screen.getAllByRole("tab")[1]);
    expect((screen.getByLabelText("size") as HTMLInputElement).value).toBe("0.2 + 0.15 * sin(x * 0.7)");
  });

  it("redraws when a formula changes", async () => {
    const user = userEvent.setup();
    render(<App />);
    const ctx = contextOf(canvas());
    const before = ctx.fillRect.mock.calls.length;
    const size = screen.getByLabelText("size");
    await user.clear(size);
    await user.type(size, "0.3");
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(before);
  });

  it("marks the field of a formula error and keeps the image", async () => {
    const user = userEvent.setup();
    render(<App />);
    const field = screen.getByLabelText("strokeWidth");
    await user.clear(field);
    await user.type(field, "nope");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toMatch(/layer 1, strokeWidth/);
    expect(screen.getByLabelText("size").getAttribute("aria-invalid")).toBeNull();
    await user.clear(field);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("changes the shape and disables sides for circles", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect((screen.getByLabelText("sides") as HTMLInputElement).disabled).toBe(false);
    await user.selectOptions(screen.getByLabelText("Shape"), "circle");
    expect(tabs()[0]).toBe("Layer 1: circle");
    expect((screen.getByLabelText("sides") as HTMLInputElement).disabled).toBe(true);
  });

  it("lists every shape from the registry", () => {
    render(<App />);
    const options = Array.from((screen.getByLabelText("Shape") as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(["polygon", "circle"]);
  });
});
```

**Step 2: Run to verify it fails.**

**Step 3: Implement.**

`components/LayerTabs.tsx`: props `{ state, dispatch }`. A `role="tablist"` row of `<button role="tab" aria-selected>` named `Layer ${i + 1}: ${shape}` (selecting dispatches `selectLayer`), then buttons "Add layer", "Remove layer" (disabled when there are no layers), "Move layer earlier" (disabled when `selected === 0` or no layers) and "Move layer later" (disabled when `selected` is the last or no layers), dispatching `addLayer`, `removeLayer`/`moveLayer` for `state.selected`. A note under the tabs: "Layers are drawn in order; later layers are on top."

`components/LayerEditor.tsx`: props `{ state, dispatch, error: { layerIndex?: number; property?: string } | null }`. When `state.layers.length === 0` render `<p>No layers. The image shows only the background. Add a layer to draw shapes.</p>`. Otherwise for the selected layer: a "Shape" select built from `listShapes()` (label "Shape"; dispatch `setShape`), then the property fields built from `listProperties()` in groups:
```tsx
const GROUPS = [
  { title: "Fill", names: ["fillHue", "fillSat", "fillLight", "fillAlpha"] },
  { title: "Stroke", names: ["strokeHue", "strokeSat", "strokeLight", "strokeAlpha", "strokeWidth", "strokeAlign"] },
  { title: "Shape", names: ["size", "rotation", "sides", "visible"] },
];
```
plus an "Other" group that automatically collects any registry property not named in a group, so a property added to the registry later shows up with no UI change. Each field: `<label htmlFor={id} title={`${p.description} (${p.unit})`}>{p.name}</label>` and `<input id={id} type="text" value={layer.formulas[p.name] ?? ""} placeholder={String(p.default)} spellCheck={false} aria-invalid={invalid ? true : undefined} disabled={p.name === "sides" && !getShape(layer.shape)?.usesSides} onChange=... />` dispatching `setFormula`; `id` is `layer-${layer.id}-${p.name}`; `invalid` is true when `error?.layerIndex === state.selected && error.property === p.name`. Use monospace font and a red border when invalid. (The accessible label is just the property name, so `getByLabelText("size")` works; keep the `title` for the tooltip.)

`App.tsx`: pass `error={result.ok ? null : result}` and add `<LayerTabs/>` and `<LayerEditor/>` to the aside under the background panel.

**As built (review follow-up):** tabs follow the ARIA tabs pattern (ids `layer-tab-<id>`, `aria-controls="layer-panel"`, roving tabindex, Left/Right wrapping, Home/End moving focus); `LayerEditor` wraps its fields in `role="tabpanel" id="layer-panel"` labelled by the selected tab; the tab of the layer with a formula error gets `aria-invalid` and a text-free red dot (`aria-hidden`); each input has `aria-describedby` pointing at a visually hidden `description (unit)`; grouping is the exported pure `groupProperties(props)` (unknown properties go to "Other"). `layers.test.tsx` gained tests for all of these plus no-redraw on tab switch, image kept on error, and stable input nodes across a move.

**Step 4: Run** `pnpm --filter @gcc/web test`, `pnpm test`, `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `dist`).

**Step 5: Commit**
```bash
git add -A
git commit -m "feat(web): layer tabs and the registry-built layer editor"
```

---

### Task 7: Sliders panel, scene JSON panel and presets

**Files:**
- Create: `packages/web/src/components/SlidersPanel.tsx`, `ScenePanel.tsx`, `packages/web/src/components/panels.test.tsx`
- Modify: `packages/web/src/App.tsx`

**Step 1: Write the failing tests** `components/panels.test.tsx`:
```tsx
import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";

const tabs = () => screen.getAllByRole("tab").map((t) => t.textContent);

describe("sliders panel", () => {
  it("starts with no sliders and adds one named k1 at 0.5", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByLabelText("Slider name")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    expect((screen.getByLabelText("Slider name") as HTMLInputElement).value).toBe("k1");
    expect((screen.getByLabelText("k1 value") as HTMLInputElement).value).toBe("0.5");
  });

  it("makes a slider usable in formulas and redraws when it moves", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    const size = screen.getByLabelText("size");
    await user.clear(size);
    await user.type(size, "k1");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(screen.getByLabelText("k1 value"), { target: { value: "0.8" } });
    expect((screen.getByLabelText("k1 value") as HTMLInputElement).value).toBe("0.8");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an error for an invalid slider name", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    const name = screen.getByLabelText("Slider name");
    await user.clear(name);
    await user.type(name, "a b");
    expect(screen.getByRole("alert").textContent).toMatch(/Invalid slider name 'a b'/);
  });

  it("removes a slider", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    await user.click(screen.getByRole("button", { name: "Remove slider k1" }));
    expect(screen.queryByLabelText("Slider name")).toBeNull();
  });
});

describe("scene panel", () => {
  it("shows the scene as JSON that matches the editor", () => {
    render(<App />);
    const json = (screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value;
    const spec = JSON.parse(json);
    expect(spec.layers).toHaveLength(2);
    expect(spec.layers[0].formulas.size).toBe("0.5 + 0.4 * noise(u * 4, v * 4)");
  });

  it("applies edited JSON to the editor", async () => {
    const user = userEvent.setup();
    render(<App />);
    const text = screen.getByLabelText("Scene JSON");
    fireEvent.change(text, { target: { value: JSON.stringify({ layers: [{ shape: "circle", formulas: { size: "0.5" } }] }) } });
    await user.click(screen.getByRole("button", { name: "Apply JSON" }));
    expect(tabs()).toEqual(["Layer 1: circle"]);
    expect((screen.getByLabelText("size") as HTMLInputElement).value).toBe("0.5");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains invalid JSON and leaves the editor alone", async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{ nope" } });
    await user.click(screen.getByRole("button", { name: "Apply JSON" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Not valid JSON/);
    expect(tabs()).toHaveLength(2);
  });

  it("reverts a draft", async () => {
    const user = userEvent.setup();
    render(<App />);
    const text = screen.getByLabelText("Scene JSON") as HTMLTextAreaElement;
    const original = text.value;
    fireEvent.change(text, { target: { value: "{}" } });
    await user.click(screen.getByRole("button", { name: "Revert JSON" }));
    expect((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).toBe(original);
  });

  it("follows edits made elsewhere while there is no draft", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    expect(JSON.parse((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).layers).toHaveLength(3);
  });
});

describe("presets", () => {
  it("lists the presets and loads one, including its grid", async () => {
    const user = userEvent.setup();
    render(<App />);
    const select = screen.getByLabelText("Preset");
    expect(Array.from((select as HTMLSelectElement).options).map((o) => o.textContent)).toContain("Honeycomb (pointy-top hex grid)");
    await user.selectOptions(select, "Honeycomb (pointy-top hex grid)");
    expect((screen.getByLabelText("Grid") as HTMLSelectElement).value).toBe("hex-pointy");
    expect((screen.getByLabelText("Columns") as HTMLInputElement).value).toBe("16");
    expect(tabs()).toEqual(["Layer 1: polygon", "Layer 2: circle"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
```

**Step 2: Run to verify it fails.**

**Step 3: Implement.**

`components/SlidersPanel.tsx`: heading "Sliders", a button "Add slider", and per slider a row with: text input `aria-label="Slider name"`; `<input type="range" aria-label={`${name} value`} min max step value>` (dispatch `updateSlider` with `Number(value)`); number inputs `aria-label="Slider min"`, `"Slider max"`, `"Slider step"` (ignore non-finite input; step must stay above 0); the current value shown as text; and a button `aria-label={`Remove slider ${name}`}` "x". Show a short hint: "Use a slider's name in any formula."

`components/ScenePanel.tsx`: a "Preset" select (label "Preset"; first option "(load a preset)" with empty value; options from `PRESETS`; choosing one dispatches `loadScene` with the preset and resets the select to empty), then a "Scene JSON" textarea (`aria-label="Scene JSON"`) that shows `JSON.stringify(toSceneSpec(state), null, 2)` while there is no draft and the draft text once the user edits (`draft: string | null` in local state), and buttons "Apply JSON" (parse with `parseSceneJson`; on success dispatch `loadScene` with `scene` (no grid fields, so the grid is kept), clear the draft and the message; on failure show the message in a `<p role="alert">` under the textarea; the page-level status bar also uses `role="alert"` for evaluation errors, and the tests above never produce both at once) and "Revert JSON" (clear the draft and message). A note: "Scene JSON covers the background and layers; grid and sliders are set above."

**As built (review follow-up):** `NumberField` has an optional `validate` prop (rejected numbers are not reported, show `aria-invalid`, and revert on blur). Slider min/max/step use it (min < max, step > 0). The reducer's `updateSlider` ignores a range with min >= max or a step <= 0 and clamps `value` into [min, max]. Each slider row is a `role="group"` labelled `Slider <name>`, the value is shown in an `<output>`, and duplicate names show "Duplicate names: the last one is used". Extra tests live in `panels.test.tsx`, `NumberField.test.tsx`, `editorState.test.ts` and `evaluate.test.ts`.

`App.tsx`: add `<ScenePanel/>` and `<SlidersPanel/>` to the aside (order: Grid, Background, Layers (tabs + editor), Sliders, Scene).

**Step 4: Run** `pnpm --filter @gcc/web test`, `pnpm test`, `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `dist`).

**Step 5: Commit**
```bash
git add -A
git commit -m "feat(web): sliders panel, scene JSON panel and presets menu"
```

---

### Task 8: Resizable split pane

**Files:**
- Create: `packages/web/src/components/SplitPane.tsx`, `packages/web/src/components/SplitPane.test.tsx`
- Modify: `packages/web/src/App.tsx`

**Step 1: Write the failing test** `SplitPane.test.tsx`:
```tsx
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { SplitPane, clampPaneWidth, MIN_LEFT, MIN_RIGHT } from "./SplitPane";

describe("clampPaneWidth", () => {
  it("keeps the left pane between its minimum and what leaves room for the right pane", () => {
    expect(clampPaneWidth(10, 1200)).toBe(MIN_LEFT);
    expect(clampPaneWidth(5000, 1200)).toBe(1200 - MIN_RIGHT);
    expect(clampPaneWidth(700, 1200)).toBe(700);
  });
  it("never goes below the left minimum even when the container is tiny", () => {
    expect(clampPaneWidth(500, 100)).toBe(MIN_LEFT);
  });
});

describe("SplitPane", () => {
  it("renders both panes and an accessible separator", () => {
    render(<SplitPane left={<p>image</p>} right={<p>controls</p>} />);
    expect(screen.getByText("image")).toBeTruthy();
    expect(screen.getByText("controls")).toBeTruthy();
    const sep = screen.getByRole("separator");
    expect(sep.getAttribute("aria-orientation")).toBe("vertical");
    expect(sep.getAttribute("tabindex")).toBe("0");
  });

  it("resizes with the arrow keys", () => {
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={600} />);
    const sep = screen.getByRole("separator");
    const start = Number(sep.getAttribute("aria-valuenow"));
    fireEvent.keyDown(sep, { key: "ArrowRight" });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBeGreaterThan(start);
    fireEvent.keyDown(sep, { key: "ArrowLeft" });
    fireEvent.keyDown(sep, { key: "ArrowLeft" });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBeLessThan(start);
  });

  it("stops at the minimum width", () => {
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={MIN_LEFT} />);
    const sep = screen.getByRole("separator");
    fireEvent.keyDown(sep, { key: "ArrowLeft" });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(MIN_LEFT);
  });

  it("drags with the pointer, clamped to the minimums", () => {
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={600} />);
    const sep = screen.getByRole("separator");
    fireEvent.pointerDown(sep, { pointerId: 1 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 400 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(400);
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 5 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(MIN_LEFT);
    fireEvent.pointerUp(sep, { pointerId: 1 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 700 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(MIN_LEFT); // not dragging any more
  });

  it("ignores a non-primary button, and stops dragging on pointercancel", () => {
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={600} />);
    const sep = screen.getByRole("separator");
    fireEvent.pointerDown(sep, { pointerId: 1, button: 2 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 400 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(600);
    fireEvent.pointerDown(sep, { pointerId: 1, button: 0 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 400 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(400);
    fireEvent.pointerCancel(sep, { pointerId: 1 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 500 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(400);
  });
});

describe("SplitPane container width", () => {
  const original = Object.getOwnPropertyDescriptor(HTMLElement.prototype, "clientWidth");
  let width = 1200;
  const stub = () =>
    Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => width });
  afterEach(() => {
    if (original) Object.defineProperty(HTMLElement.prototype, "clientWidth", original);
    else delete (HTMLElement.prototype as unknown as Record<string, unknown>).clientWidth;
    vi.restoreAllMocks();
  });
  const resizeTo = (w: number) => { width = w; act(() => { window.dispatchEvent(new Event("resize")); }); };

  it("clamps to a narrow container and restores the preferred width when it grows back", () => {
    width = 1200; stub();
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={800} />);
    const sep = screen.getByRole("separator");
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(800);
    expect(Number(sep.getAttribute("aria-valuemax"))).toBe(1200 - MIN_RIGHT);
    resizeTo(900);
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(900 - MIN_RIGHT);
    expect(Number(sep.getAttribute("aria-valuemax"))).toBe(900 - MIN_RIGHT);
    resizeTo(1200);
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(800);
  });

  it("clamps a drag to the upper limit", () => {
    width = 1000; stub();
    render(<SplitPane left={<p>a</p>} right={<p>b</p>} initialLeft={600} />);
    const sep = screen.getByRole("separator");
    fireEvent.pointerDown(sep, { pointerId: 1 });
    fireEvent.pointerMove(sep, { pointerId: 1, clientX: 5000 });
    expect(Number(sep.getAttribute("aria-valuenow"))).toBe(1000 - MIN_RIGHT);
  });

  it("removes the resize listener on unmount", () => {
    width = 1000; stub();
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<SplitPane left={<p>a</p>} right={<p>b</p>} />);
    unmount();
    expect(remove).toHaveBeenCalledWith("resize", expect.any(Function));
  });
});
```

**Step 2: Run to verify it fails.**

**Step 3: Implement** `components/SplitPane.tsx`:
```tsx
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

export const MIN_LEFT = 280;
export const MIN_RIGHT = 320;
const KEY_STEP = 24;

/** Keep the left pane at least MIN_LEFT wide and leave at least MIN_RIGHT for the right pane. */
export function clampPaneWidth(width: number, total: number): number {
  const max = Math.max(MIN_LEFT, total - MIN_RIGHT);
  return Math.min(Math.max(width, MIN_LEFT), max);
}

export function SplitPane({ left, right, initialLeft = 640 }: { left: ReactNode; right: ReactNode; initialLeft?: number }) {
  const container = useRef<HTMLDivElement>(null);
  const [wanted, setWanted] = useState(initialLeft);
  const [dragging, setDragging] = useState(false);
  const [measured, setMeasured] = useState(0);
  // Track the container so a narrow window shrinks the left pane instead of squeezing the right one.
  useLayoutEffect(() => {
    const measure = () => setMeasured(container.current?.clientWidth ?? 0);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const total = () => measured || 1200; // fallback for jsdom / zero-width containers
  const leftWidth = clampPaneWidth(wanted, total());

  const set = (w: number) => setWanted(clampPaneWidth(w, total()));

  return (
    <div ref={container} className={`flex h-screen w-full overflow-hidden ${dragging ? "select-none" : ""}`}>
      <div className="relative min-w-0 overflow-auto p-4" style={{ width: leftWidth }}>{left}</div>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label="Resize panes"
        aria-valuenow={leftWidth}
        aria-valuemin={MIN_LEFT}
        aria-valuemax={Math.max(MIN_LEFT, total() - MIN_RIGHT)}
        tabIndex={0}
        className={`w-1.5 shrink-0 cursor-col-resize touch-none ${dragging ? "bg-sky-600" : "bg-neutral-800 hover:bg-neutral-600 focus:bg-sky-600"}`}
        onPointerDown={(e) => { if (e.button !== 0) return; e.currentTarget.setPointerCapture?.(e.pointerId); setDragging(true); }}
        onPointerMove={(e) => {
          if (!dragging) return;
          const rect = container.current?.getBoundingClientRect();
          if (rect) set(e.clientX - rect.left);
        }}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onLostPointerCapture={() => setDragging(false)}
        onKeyDown={(e) => {
          if (e.key === "ArrowLeft") { e.preventDefault(); set(leftWidth - KEY_STEP); }
          if (e.key === "ArrowRight") { e.preventDefault(); set(leftWidth + KEY_STEP); }
        }}
      />
      <div className="relative min-w-0 flex-1 overflow-auto p-4">{right}</div>
    </div>
  );
}
```
`App.tsx`: replace the flex layout with `<SplitPane left={<main>canvas + status bar</main>} right={<aside>panels</aside>} />`. The page is exactly viewport height (`h-screen`, root `overflow-hidden`) and each pane scrolls on its own (`overflow-auto`, `relative` so `sr-only` children do not grow the page), the left width is re-clamped to the container on window resize, so the image and its status/error text stay visible while the controls scroll. Also modify `GridPanel.tsx` to a `grid grid-cols-2` layout (label above input, full-width inputs, same ids/labels) so it does not wrap awkwardly (and lets the Preset select shrink: `min-w-0 flex-1` in `ScenePanel.tsx`) in the narrower right pane, and add to `App.test.tsx` a test that the separator, canvas and controls render.

**Step 4: Run** `pnpm --filter @gcc/web test`, `pnpm test`, `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `dist`). All earlier component tests must still pass unchanged.

**Step 5: Commit**
```bash
git add -A
git commit -m "feat(web): resizable split pane"
```

---

### Task 9: Browser verification and Phase 3a wrap-up

**Step 1: Run everything.** `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `dist` afterward); `git status --short` empty.

**Step 2: Verify in a real browser** with the Playwright tools against the dev server (see the notes above). Check and describe honestly, with screenshots you actually look at:
- First load: split pane with the hexagon-ring image on the left and the controls on the right; the canvas bitmap and rendered sizes match (`canvas.width` vs `getBoundingClientRect().width`).
- Drag the separator: the panes resize and stay within the minimums; the image never stretches (compare bitmap and rendered aspect before and after). Arrow keys on the focused separator also resize.
- Layers: add a layer, give it shape `circle` and `size` `0.3`, `fillHue` `u * 360`: it appears on top. Reorder it below layer 1 and see it covered. Remove it. Remove all layers: only the background shows, with the "No layers" note.
- Edit a formula to `nope`: the field turns red, the error names the layer and property, the image stays; fix it and the error clears.
- Sliders: add a slider, use `k1` in `size` of layer 1, drag the range: the image changes live. Rename the slider to `a b`: the error appears.
- Scene JSON: edit the JSON, Apply: layers update. Break the JSON: error shown, editor unchanged. Revert works. Load each preset: grid, layers and image change (flat honeycomb tiles with no gaps; pointy honeycomb tiles; canvas aspect right).
- Polar check (Task 1): a layer with `size` `0.3 + 0.5 * (r < 0.8)` or `fillHue` `r * 300` on a 30 x 10 square grid shows round rings, not ellipses.
- No console errors besides the favicon 404.

**Step 3: Update the design doc.**
- Phases list: 3a done; 3b (CodeMirror formula editors with error markers and autocomplete from the registry, slider UI polish) next.
- Add "Phase 3 decisions (UI)": the split into 3a/3b, aspect-correct `r`/`theta` (definition and effect), web tests with Vitest + Testing Library + fake canvas, state in a pure reducer with `computeFrame`, the Scene JSON panel covers background and layers only.
- Add "Phase 3a findings (carry into 3b and 4)": the installed versions of Tailwind, `@tailwindcss/vite`, Testing Library, jsdom; deviations from this plan made during execution; known limits (formulas are plain inputs without syntax highlighting or autocomplete; no undo/redo; no persistence, so a page reload loses the scene (Phase 4); sliders and grid are not part of the Scene JSON (Phase 4 preset format must cover grid kind, size, seed, sliders and a version field); evaluation runs synchronously on every keystroke, about 15 ms at 100x100 with two layers, no debounce yet; the canvas is drawn at up to 600 px wide, no export; the split pane is not responsive on narrow screens; the preset select resets after each load).
- In "Phase 1 findings" and "Phase 2a/2b findings", mark the aspect-correct `r` item as decided and done, and the "UI notes for Phase 3" items as addressed where they are.

**Step 4: Commit**
```bash
git add docs
git commit -m "docs: record Phase 3 decisions and Phase 3a findings"
```
Then run a final whole-branch review and finish the branch (merge, PR or keep) per the project workflow.

---

## Later phases (to be detailed when reached)

**Phase 3b: Editors.** CodeMirror 6 single-line formula editors in the layer editor: inline error markers at the reported positions, autocomplete for variables (`x y u v r theta t`, `q s` on hex grids, slider names), functions (with arity from `FUNCTION_ARITY`) and constants (`pi e`), hover help from the registry descriptions; slider UI polish.

**Phase 4: Presets and export.** Versioned zod preset schema (scene plus grid kind, orientation, size, seed, sliders), localStorage manager, JSON import/export, shipped presets with cell-record snapshot tests, PNG at any pixel size, SVG writer with cell cap reusing `resolveGeometry` and `hsla`.

**Phase 5: CLI/MCP.** `cli` package with `@napi-rs/canvas`: render, validate and list commands; then an MCP server over the same functions.

**Later:** animation with `t` (struct-of-arrays output, compile once evaluate per frame), WebGL/GLSL backend, more shapes (line, star), audio and cursor variables, double-buffered state, neighbor lookup, video capture.
