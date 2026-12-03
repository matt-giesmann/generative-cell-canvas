# Generative Cell Canvas, Phase 2a: Cell Model Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (or superpowers:subagent-driven-development in one session).

**Goal:** Each cell draws one or more layered shapes (polygon or circle) whose size, rotation, stroke thickness, stroke color and fill color are all driven by formulas, on a background. Acceptance target: a flat-top hexagon ring in each cell, smaller than the cell so the background shows through, with size, ring thickness, ring color and inner color all varying per cell, plus a second shape layered on top.

**Architecture:** A property registry and a shape registry (queryable, one entry per property or shape) replace Phase 1's single `hue` property. The pipeline evaluates the registry's properties per layer (`evaluateScene` = background + layers array). A pure geometry module turns property values into radii and stroke widths (reusable by a later SVG writer). A new renderer draws background, then each layer's shapes in order, through a larger Canvas interface `ShapeCtx2D extends Ctx2D`. Square grid only; the hex grid is Phase 2b.

**Tech Stack:** TypeScript 7, Vitest 5, pnpm 12, Node 22.12+, React + Vite (web page only). No new dependencies.

**Design reference:** `docs/plans/2026-12-02-generative-cell-canvas-design.md`, section "Phase 2 decisions (cell model)" (units, stroke alignment, flat-top polygons, color channels, property list). Read it first.

**Before starting:** create a branch: `git checkout -b phase-2a-cell-model` (do not work on `master`). Confirm `node -v` is 22.x and `pnpm test` passes (114 tests).

**Notes that apply to every task**
- Bash cwd resets between calls in this environment: prefix commands with `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && ...`. Run pnpm with `< /dev/null`.
- Core stays DOM-free (tsconfig lib ES2022 only). No `window`, `document`, Node built-ins in `packages/core/src`.
- Tests first: write the test, run it, see it fail, implement, see it pass. Do not weaken a test to make it pass; if a plan assertion is wrong, report exactly what differs.
- Commit message trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- Where a task says "sync the plan", update this file's task blocks to match what was committed (only that section, keep LF line endings).

---

### Task 1: Property and shape registries

**Files:**
- Create: `packages/core/src/registry/properties.ts`, `packages/core/src/registry/shapes.ts`
- Test: `packages/core/src/registry/registry.test.ts`

**Step 1: Write the failing test** `packages/core/src/registry/registry.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { LAYER_PROPERTIES, getProperty, listProperties } from "./properties";
import { SHAPES, getShape, listShapes } from "./shapes";

describe("property registry", () => {
  it("lists exactly the layer properties", () => {
    expect(listProperties().map((p) => p.name).sort()).toEqual(
      [
        "fillAlpha", "fillHue", "fillLight", "fillSat",
        "rotation", "sides", "size",
        "strokeAlign", "strokeAlpha", "strokeHue", "strokeLight", "strokeSat", "strokeWidth",
        "visible",
      ].sort()
    );
  });

  it("has unique names and defaults inside their own ranges", () => {
    const names = LAYER_PROPERTIES.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    for (const p of LAYER_PROPERTIES) {
      expect(Number.isFinite(p.default)).toBe(true);
      if (p.min !== undefined) expect(p.default).toBeGreaterThanOrEqual(p.min);
      if (p.max !== undefined) expect(p.default).toBeLessThanOrEqual(p.max);
      expect(p.description.length).toBeGreaterThan(0);
      expect(p.unit.length).toBeGreaterThan(0);
    }
  });

  it("has the documented defaults", () => {
    expect(getProperty("fillHue")?.default).toBe(200);
    expect(getProperty("size")?.default).toBe(1);
    expect(getProperty("sides")?.default).toBe(6);
    expect(getProperty("rotation")?.default).toBe(0);
    expect(getProperty("strokeWidth")?.default).toBe(0);
    expect(getProperty("strokeAlign")?.default).toBe(0);
    expect(getProperty("visible")?.default).toBe(1);
    expect(getProperty("fillAlpha")?.default).toBe(1);
    expect(getProperty("strokeAlpha")?.default).toBe(1);
  });

  it("looks properties up by exact own name only", () => {
    expect(getProperty("size")?.unit).toMatch(/fraction of cell/);
    expect(getProperty("nope")).toBeUndefined();
    expect(getProperty("constructor")).toBeUndefined();
    expect(getProperty("__proto__")).toBeUndefined();
  });

  it("is frozen", () => {
    expect(Object.isFrozen(LAYER_PROPERTIES)).toBe(true);
    expect(Object.isFrozen(LAYER_PROPERTIES[0])).toBe(true);
  });
});

describe("shape registry", () => {
  it("lists polygon and circle", () => {
    expect(listShapes().map((s) => s.name)).toEqual(["polygon", "circle"]);
  });

  it("describes how each shape uses sides", () => {
    expect(getShape("polygon")?.usesSides).toBe(true);
    expect(getShape("circle")?.usesSides).toBe(false);
  });

  it("looks shapes up by exact own name only", () => {
    expect(getShape("star")).toBeUndefined();
    expect(getShape("constructor")).toBeUndefined();
    expect(getShape("toString")).toBeUndefined();
  });

  it("is frozen with a description for each shape", () => {
    expect(Object.isFrozen(SHAPES)).toBe(true);
    for (const s of SHAPES) expect(s.description.length).toBeGreaterThan(0);
  });
});
```

**Step 2: Run to verify it fails.** `pnpm --filter @gcc/core test registry`  Expected: FAIL (cannot resolve `./properties`). (Vitest's reporter may print no detail on Node 20; on Node 22 it prints the error.)

**Step 3: Implement.**

`packages/core/src/registry/properties.ts`:
```ts
/** One per-layer property that a formula can drive. */
export interface PropertyDef {
  name: string;
  default: number;
  min?: number;
  max?: number;
  /** Human-readable unit, shown by UIs and listed to chat sessions. */
  unit: string;
  description: string;
}

const DEFS: PropertyDef[] = [
  { name: "fillHue", default: 200, unit: "degrees (wraps)", description: "Hue of the fill color." },
  { name: "fillSat", default: 0.7, min: 0, max: 1, unit: "0-1", description: "Saturation of the fill color." },
  { name: "fillLight", default: 0.5, min: 0, max: 1, unit: "0-1", description: "Lightness of the fill color." },
  { name: "fillAlpha", default: 1, min: 0, max: 1, unit: "0-1", description: "Opacity of the fill. 0 draws no fill." },
  { name: "strokeHue", default: 0, unit: "degrees (wraps)", description: "Hue of the stroke color." },
  { name: "strokeSat", default: 0.7, min: 0, max: 1, unit: "0-1", description: "Saturation of the stroke color." },
  { name: "strokeLight", default: 0.6, min: 0, max: 1, unit: "0-1", description: "Lightness of the stroke color." },
  { name: "strokeAlpha", default: 1, min: 0, max: 1, unit: "0-1", description: "Opacity of the stroke. 0 draws no stroke." },
  {
    name: "strokeWidth", default: 0, min: 0, unit: "fraction of cell",
    description: "Stroke thickness as a fraction of the cell's smaller side. 0 draws no stroke.",
  },
  {
    name: "strokeAlign", default: 0, min: 0, max: 1, unit: "0-1",
    description: "Where the stroke sits on the outline: 0 grows inward (default), 0.5 is centered, 1 grows outward.",
  },
  {
    name: "size", default: 1, min: 0, unit: "fraction of cell",
    description: "Diameter of the shape's circumscribed circle as a fraction of the cell's smaller side. 1 fills the cell.",
  },
  {
    name: "rotation", default: 0, unit: "radians",
    description: "Rotation about the cell center. A polygon's first vertex points right, so 6 sides is flat-top at 0.",
  },
  { name: "sides", default: 6, min: 3, max: 64, unit: "count", description: "Number of polygon sides (rounded). Ignored by circle." },
  { name: "visible", default: 1, unit: "shown above 0.5", description: "The layer is drawn in a cell only when this is above 0.5." },
];

export const LAYER_PROPERTIES: readonly Readonly<PropertyDef>[] = Object.freeze(
  DEFS.map((d) => Object.freeze({ ...d }))
);

export function listProperties(): readonly Readonly<PropertyDef>[] {
  return LAYER_PROPERTIES;
}

export function getProperty(name: string): Readonly<PropertyDef> | undefined {
  return LAYER_PROPERTIES.find((p) => p.name === name);
}
```

`packages/core/src/registry/shapes.ts`:
```ts
/** A shape a layer can draw. Geometry lives in render/geometry.ts. */
export interface ShapeDef {
  name: string;
  description: string;
  /** Whether the `sides` property applies. */
  usesSides: boolean;
}

export const SHAPES: readonly Readonly<ShapeDef>[] = Object.freeze([
  Object.freeze({
    name: "polygon",
    description: "Regular polygon. The first vertex points right, so 6 sides is a flat-top hexagon. Uses the `sides` property.",
    usesSides: true,
  }),
  Object.freeze({ name: "circle", description: "Circle. Ignores `sides`.", usesSides: false }),
]);

export function listShapes(): readonly Readonly<ShapeDef>[] {
  return SHAPES;
}

export function getShape(name: string): Readonly<ShapeDef> | undefined {
  return SHAPES.find((s) => s.name === name);
}
```

**Step 4: Run to verify it passes.** `pnpm --filter @gcc/core test registry`, then `pnpm --filter @gcc/core typecheck`.

**Step 5: Commit**
```bash
git add packages/core/src/registry
git commit -m "feat(core): add property and shape registries"
```

---

### Task 2: Pipeline driven by the property registry (hue becomes fillHue)

**Files:**
- Modify: `packages/core/src/pipeline.ts`, `packages/core/src/formula/compile.ts`, `packages/core/src/render/canvas.ts`, `packages/web/src/App.tsx`
- Modify tests: `packages/core/src/pipeline.test.ts`, `packages/core/src/render/canvas.test.ts`, `packages/core/src/index.test.ts`, `packages/core/src/formula/compile.test.ts` (only to add tests)

**What changes**
1. `packages/core/src/pipeline.ts`: replace the one-entry `PROPERTY_DEFAULTS` with a table derived from the registry. Keep the export name (it stays provisional):
```ts
import { LAYER_PROPERTIES } from "./registry/properties";

export const PROPERTY_DEFAULTS: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(LAYER_PROPERTIES.map((p) => [p.name, p.default]))
);
```
   Everything else in `evaluateGrid` already iterates `PROPERTY_DEFAULTS`, so every cell record now carries all 14 properties. Update the doc comment above it (it says "Phase 1 has one property").
2. Report which property a formula error came from. In `compile.ts` add optional public fields to `FormulaError`: `property?: string; layerIndex?: number;` (mutable, set by the pipeline). In `evaluateGrid`, wrap the `compileFormula(...)` call:
```ts
    try {
      compiled[prop] = compileFormula(text, { variables, functions });
    } catch (err) {
      if (err instanceof FormulaError) err.property = prop;
      throw err;
    }
```
   (import `FormulaError` from "./formula/compile").
3. Rename the property `hue` to `fillHue` everywhere it is used as a property: `render/canvas.ts` (`values.fillHue`), `packages/web/src/App.tsx` (`formulas: { fillHue: formula }`, `onNonFinite` message unchanged), and all tests.

**Step 1: Update and extend the tests first.**
- In `pipeline.test.ts`: replace the property name `hue` with `fillHue` (formulas, `values.hue`, `onNonFinite` expectations). The default for `fillHue` is now 200, not 0: assertions that expected the default `0` (blank or missing formula, non-finite fallback, `sqrt(-1)`, `1 / (x - 1)` cases, the `onNonFinite` counts) must expect `PROPERTY_DEFAULTS.fillHue`. The first test's formula `x * 90 + y * 10` and all other numeric expectations are unchanged.
- In `canvas.test.ts` and `index.test.ts`: `hue` becomes `fillHue` in formulas and hand-built `values`. The expected CSS strings are unchanged.
- Add to `pipeline.test.ts`:
```ts
  it("gives every cell a value for every registry property, using defaults when no formula is set", () => {
    const records = evaluateGrid(grid, { formulas: {}, seed: 1 });
    for (const r of records) expect(r.values).toEqual({ ...PROPERTY_DEFAULTS });
    expect(Object.keys(PROPERTY_DEFAULTS).sort()).toEqual(listProperties().map((p) => p.name).sort());
  });

  it("evaluates several properties independently", () => {
    const records = evaluateGrid(grid, { formulas: { size: "0.5 + x * 0.25", strokeWidth: "y * 0.1", rotation: "pi / 6" }, seed: 1 });
    expect(records.map((r) => r.values.size)).toEqual([0.5, 0.75, 0.5, 0.75]);
    expect(records.map((r) => r.values.strokeWidth)).toEqual([0, 0, 0.1, 0.1]);
    expect(records.every((r) => r.values.rotation === Math.PI / 6)).toBe(true);
    expect(records.every((r) => r.values.fillHue === PROPERTY_DEFAULTS.fillHue)).toBe(true);
  });

  it("records which property a formula error came from", () => {
    try {
      evaluateGrid(grid, { formulas: { size: "1", strokeWidth: "nope" }, seed: 1 });
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(FormulaError);
      expect((err as FormulaError).property).toBe("strokeWidth");
    }
  });
```
  (add imports `listProperties` from "./registry/properties" and `FormulaError` from "./formula/compile`).

**Step 2: Run to verify the new and renamed tests fail**, then implement the changes above, then run the whole suite.

**Step 3: Verify.** `pnpm test && pnpm typecheck && pnpm --filter @gcc/web build` (delete `packages/web/dist` afterward). The web page still shows one hue box; typing `u * 360` must still work (it now drives `fillHue`).

**Step 4: Commit.** `git add -A` is acceptable here only after `git status --short` shows nothing but the files listed above and the plan sync.
```bash
git commit -m "refactor(core): drive pipeline from the property registry, hue becomes fillHue"
```

---

### Task 3: Scenes: background and layers

**Files:**
- Create: `packages/core/src/scene.ts`
- Modify: `packages/core/src/pipeline.ts` (export `checkSliders`; extend `PipelineError`)
- Test: `packages/core/src/scene.test.ts`

**Step 1: Extend `PipelineError` and export `checkSliders`** in `pipeline.ts`:
```ts
export class PipelineError extends Error {
  constructor(
    message: string,
    public kind: "slider" | "property" | "formulas" | "scene",
    public propertyName?: string,
    public layerIndex?: number,
  ) {
    super(message);
    this.name = "PipelineError";
  }
}

export function checkSliders(sliders: Record<string, number>): void { /* unchanged body */ }
```
(`checkSliders` is exported from the module for `scene.ts` but is NOT re-exported from `index.ts`.) The existing three-argument calls keep working.

**Step 2: Write the failing test** `packages/core/src/scene.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { evaluateScene, DEFAULT_BACKGROUND, type SceneSpec } from "./scene";
import { createSquareGrid } from "./grid/square";
import { FormulaError } from "./formula/compile";
import { PipelineError, PROPERTY_DEFAULTS } from "./pipeline";

const grid = createSquareGrid(2, 2);
const run = (scene: unknown, extra: object = {}) => evaluateScene(grid, scene as SceneSpec, { seed: 1, ...extra });

describe("evaluateScene", () => {
  it("evaluates each layer on the same cells, in layer order", () => {
    const out = run({
      layers: [
        { shape: "polygon", formulas: { size: "0.5" } },
        { shape: "circle", formulas: { size: "0.25 + x * 0.25" } },
      ],
    });
    expect(out.layers.map((l) => l.shape)).toEqual(["polygon", "circle"]);
    expect(out.layers[0].records.map((r) => r.values.size)).toEqual([0.5, 0.5, 0.5, 0.5]);
    expect(out.layers[1].records.map((r) => r.values.size)).toEqual([0.25, 0.5, 0.25, 0.5]);
    expect(out.layers[0].records.map((r) => r.cell)).toEqual(out.layers[1].records.map((r) => r.cell));
  });

  it("keeps layers independent: one layer's formulas do not leak into another", () => {
    const out = run({ layers: [{ shape: "polygon", formulas: { fillHue: "10" } }, { shape: "polygon" }] });
    expect(out.layers[0].records[0].values.fillHue).toBe(10);
    expect(out.layers[1].records[0].values.fillHue).toBe(PROPERTY_DEFAULTS.fillHue);
  });

  it("uses the default background when none is given, and a copy of it", () => {
    const out = run({ layers: [] });
    expect(out.background).toEqual(DEFAULT_BACKGROUND);
    expect(out.background).not.toBe(DEFAULT_BACKGROUND);
    expect(out.layers).toEqual([]);
  });

  it("passes a given background through", () => {
    const out = run({ background: { hue: 220, saturation: 0.3, lightness: 0.08 }, layers: [] });
    expect(out.background).toEqual({ hue: 220, saturation: 0.3, lightness: 0.08 });
  });

  it("shares sliders across layers", () => {
    const out = run({ layers: [{ shape: "polygon", formulas: { size: "k" } }, { shape: "circle", formulas: { size: "k * 2" } }] }, { sliders: { k: 0.25 } });
    expect(out.layers[0].records[0].values.size).toBe(0.25);
    expect(out.layers[1].records[0].values.size).toBe(0.5);
  });

  it("validates sliders even when there are no layers", () => {
    expect(() => run({ layers: [] }, { sliders: { "a b": 1 } })).toThrow(/slider name/i);
  });

  it("rejects a scene that is not an object with a layers array", () => {
    for (const bad of [null, undefined, 5, "x", [], {}, { layers: "no" }, { layers: {} }]) {
      expect(() => run(bad)).toThrow(PipelineError);
    }
    try {
      run({});
    } catch (err) {
      expect((err as PipelineError).kind).toBe("scene");
    }
  });

  it("rejects unknown shapes and non-object layers, naming the layer", () => {
    try {
      run({ layers: [{ shape: "polygon" }, { shape: "star" }] });
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(PipelineError);
      const pe = err as PipelineError;
      expect(pe.kind).toBe("scene");
      expect(pe.layerIndex).toBe(1);
      expect(pe.message).toBe("Layer 2: unknown shape 'star'");
    }
    expect(() => run({ layers: [null] })).toThrow(/layer 1 must be an object/i);
    expect(() => run({ layers: [{}] })).toThrow(/unknown shape/i);
    expect(() => run({ layers: [{ shape: "constructor" }] })).toThrow(/unknown shape/i);
  });

  it("rejects a sparse layers array", () => {
    try {
      // eslint-disable-next-line no-sparse-arrays
      run({ layers: [, { shape: "polygon" }] });
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(PipelineError);
      expect((err as PipelineError).kind).toBe("scene");
      expect((err as PipelineError).layerIndex).toBe(0);
      expect((err as PipelineError).message).toMatch(/layer 1 must be an object/i);
    }
  });

  it("rejects an invalid background", () => {
    expect(() => run({ background: { hue: 1, saturation: "a", lightness: 0 }, layers: [] })).toThrow(/background/i);
    expect(() => run({ background: { hue: NaN, saturation: 0, lightness: 0 }, layers: [] })).toThrow(/background/i);
    expect(() => run({ background: 5, layers: [] })).toThrow(/background/i);
  });

  it("tags formula errors with the layer and the property", () => {
    try {
      run({ layers: [{ shape: "polygon" }, { shape: "circle", formulas: { size: "1", strokeWidth: "nope" } }] });
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(FormulaError);
      const fe = err as FormulaError;
      expect(fe.layerIndex).toBe(1);
      expect(fe.property).toBe("strokeWidth");
    }
  });

  it("tags unknown-property errors with the layer", () => {
    try {
      run({ layers: [{ shape: "polygon", formulas: { sparkle: "1" } }] });
      throw new Error("expected throw");
    } catch (err) {
      const pe = err as PipelineError;
      expect(pe.kind).toBe("property");
      expect(pe.layerIndex).toBe(0);
    }
  });

  it("does not tag slider errors with a layer (sliders belong to the scene)", () => {
    try {
      run({ layers: [{ shape: "polygon" }] }, { sliders: { pi: 1 } });
      throw new Error("expected throw");
    } catch (err) {
      expect((err as PipelineError).kind).toBe("slider");
      expect((err as PipelineError).layerIndex).toBeUndefined();
    }
  });

  it("reports non-finite fallbacks with the layer index", () => {
    const calls: unknown[][] = [];
    run(
      { layers: [{ shape: "polygon" }, { shape: "circle", formulas: { size: "sqrt(0 - 1)" } }] },
      { onNonFinite: (...args: unknown[]) => calls.push(args) }
    );
    expect(calls).toEqual([[1, "size", 4, 4]]);
  });
});
```

**Step 3: Run to verify it fails** (cannot resolve `./scene`).

**Step 4: Implement** `packages/core/src/scene.ts`:
```ts
import { FormulaError } from "./formula/compile";
import type { Grid } from "./grid/types";
import { checkSliders, evaluateGrid, PipelineError, type CellRecord } from "./pipeline";
import { getShape } from "./registry/shapes";

/** Scene background color. Saturation and lightness are 0-1. */
export interface Background {
  hue: number;
  saturation: number;
  lightness: number;
}

export const DEFAULT_BACKGROUND: Readonly<Background> = Object.freeze({ hue: 0, saturation: 0, lightness: 0.07 });

/** One layer: a shape and a formula per property (missing or blank means the property default). */
export interface LayerSpec {
  shape: string;
  formulas?: Record<string, string>;
}

/** A scene: a background and layers drawn in array order (later layers on top). */
export interface SceneSpec {
  background?: Background;
  layers: LayerSpec[];
}

export interface SceneOptions {
  seed: number;
  sliders?: Record<string, number>;
  /** Like the pipeline's onNonFinite, plus the zero-based layer index. */
  onNonFinite?: (layerIndex: number, property: string, count: number, total: number) => void;
}

export interface EvaluatedLayer {
  shape: string;
  records: CellRecord[];
}

export interface EvaluatedScene {
  background: Background;
  layers: EvaluatedLayer[];
}

function sceneError(message: string, layerIndex?: number): PipelineError {
  return new PipelineError(message, "scene", undefined, layerIndex);
}

function resolveBackground(bg: unknown): Background {
  if (bg === undefined) return { ...DEFAULT_BACKGROUND };
  const b = bg as Partial<Background> | null;
  if (
    b === null || typeof b !== "object" ||
    ![b.hue, b.saturation, b.lightness].every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    throw sceneError("Background must be an object with finite numeric hue, saturation and lightness");
  }
  return { hue: b.hue as number, saturation: b.saturation as number, lightness: b.lightness as number };
}

/**
 * Evaluate a scene on a grid: validates the scene, then evaluates each layer's
 * formulas for every cell (see `evaluateGrid`). Layers are independent; sliders
 * and the noise seed are shared.
 *
 * Errors: PipelineError kind "scene" for a malformed scene, an unknown shape or
 * a bad background; kind "slider"; and for a layer's own problems (unknown
 * property, non-text formula) kind "property"/"formulas" with `layerIndex` set.
 * FormulaError carries `layerIndex` and `property`. Everything is validated
 * before any layer is evaluated where possible.
 */
export function evaluateScene(grid: Grid, scene: SceneSpec, opts: SceneOptions): EvaluatedScene {
  if (scene === null || typeof scene !== "object" || !Array.isArray(scene.layers)) {
    throw sceneError("Scene must be an object with a 'layers' array");
  }
  checkSliders(opts.sliders ?? {});
  const background = resolveBackground(scene.background);
  // Indexed loops, not forEach/map: those skip the holes of a sparse array.
  for (let i = 0; i < scene.layers.length; i++) {
    const layer = scene.layers[i];
    if (layer === null || typeof layer !== "object") throw sceneError(`Layer ${i + 1} must be an object`, i);
    if (typeof layer.shape !== "string" || !getShape(layer.shape)) {
      throw sceneError(`Layer ${i + 1}: unknown shape '${String(layer.shape)}'`, i);
    }
  }

  const layers: EvaluatedLayer[] = [];
  for (let i = 0; i < scene.layers.length; i++) {
    const layer = scene.layers[i];
    try {
      const records = evaluateGrid(grid, {
        formulas: layer.formulas ?? {},
        seed: opts.seed,
        sliders: opts.sliders,
        onNonFinite: opts.onNonFinite ? (p, c, t) => opts.onNonFinite!(i, p, c, t) : undefined,
      });
      layers.push({ shape: layer.shape, records });
    } catch (err) {
      if (err instanceof FormulaError) err.layerIndex = i;
      else if (err instanceof PipelineError && err.kind !== "slider") err.layerIndex = i;
      throw err;
    }
  }
  return { background, layers };
}
```

**Step 5: Run to verify it passes**, then the whole core suite and typecheck.

**Step 6: Commit**
```bash
git add packages/core/src/scene.ts packages/core/src/scene.test.ts packages/core/src/pipeline.ts
git commit -m "feat(core): evaluate scenes with a background and layers"
```

---

### Task 4: Shape geometry (pure math)

**Files:**
- Create: `packages/core/src/render/geometry.ts`
- Test: `packages/core/src/render/geometry.test.ts`

This module turns a cell's property values into radii and a stroke width, in pixels. It has no drawing code, so an SVG writer can reuse it. Rules (from the design doc): `size` is the diameter of the circumscribed circle as a fraction of the cell's smaller side; the stroke band lies between `apothem - w*(1 - align)` and `apothem + w*align` (inward, centered or outward), clamped so the inner edge never passes the shape center.

**Step 1: Write the failing test** `packages/core/src/render/geometry.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { resolveGeometry, polygonVertices } from "./geometry";
import type { Cell } from "../grid/types";

// A 1x1 grid rendered at 100x100 px: scale 100, the cell is 100 px across.
const cell: Cell = { col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1 };
const vals = (o: Record<string, number> = {}) => ({
  size: 1, sides: 6, strokeWidth: 0, strokeAlign: 0, rotation: 0, ...o,
});
const A = Math.cos(Math.PI / 6); // hexagon apothem / radius

describe("resolveGeometry: circle", () => {
  it("places the circle at the cell center, in pixels", () => {
    const g = resolveGeometry("circle", vals(), cell, 100, 100);
    expect(g).toMatchObject({ kind: "circle", cx: 50, cy: 50, fillRadius: 50, strokeWidth: 0 });
  });

  it("scales the radius with size", () => {
    expect(resolveGeometry("circle", vals({ size: 0.5 }), cell, 100, 100).fillRadius).toBe(25);
  });

  it("puts the stroke inward, centered or outward of the outline", () => {
    const at = (strokeAlign: number) => resolveGeometry("circle", vals({ strokeWidth: 0.1, strokeAlign }), cell, 100, 100);
    expect(at(0).strokeRadius).toBe(45);
    expect(at(0.5).strokeRadius).toBe(50);
    expect(at(1).strokeRadius).toBe(55);
    expect(at(0).strokeWidth).toBe(10);
  });

  it("clamps an inward stroke so it cannot pass the center", () => {
    const g = resolveGeometry("circle", vals({ strokeWidth: 1, strokeAlign: 0 }), cell, 100, 100);
    expect(g.strokeWidth).toBe(50);
    expect(g.strokeRadius).toBe(25);
  });

  it("uses the cell's smaller side, in pixels, for non-square cells", () => {
    const wide: Cell = { col: 0, row: 0, cx: 1, cy: 0.5, width: 2, height: 1 };
    const g = resolveGeometry("circle", vals(), wide, 100, 100); // 200 x 100 px cell
    expect(g.fillRadius).toBe(50);
    expect(g.cx).toBe(100);
  });

  it("uses different x and y scales for the center", () => {
    const g = resolveGeometry("circle", vals(), cell, 200, 100); // pixel cell is 200 x 100
    expect(g.cx).toBe(100);
    expect(g.cy).toBe(50);
    expect(g.fillRadius).toBe(50);
  });
});

describe("resolveGeometry: polygon", () => {
  it("uses size as the circumradius fraction", () => {
    const g = resolveGeometry("polygon", vals(), cell, 100, 100);
    expect(g).toMatchObject({ kind: "polygon", sides: 6, fillRadius: 50 });
  });

  it("has the stroke path radius equal the outline radius when centered", () => {
    const g = resolveGeometry("polygon", vals({ strokeWidth: 0.1, strokeAlign: 0.5 }), cell, 100, 100);
    expect(g.strokeRadius).toBeCloseTo(50, 9);
  });

  it("offsets the stroke by apothem, not radius, for an inward hexagon stroke", () => {
    const g = resolveGeometry("polygon", vals({ strokeWidth: 0.1, strokeAlign: 0 }), cell, 100, 100);
    expect(g.strokeWidth).toBe(10);
    expect(g.strokeRadius).toBeCloseTo((50 * A - 5) / A, 9);
  });

  it("offsets outward strokes the same way", () => {
    const g = resolveGeometry("polygon", vals({ strokeWidth: 0.1, strokeAlign: 1 }), cell, 100, 100);
    expect(g.strokeRadius).toBeCloseTo((50 * A + 5) / A, 9);
  });

  it("rounds and clamps sides to 3..64", () => {
    expect(resolveGeometry("polygon", vals({ sides: 2.4 }), cell, 100, 100).sides).toBe(3);
    expect(resolveGeometry("polygon", vals({ sides: 5.6 }), cell, 100, 100).sides).toBe(6);
    expect(resolveGeometry("polygon", vals({ sides: 1000 }), cell, 100, 100).sides).toBe(64);
  });

  it("clamps negative size and stroke width to 0", () => {
    const g = resolveGeometry("polygon", vals({ size: -1, strokeWidth: -1 }), cell, 100, 100);
    expect(g.fillRadius).toBe(0);
    expect(g.strokeWidth).toBe(0);
  });

  it("clamps strokeAlign to 0..1 and passes rotation through", () => {
    const g = resolveGeometry("circle", vals({ strokeWidth: 0.1, strokeAlign: 5, rotation: 0.5 }), cell, 100, 100);
    expect(g.strokeRadius).toBe(55);
    expect(g.rotation).toBe(0.5);
  });

  it("ignores sides for circles", () => {
    expect(resolveGeometry("circle", vals({ sides: 3 }), cell, 100, 100).sides).toBe(0);
  });

  it("rejects an unknown shape", () => {
    expect(() => resolveGeometry("star", vals(), cell, 100, 100)).toThrow(/unknown shape/i);
  });
});

describe("polygonVertices", () => {
  it("starts at angle 0 (pointing right), so a hexagon is flat-top", () => {
    const v = polygonVertices(6, 50);
    expect(v).toHaveLength(6);
    expect(v[0].x).toBeCloseTo(50, 9);
    expect(v[0].y).toBeCloseTo(0, 9);
    expect(v[1].x).toBeCloseTo(25, 9);
    expect(v[1].y).toBeCloseTo(50 * A, 9);
    expect(v[3].x).toBeCloseTo(-50, 9);
    // flat top: the two topmost vertices share a y value
    const ys = v.map((p) => p.y);
    const minY = Math.min(...ys);
    expect(ys.filter((y) => Math.abs(y - minY) < 1e-9)).toHaveLength(2);
  });

  it("puts every vertex at the given radius", () => {
    for (const p of polygonVertices(7, 30)) expect(Math.hypot(p.x, p.y)).toBeCloseTo(30, 9);
  });
});

describe("resolveGeometry: hardening and clamps", () => {
  const poly = (o: Record<string, number>) => resolveGeometry("polygon", vals(o), cell, 100, 100);
  const circ = (o: Record<string, number>) => resolveGeometry("circle", vals(o), cell, 100, 100);

  it("offsets triangle strokes by apothem / cos(PI/3)", () => {
    const c = Math.cos(Math.PI / 3);
    const ap = 50 * c;
    expect(poly({ sides: 3, strokeWidth: 0.1, strokeAlign: 0 }).strokeRadius).toBeCloseTo((ap - 5) / c, 9);
    expect(poly({ sides: 3, strokeWidth: 0.1, strokeAlign: 1 }).strokeRadius).toBeCloseTo((ap + 5) / c, 9);
  });

  it("offsets square strokes by apothem / cos(PI/4)", () => {
    const c = Math.cos(Math.PI / 4);
    const ap = 50 * c;
    expect(poly({ sides: 4, strokeWidth: 0.1, strokeAlign: 0 }).strokeRadius).toBeCloseTo((ap - 5) / c, 9);
    expect(poly({ sides: 4, strokeWidth: 0.1, strokeAlign: 1 }).strokeRadius).toBeCloseTo((ap + 5) / c, 9);
  });

  it("clamps an inward polygon stroke to the apothem", () => {
    const g = poly({ strokeWidth: 1, strokeAlign: 0 });
    expect(g.strokeWidth).toBeCloseTo(50 * A, 9);
    expect(g.strokeRadius).toBeCloseTo((0.5 * 50 * A) / A, 9);
  });

  it("clamps with 0 < align < 1", () => {
    const g = circ({ strokeWidth: 1, strokeAlign: 0.5 });
    expect(g.strokeWidth).toBe(100);
    expect(g.strokeRadius).toBe(50);
  });

  it("does not clamp when align is 1", () => {
    const g = circ({ strokeWidth: 0.1, strokeAlign: 1 });
    expect(g.strokeWidth).toBe(10);
    expect(g.strokeRadius).toBe(55);
  });

  it("clamps strokeAlign below 0 to 0", () => {
    expect(circ({ strokeWidth: 0.1, strokeAlign: -3 }).strokeRadius).toBe(45);
  });

  it("caps huge stroke widths at one cell side", () => {
    const g = circ({ strokeWidth: 100, strokeAlign: 1 });
    expect(g.strokeWidth).toBe(100);
    expect(g.strokeRadius).toBe(100);
  });

  it.each(["size", "sides", "strokeWidth", "strokeAlign", "rotation"])(
    "returns finite geometry for non-finite %s",
    (key) => {
      for (const bad of [NaN, undefined, Infinity, -Infinity]) {
        for (const shape of ["polygon", "circle"]) {
          const v = { ...vals({ strokeWidth: 0.1 }), [key]: bad } as unknown as Record<string, number>;
          const g = resolveGeometry(shape, v, cell, 100, 100);
          for (const n of [g.sides, g.cx, g.cy, g.fillRadius, g.strokeRadius, g.strokeWidth, g.rotation]) {
            expect(Number.isFinite(n)).toBe(true);
          }
        }
      }
    }
  );
});
```

**Step 2: Run to verify it fails.**

**Step 3: Implement** `packages/core/src/render/geometry.ts`:
```ts
import type { Cell } from "../grid/types";

export interface Geometry {
  kind: "polygon" | "circle";
  /** Polygon side count (clamped to 3..64); 0 for circles. */
  sides: number;
  /** Cell center in pixels. */
  cx: number;
  cy: number;
  /** Circumradius (polygon) or radius (circle) of the filled shape, in pixels. */
  fillRadius: number;
  /** Radius of the path the stroke is drawn along, in pixels. */
  strokeRadius: number;
  /** Stroke line width in pixels, after clamping. */
  strokeWidth: number;
  /** Radians, applied about the cell center. */
  rotation: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(Math.max(x, lo), hi);
const finite = (x: number | undefined, fallback: number): number =>
  typeof x === "number" && Number.isFinite(x) ? x : fallback;

/**
 * Turn one cell's property values into pixel geometry. `sx` and `sy` convert
 * grid units to pixels. Sizes are fractions of the cell's smaller pixel side.
 *
 * The stroke band lies between `apothem - w * (1 - align)` and
 * `apothem + w * align`, where the apothem is the distance from the center to
 * the middle of a polygon edge (the radius for a circle). The path the stroke
 * is drawn along is the band's center line. Stroke width is also capped at one
 * cell side.
 *
 * Non-finite or missing values (undefined, NaN, Infinity) are treated as 0
 * (sides: 6), so the result is always finite. Precondition: `sx` and `sy` are
 * positive finite numbers and the cell is finite. For a regular polygon, offsetting
 * the edges by d changes the circumradius by d / cos(PI / sides).
 */
export function resolveGeometry(
  shape: string,
  values: Record<string, number>,
  cell: Cell,
  sx: number,
  sy: number
): Geometry {
  if (shape !== "polygon" && shape !== "circle") throw new Error(`Unknown shape '${shape}'`);
  const cellPx = Math.min(cell.width * sx, cell.height * sy);
  const fillRadius = (Math.max(finite(values.size, 0), 0) * cellPx) / 2;
  const sides = shape === "polygon" ? clamp(Math.round(finite(values.sides, 6)), 3, 64) : 0;
  const apothem = shape === "polygon" ? fillRadius * Math.cos(Math.PI / sides) : fillRadius;
  const align = clamp(finite(values.strokeAlign, 0), 0, 1);
  let strokeWidth = Math.max(finite(values.strokeWidth, 0), 0) * cellPx;
  if (align < 1) strokeWidth = Math.min(strokeWidth, apothem / (1 - align));
  strokeWidth = Math.min(strokeWidth, cellPx);
  const centerApothem = apothem + strokeWidth * (align - 0.5);
  const strokeRadius = shape === "polygon" ? centerApothem / Math.cos(Math.PI / sides) : centerApothem;
  return {
    kind: shape,
    sides,
    cx: cell.cx * sx,
    cy: cell.cy * sy,
    fillRadius,
    strokeRadius,
    strokeWidth,
    rotation: finite(values.rotation, 0),
  };
}

/**
 * Vertices of a regular polygon centered on the origin. The first vertex is at
 * angle 0 (pointing right), so 6 sides is a flat-top hexagon. Rotation is
 * applied by the caller (a canvas transform or an SVG transform).
 */
export function polygonVertices(sides: number, radius: number): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let k = 0; k < sides; k++) {
    const a = (2 * Math.PI * k) / sides;
    out.push({ x: radius * Math.cos(a), y: radius * Math.sin(a) });
  }
  return out;
}
```

**Step 4: Run to verify it passes**, then typecheck.

**Step 5: Commit**
```bash
git add packages/core/src/render/geometry.ts packages/core/src/render/geometry.test.ts
git commit -m "feat(core): add shape geometry (size, stroke alignment, polygon vertices)"
```

---

### Task 5: Color helper, ShapeCtx2D and the scene renderer

**Files:**
- Create: `packages/core/src/render/color.ts`, `packages/core/src/render/scene.ts`
- Modify: `packages/core/src/render/canvas.ts` (keep `Ctx2D`; remove `renderCanvas` and `checkSize`), delete `packages/core/src/render/canvas.test.ts`
- Test: `packages/core/src/render/color.test.ts`, `packages/core/src/render/scene.test.ts`

**Step 1: Write the failing color test** `packages/core/src/render/color.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { hsla } from "./color";

describe("hsla", () => {
  it("formats an hsl() string with alpha, scaling 0-1 values to percentages", () => {
    expect(hsla(200, 0.7, 0.5, 1)).toBe("hsl(200 70% 50% / 1)");
    expect(hsla(0, 0, 1, 0.25)).toBe("hsl(0 0% 100% / 0.25)");
  });

  it("clamps saturation, lightness and alpha to 0-1", () => {
    expect(hsla(10, 2, -1, 5)).toBe("hsl(10 100% 0% / 1)");
    expect(hsla(10, -0.5, 3, -2)).toBe("hsl(10 0% 100% / 0)");
  });

  it("passes the hue through unchanged (CSS wraps it)", () => {
    expect(hsla(-30, 0.5, 0.5, 1)).toBe("hsl(-30 50% 50% / 1)");
    expect(hsla(720, 0.5, 0.5, 1)).toBe("hsl(720 50% 50% / 1)");
    expect(hsla(12.5, 0.5, 0.5, 1)).toBe("hsl(12.5 50% 50% / 1)");
  });

  it("avoids floating point noise in percentages", () => {
    expect(hsla(0, 0.7, 0.07, 1)).toBe("hsl(0 70% 7% / 1)");
    expect(hsla(0, 0.123456, 0.5, 0.25)).toBe("hsl(0 12.346% 50% / 0.25)");
  });
});
```
Implement `packages/core/src/render/color.ts`:
```ts
const clamp01 = (x: number) => Math.min(Math.max(x, 0), 1);
const pct = (x: number) => Number((clamp01(x) * 100).toFixed(3));

/**
 * CSS color string from hue (degrees, any value: CSS wraps it), saturation,
 * lightness and alpha (each 0-1, clamped). Shared by every renderer so the
 * SVG writer will produce the same colors as the canvas.
 */
export function hsla(hue: number, saturation: number, lightness: number, alpha: number): string {
  return `hsl(${hue} ${pct(saturation)}% ${pct(lightness)}% / ${Number(clamp01(alpha).toFixed(4))})`;
}
```

**Step 2: Remove the Phase 1 rectangle renderer.** In `render/canvas.ts` keep only the `Ctx2D` interface and its doc comment; delete `renderCanvas` and `checkSize`. Delete `canvas.test.ts` (its size-validation and hue pass-through cases are re-created below for `renderScene`). `index.ts` still exports `renderCanvas` until Task 6; to keep every commit green, do Task 6's export change in this same commit (see Task 6 Step 1 for the index changes) or leave `renderCanvas` in place until Task 6 and delete it there. **Do the latter:** keep `renderCanvas` and `canvas.test.ts` unchanged in this task, and delete both in Task 6.

**Step 3: Write the failing renderer test** `packages/core/src/render/scene.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { renderScene, type ShapeCtx2D } from "./scene";
import { evaluateScene, type SceneSpec } from "../scene";
import { createSquareGrid } from "../grid/square";
import type { Grid } from "../grid/types";

interface Op {
  op: string;
  args: number[];
  style?: unknown;
  lineWidth?: number;
}

class FakeCtx implements ShapeCtx2D {
  ops: Op[] = [];
  lineWidth = 1;
  lineJoin = "miter";
  miterLimit = 10;
  private fillColor = "";
  private strokeColor = "";
  get fillStyle(): unknown { return this.fillColor; }
  set fillStyle(v: string) { this.fillColor = v; }
  get strokeStyle(): unknown { return this.strokeColor; }
  set strokeStyle(v: string) { this.strokeColor = v; }
  private rec(op: string, args: number[] = [], extra: Partial<Op> = {}) { this.ops.push({ op, args, ...extra }); }
  fillRect(x: number, y: number, w: number, h: number) { this.rec("fillRect", [x, y, w, h], { style: this.fillColor }); }
  save() { this.rec("save"); }
  restore() { this.rec("restore"); }
  translate(x: number, y: number) { this.rec("translate", [x, y]); }
  rotate(a: number) { this.rec("rotate", [a]); }
  beginPath() { this.rec("beginPath"); }
  moveTo(x: number, y: number) { this.rec("moveTo", [x, y]); }
  lineTo(x: number, y: number) { this.rec("lineTo", [x, y]); }
  closePath() { this.rec("closePath"); }
  arc(x: number, y: number, r: number, s: number, e: number) { this.rec("arc", [x, y, r, s, e]); }
  fill() { this.rec("fill", [], { style: this.fillColor }); }
  stroke() { this.rec("stroke", [], { style: this.strokeColor, lineWidth: this.lineWidth }); }
  names() { return this.ops.map((o) => o.op); }
}

const render = (grid: Grid, spec: SceneSpec, w = 100, h = 100) => {
  const ctx = new FakeCtx();
  renderScene(ctx, grid, evaluateScene(grid, spec, { seed: 1 }), w, h);
  return ctx;
};
const one = createSquareGrid(1, 1);
const HEX_FILL = ["beginPath", "moveTo", "lineTo", "lineTo", "lineTo", "lineTo", "lineTo", "closePath", "fill"];
const A = Math.cos(Math.PI / 6);

describe("renderScene", () => {
  it("paints only the background for a scene with no layers", () => {
    const ctx = render(createSquareGrid(2, 1), { background: { hue: 220, saturation: 0.3, lightness: 0.08 }, layers: [] }, 100, 50);
    expect(ctx.ops).toEqual([{ op: "fillRect", args: [0, 0, 100, 50], style: "hsl(220 30% 8% / 1)" }]);
  });

  it("draws a default polygon as a flat-top hexagon fill at the cell center", () => {
    const ctx = render(one, { layers: [{ shape: "polygon" }] });
    expect(ctx.names()).toEqual(["fillRect", "save", "translate", "rotate", ...HEX_FILL, "restore"]);
    expect(ctx.ops[2].args).toEqual([50, 50]);
    expect(ctx.ops[3].args).toEqual([0]);
    const first = ctx.ops.find((o) => o.op === "moveTo")!;
    expect(first.args[0]).toBeCloseTo(50, 9);
    expect(first.args[1]).toBeCloseTo(0, 9);
    expect(ctx.ops.find((o) => o.op === "fill")!.style).toBe("hsl(200 70% 50% / 1)");
  });

  it("draws a hexagon ring: fill, then an inward stroke along a smaller path", () => {
    const ctx = render(one, { layers: [{ shape: "polygon", formulas: { strokeWidth: "0.1", strokeHue: "120" } }] });
    expect(ctx.names()).toEqual([
      "fillRect", "save", "translate", "rotate", ...HEX_FILL,
      "beginPath", "moveTo", "lineTo", "lineTo", "lineTo", "lineTo", "lineTo", "closePath", "stroke", "restore",
    ]);
    const stroke = ctx.ops.find((o) => o.op === "stroke")!;
    expect(stroke.lineWidth).toBe(10);
    expect(stroke.style).toBe("hsl(120 70% 60% / 1)");
    const moves = ctx.ops.filter((o) => o.op === "moveTo");
    expect(moves[1].args[0]).toBeCloseTo((50 * A - 5) / A, 9);
    expect(ctx.lineJoin).toBe("miter");
  });

  it("draws a ring with no fill when fillAlpha is 0", () => {
    const ctx = render(one, { layers: [{ shape: "polygon", formulas: { fillAlpha: "0", strokeWidth: "0.1" } }] });
    expect(ctx.names()).not.toContain("fill");
    expect(ctx.names()).toContain("stroke");
  });

  it("draws no stroke when strokeWidth is 0 or strokeAlpha is 0", () => {
    expect(render(one, { layers: [{ shape: "polygon" }] }).names()).not.toContain("stroke");
    expect(render(one, { layers: [{ shape: "polygon", formulas: { strokeWidth: "0.1", strokeAlpha: "0" } }] }).names()).not.toContain("stroke");
  });

  it("draws circles with arc", () => {
    const ctx = render(one, { layers: [{ shape: "circle" }] });
    expect(ctx.names()).toEqual(["fillRect", "save", "translate", "rotate", "beginPath", "arc", "fill", "restore"]);
    expect(ctx.ops.find((o) => o.op === "arc")!.args).toEqual([0, 0, 50, 0, 2 * Math.PI]);
  });

  it("scales the shape with size, leaving background around it", () => {
    const ctx = render(one, { layers: [{ shape: "polygon", formulas: { size: "0.5" } }] });
    expect(ctx.ops.find((o) => o.op === "moveTo")!.args[0]).toBeCloseTo(25, 9);
  });

  it("applies rotation about the cell center", () => {
    const ctx = render(one, { layers: [{ shape: "polygon", formulas: { rotation: "pi / 6" } }] });
    expect(ctx.ops.find((o) => o.op === "rotate")!.args[0]).toBeCloseTo(Math.PI / 6, 12);
  });

  it("skips cells where visible is not above 0.5, and shapes with nothing to draw", () => {
    expect(render(one, { layers: [{ shape: "polygon", formulas: { visible: "0.5" } }] }).names()).toEqual(["fillRect"]);
    expect(render(one, { layers: [{ shape: "polygon", formulas: { size: "0" } }] }).names()).toEqual(["fillRect"]);
    expect(render(one, { layers: [{ shape: "polygon", formulas: { fillAlpha: "0" } }] }).names()).toEqual(["fillRect"]);
  });

  it("positions each cell at its own center, scaled to the pixel size", () => {
    const ctx = render(createSquareGrid(2, 1), { layers: [{ shape: "circle" }] }, 200, 100);
    const translates = ctx.ops.filter((o) => o.op === "translate").map((o) => o.args);
    expect(translates).toEqual([[50, 50], [150, 50]]);
  });

  it("draws layers in order, later layers on top", () => {
    const ctx = render(one, {
      layers: [
        { shape: "polygon", formulas: { fillHue: "10" } },
        { shape: "circle", formulas: { fillHue: "20", size: "0.5" } },
      ],
    });
    const fills = ctx.ops.filter((o) => o.op === "fill").map((o) => o.style);
    expect(fills).toEqual(["hsl(10 70% 50% / 1)", "hsl(20 70% 50% / 1)"]);
  });

  it("passes the hue through unchanged", () => {
    const ctx = render(one, { layers: [{ shape: "circle", formulas: { fillHue: "-30" } }] });
    expect(ctx.ops.find((o) => o.op === "fill")!.style).toBe("hsl(-30 70% 50% / 1)");
  });

  it("rejects bad pixel sizes", () => {
    const grid = one;
    const scene = evaluateScene(grid, { layers: [] }, { seed: 1 });
    for (const bad of [0, -1, NaN, Infinity]) {
      expect(() => renderScene(new FakeCtx(), grid, scene, bad, 100)).toThrow(RangeError);
      expect(() => renderScene(new FakeCtx(), grid, scene, 100, bad)).toThrow(/pixelHeight/);
    }
  });

  it("restores the canvas state after every shape (save and restore are balanced)", () => {
    const ctx = render(createSquareGrid(3, 3), { layers: [{ shape: "polygon", formulas: { strokeWidth: "0.1" } }] });
    const saves = ctx.names().filter((n) => n === "save").length;
    expect(saves).toBe(9);
    expect(ctx.names().filter((n) => n === "restore").length).toBe(saves);
  });
});
```

**Step 4: Run to verify it fails**, then implement `packages/core/src/render/scene.ts`:
```ts
import type { Grid } from "../grid/types";
import type { EvaluatedScene } from "../scene";
import type { Ctx2D } from "./canvas";
import { hsla } from "./color";
import { polygonVertices, resolveGeometry, type Geometry } from "./geometry";

/**
 * The Canvas 2D calls the scene renderer uses: `Ctx2D` plus strokes, paths and
 * transforms. A browser CanvasRenderingContext2D and a Node canvas context both
 * satisfy it. Style properties use the same write-only accessor pattern as
 * `Ctx2D.fillStyle`, so core never names CanvasGradient or CanvasPattern.
 */
export interface ShapeCtx2D extends Ctx2D {
  get strokeStyle(): unknown;
  set strokeStyle(value: string);
  lineWidth: number;
  lineJoin: string;
  miterLimit: number;
  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(radians: number): void;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  fill(): void;
  stroke(): void;
}

function checkSize(name: string, value: number): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be a positive finite number, got ${value}`);
  }
}

/** Trace the shape's outline at `radius`, centered on the origin (the caller has translated and rotated). */
function tracePath(ctx: ShapeCtx2D, g: Geometry, radius: number): void {
  ctx.beginPath();
  if (g.kind === "circle") {
    ctx.arc(0, 0, radius, 0, 2 * Math.PI);
    return;
  }
  polygonVertices(g.sides, radius).forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
  ctx.closePath();
}

/**
 * Draw an evaluated scene: the background, then each layer in order, one shape
 * per cell (fill first, then stroke). `pixelWidth` x `pixelHeight` is the
 * canvas size. Throws RangeError for a non-positive or non-finite size.
 */
export function renderScene(
  ctx: ShapeCtx2D,
  grid: Grid,
  scene: EvaluatedScene,
  pixelWidth: number,
  pixelHeight: number
): void {
  checkSize("pixelWidth", pixelWidth);
  checkSize("pixelHeight", pixelHeight);
  const sx = pixelWidth / grid.width;
  const sy = pixelHeight / grid.height;

  const bg = scene.background;
  ctx.fillStyle = hsla(bg.hue, bg.saturation, bg.lightness, 1);
  ctx.fillRect(0, 0, pixelWidth, pixelHeight);

  for (const layer of scene.layers) {
    for (const { cell, values } of layer.records) {
      if (!(values.visible > 0.5)) continue;
      const g = resolveGeometry(layer.shape, values, cell, sx, sy);
      const fillOn = values.fillAlpha > 0 && g.fillRadius > 0;
      const strokeOn = values.strokeAlpha > 0 && g.strokeWidth > 0 && g.strokeRadius > 0;
      if (!fillOn && !strokeOn) continue;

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
The stroke is drawn on top of the fill, so with an inward stroke the fill shows inside the ring and the stroke covers the outer band, and a translucent stroke blends over the fill.

**Step 5: Verify ShapeCtx2D accepts real contexts.** In a scratch project OUTSIDE the repo (its own tsconfig with lib ["ES2022","DOM"], strict, using the repo's `tsc`; copy `render/canvas.ts` and `render/scene.ts` there as needed with stubbed imports), confirm that `const c: ShapeCtx2D = document.createElement("canvas").getContext("2d")!` compiles, and that a structural stand-in for @napi-rs/canvas (`fillStyle`/`strokeStyle: string | CanvasGradient | CanvasPattern`, `lineJoin: CanvasLineJoin`, `fill(fillRule?)`, `arc(..., counterclockwise?)`) is assignable. If `lineJoin: string` or `fill(): void` fail against the real type, adjust the interface minimally (for example an accessor pair for `lineJoin`) and note it in the commit message. Do not leave the scratch project in the repo.

**Step 6: Run the whole core suite and typecheck, then commit.**
```bash
git add packages/core/src/render
git commit -m "feat(core): render scenes with shapes, strokes, layers and a background"
```

---

### Task 6: Public API and the hexagon-ring acceptance test

**Files:**
- Modify: `packages/core/src/index.ts`, `packages/core/src/index.test.ts`
- Delete: `packages/core/src/render/canvas.test.ts`; in `render/canvas.ts` delete `renderCanvas` and `checkSize` (keep `Ctx2D`)
- Create: `packages/core/src/hexagonRing.test.ts`

**Step 1: Update the public surface.**
- Remove `renderCanvas` from `index.ts` (the Phase 1 rectangle renderer is gone).
- Add runtime exports: `evaluateScene`, `DEFAULT_BACKGROUND`, `renderScene`, `resolveGeometry`, `polygonVertices`, `hsla`, `listProperties`, `getProperty`, `listShapes`, `getShape`.
- Add type exports (`export type`): `Background`, `LayerSpec`, `SceneSpec`, `SceneOptions`, `EvaluatedLayer`, `EvaluatedScene`, `Geometry`, `ShapeCtx2D`, `PropertyDef`, `ShapeDef`. Keep `Ctx2D`.
- Keep every existing export otherwise (`evaluateGrid`, `PROPERTY_DEFAULTS`, `PipelineError`, `FUNCTION_ARITY`, ...). Do not export `checkSliders`, `LAYER_PROPERTIES`, `SHAPES`, or anything under `testing/`.
- Update `index.test.ts`: the exact sorted runtime export list, the `typeof` checks for the new exports, and the type-usage block (add `SceneSpec`, `EvaluatedScene`, `ShapeCtx2D`, `PropertyDef`). Change the end-to-end smoke test (it used `renderCanvas`) to build a one-layer scene, `evaluateScene` and `renderScene` through the public API with a fake `ShapeCtx2D`, asserting the background `fillRect` and one hexagon fill per cell.

**Step 2: Write the acceptance test** `packages/core/src/hexagonRing.test.ts`. It imports ONLY from `"./index"`. It builds the user's target image as data and checks the draw calls:
```ts
import { describe, it, expect } from "vitest";
import { createSquareGrid, evaluateScene, renderScene, listProperties, type SceneSpec, type ShapeCtx2D } from "./index";

// A recording fake: every call is logged in order.
class FakeCtx implements ShapeCtx2D {
  log: { op: string; args: number[]; style?: unknown; lineWidth?: number }[] = [];
  lineWidth = 1;
  lineJoin = "miter";
  miterLimit = 10;
  private f = "";
  private s = "";
  get fillStyle(): unknown { return this.f; }
  set fillStyle(v: string) { this.f = v; }
  get strokeStyle(): unknown { return this.s; }
  set strokeStyle(v: string) { this.s = v; }
  private rec(op: string, args: number[] = [], extra: object = {}) { this.log.push({ op, args, ...extra }); }
  fillRect(x: number, y: number, w: number, h: number) { this.rec("fillRect", [x, y, w, h], { style: this.f }); }
  save() { this.rec("save"); }
  restore() { this.rec("restore"); }
  translate(x: number, y: number) { this.rec("translate", [x, y]); }
  rotate(a: number) { this.rec("rotate", [a]); }
  beginPath() { this.rec("beginPath"); }
  moveTo(x: number, y: number) { this.rec("moveTo", [x, y]); }
  lineTo(x: number, y: number) { this.rec("lineTo", [x, y]); }
  closePath() { this.rec("closePath"); }
  arc(x: number, y: number, r: number, a: number, b: number) { this.rec("arc", [x, y, r, a, b]); }
  fill() { this.rec("fill", [], { style: this.f }); }
  stroke() { this.rec("stroke", [], { style: this.s, lineWidth: this.lineWidth }); }
}

// The target image: a flat-top hexagon ring in every cell, smaller than the cell so the
// background shows through, with size, ring thickness, ring color and inner color all
// varying per cell; plus a second, smaller hexagon outline on top.
export const HEXAGON_RING: SceneSpec = {
  background: { hue: 220, saturation: 0.3, lightness: 0.08 },
  layers: [
    {
      shape: "polygon",
      formulas: {
        sides: "6",
        size: "0.5 + 0.4 * noise(u * 4, v * 4)",
        strokeWidth: "0.04 + 0.12 * v",
        strokeAlign: "0",
        strokeHue: "u * 300",
        strokeSat: "0.8",
        strokeLight: "0.55",
        fillHue: "u * 300 + 150",
        fillSat: "0.6",
        fillLight: "0.25 + 0.3 * noise(u * 6, v * 6)",
      },
    },
    {
      shape: "polygon",
      formulas: {
        size: "0.2 + 0.15 * sin(x * 0.7)",
        rotation: "pi / 6",
        fillAlpha: "0",
        strokeWidth: "0.03 + 0.04 * u",
        strokeHue: "(1 - u) * 300",
      },
    },
  ],
};

const COLS = 12;
const ROWS = 8;
const PX = 600; // 50 px cells on a 600 x 400 canvas
const grid = createSquareGrid(COLS, ROWS);
const draw = (spec: SceneSpec = HEXAGON_RING) => {
  const ctx = new FakeCtx();
  renderScene(ctx, grid, evaluateScene(grid, spec, { seed: 7 }), PX, 400);
  return ctx.log;
};

describe("hexagon ring acceptance", () => {
  it("draws background first, then every cell of layer 1 (fill and stroke), then layer 2 (stroke only)", () => {
    const log = draw();
    const cells = COLS * ROWS;
    expect(log[0]).toMatchObject({ op: "fillRect", args: [0, 0, PX, 400], style: "hsl(220 30% 8% / 1)" });
    expect(log.filter((o) => o.op === "fill")).toHaveLength(cells); // layer 2 has no fill
    expect(log.filter((o) => o.op === "stroke")).toHaveLength(cells * 2);
    // layer 1 is drawn completely before layer 2 starts
    const strokes = log.filter((o) => o.op === "stroke");
    const firstLayer2Stroke = log.indexOf(strokes[cells]);
    expect(log.slice(firstLayer2Stroke).some((o) => o.op === "fill")).toBe(false);
  });

  it("keeps every hexagon smaller than its cell so the background shows through", () => {
    const log = draw();
    // the fill hexagon's first vertex is at (circumradius, 0) right after beginPath in each layer-1 fill
    const radii: number[] = [];
    for (let i = 0; i < log.length; i++) {
      if (log[i].op === "fill") radii.push(log.slice(0, i).reverse().find((o) => o.op === "moveTo")!.args[0]);
    }
    expect(radii).toHaveLength(COLS * ROWS);
    for (const r of radii) {
      expect(r).toBeGreaterThan(0);
      expect(r).toBeLessThan(25); // half of a 50 px cell
    }
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(1); // size varies cell to cell
  });

  it("varies ring thickness, ring color and inner color from cell to cell", () => {
    const log = draw();
    const layer1Strokes = log.filter((o) => o.op === "stroke").slice(0, COLS * ROWS);
    const fills = log.filter((o) => o.op === "fill");
    expect(new Set(layer1Strokes.map((o) => o.lineWidth)).size).toBeGreaterThan(5);
    expect(new Set(layer1Strokes.map((o) => o.style)).size).toBeGreaterThan(5);
    expect(new Set(fills.map((o) => o.style)).size).toBeGreaterThan(5);
  });

  it("rotates the top layer by 30 degrees (pointy-top) and not the bottom one", () => {
    const rotations = draw().filter((o) => o.op === "rotate").map((o) => o.args[0]);
    expect(rotations.slice(0, COLS * ROWS).every((a) => a === 0)).toBe(true);
    expect(rotations.slice(COLS * ROWS).every((a) => Math.abs(a - Math.PI / 6) < 1e-12)).toBe(true);
  });

  it("is deterministic for the same seed and different for another", () => {
    const run = (seed: number) => {
      const ctx = new FakeCtx();
      renderScene(ctx, grid, evaluateScene(grid, HEXAGON_RING, { seed }), PX, 400);
      return JSON.stringify(ctx.log);
    };
    expect(run(7)).toBe(run(7));
    expect(run(7)).not.toBe(run(8));
  });

  it("lists the properties a chat session or UI can set", () => {
    const names = listProperties().map((p) => p.name);
    for (const used of Object.values(HEXAGON_RING.layers).flatMap((l) => Object.keys(l.formulas ?? {}))) {
      expect(names).toContain(used);
    }
  });
});
```
(If any numeric detail in the test is wrong against the real implementation, for example how the first `moveTo` is found, report it and fix the TEST helper only when the code is demonstrably right; do not loosen the properties being checked: cells are smaller than their cell, varying, layered in order.)

**Step 3: Run everything.** `pnpm test`, `pnpm typecheck`, `pnpm --filter @gcc/web build` (the web page still compiles only if it no longer imports `renderCanvas`: update `packages/web/src/App.tsx` to use `evaluateScene` + `renderScene` minimally in this task if needed to keep the build green, with a one-layer scene built from the formula box; Task 7 then replaces it with the scene editor).

**Step 4: Commit**
```bash
git add -A
git commit -m "feat(core): export scene API and add hexagon-ring acceptance test"
```
(Run `git status --short` first; only the files listed in this task and the plan sync should change.)

---

### Task 7: Web page: scene editor

**Files:**
- Modify: `packages/web/src/App.tsx`

Phase 3 builds the real UI. For now the page shows the scene as editable JSON so you can see and change the hexagon ring (and add layers) in the browser.

**Step 1: Replace `App.tsx`:**
```tsx
import { useEffect, useRef, useState } from "react";
import {
  createSquareGrid, evaluateScene, renderScene, listProperties, listShapes,
  FormulaError, PipelineError, FUNCTION_ARITY, type SceneSpec,
} from "@gcc/core";

const SIZE = 600;
const COLS = 20;
const ROWS = 20;

const DEFAULT_SCENE = JSON.stringify(
  {
    background: { hue: 220, saturation: 0.3, lightness: 0.08 },
    layers: [
      {
        shape: "polygon",
        formulas: {
          sides: "6",
          size: "0.5 + 0.4 * noise(u * 4, v * 4)",
          strokeWidth: "0.04 + 0.12 * v",
          strokeHue: "u * 300",
          strokeSat: "0.8",
          strokeLight: "0.55",
          fillHue: "u * 300 + 150",
          fillSat: "0.6",
          fillLight: "0.25 + 0.3 * noise(u * 6, v * 6)",
        },
      },
      {
        shape: "polygon",
        formulas: {
          size: "0.2 + 0.15 * sin(x * 0.7)",
          rotation: "pi / 6",
          fillAlpha: "0",
          strokeWidth: "0.03 + 0.04 * u",
          strokeHue: "(1 - u) * 300",
        },
      },
    ],
  },
  null,
  2
);

function describeError(err: unknown): string {
  if (err instanceof FormulaError) {
    const where = err.start === err.end ? `at char ${err.start}` : `chars ${err.start}-${err.end}`;
    const place = [err.layerIndex !== undefined ? `layer ${err.layerIndex + 1}` : null, err.property ?? null]
      .filter(Boolean)
      .join(", ");
    return `${place ? `${place}: ` : ""}${err.message} (${where})`;
  }
  if (err instanceof PipelineError) {
    return err.layerIndex !== undefined && !err.message.startsWith("Layer ")
      ? `layer ${err.layerIndex + 1}: ${err.message}`
      : err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

export function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [text, setText] = useState(DEFAULT_SCENE);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    let spec: SceneSpec;
    try {
      spec = JSON.parse(text) as SceneSpec;
    } catch (err) {
      setError(`Not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    try {
      const grid = createSquareGrid(COLS, ROWS);
      const warnings: string[] = [];
      const scene = evaluateScene(grid, spec, {
        seed: 1,
        onNonFinite: (layer, property, count, total) =>
          warnings.push(`layer ${layer + 1} ${property}: ${count} of ${total} cells were not finite numbers; the default is used there`),
      });
      renderScene(ctx, grid, scene, SIZE, SIZE);
      setError(null);
      setWarning(warnings.length > 0 ? warnings.join("; ") : null);
    } catch (err) {
      // Keep the last good frame on screen; show the message.
      setError(describeError(err));
    }
  }, [text]);

  return (
    <div style={{ display: "flex", gap: 16, padding: 16 }}>
      <canvas ref={canvasRef} width={SIZE} height={SIZE} />
      <div style={{ flex: 1, maxWidth: 560 }}>
        <label htmlFor="scene">scene (JSON: a background and a list of layers, drawn in order)</label>
        <textarea
          id="scene"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={30}
          spellCheck={false}
          style={{ width: "100%", fontFamily: "monospace", fontSize: 12, marginTop: 4 }}
        />
        {error && <p role="alert" style={{ color: "#f66" }}>{error}</p>}
        {warning && <p role="status" style={{ color: "#fc6" }}>{warning}</p>}
        <p style={{ opacity: 0.6, fontSize: 13 }}>
          Shapes: {listShapes().map((s) => s.name).join(", ")}. Layer properties: {listProperties().map((p) => p.name).join(" ")}.
          Variables: x y u v r theta t. Functions: {Object.keys(FUNCTION_ARITY).join(" ")}.
        </p>
      </div>
    </div>
  );
}
```

**Step 2: Typecheck and build.** `pnpm --filter @gcc/web typecheck`, `pnpm --filter @gcc/web build` (delete `packages/web/dist` afterward). If `getContext("2d")` does not satisfy `ShapeCtx2D` in the web package's type check, fix the interface in core (Task 5 Step 5) and not the web code with a cast.

**Step 3: Verify in a real browser.** Start `pnpm dev` in the background, open the printed URL with the Playwright tools and check:
- The canvas shows a grid of hexagon rings on a dark background with visible gaps between them; ring colors and thicknesses vary across the canvas; a smaller pointy-top hexagon outline sits inside each. Save a screenshot outside the repo (for example `C:\Users\mgiesman\scratch-shots`) and look at it.
- Change a layer's `"shape"` to `"circle"`: circles appear. Delete the second layer: the inner outlines disappear. Set `"strokeAlign": "0.5"` and `"1"` in layer 1: the ring moves from inward to centered to outward.
- Break the JSON (delete a brace): the message "Not valid JSON: ..." appears and the previous image stays.
- Set a formula to `nope`: an error naming the layer and property appears, image unchanged. Set `"shape": "star"`: "Layer 1: unknown shape 'star'". Set `"size": "sqrt(0 - 1)"`: the yellow warning mentions the layer and `size`.
- No console errors other than a favicon 404.
Then STOP the dev server and confirm nothing listens on its port.

**Step 4: Commit**
```bash
git add packages/web docs
git commit -m "feat(web): scene JSON editor showing the hexagon-ring preset"
```

---

### Task 8: Phase 2a wrap-up

**Step 1: Run everything.** `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `dist` afterward); `git status --short` empty.

**Step 2: Check core stays headless.** Grep `packages/core/src` for `document`, `window`, `localStorage`, `from "react`, `HTMLCanvas`, `node:`, `process.`: only prose and test strings may match.

**Step 3: Measure.** In a scratch script outside the repo (compile core with the repo's `tsc` into a temp dir), time `evaluateScene` (the two-layer hexagon-ring scene) and `renderScene` with a counting fake context on a 100x100 grid (10,000 cells) and a 250x250 grid, and record the numbers in the design doc.

**Step 4: Update the design doc.** In "Phase 2 decisions" mark what was built, and add a "Phase 2a findings (carry into 2b)" section covering at least: measured timings; anything that differed from the plan; open items for Phase 2b (hex `Grid` implementation and `expectGridContract`, `q`/`s` variables, grid-dependent built-in variables, polygon fit inside hex cells, whether `x`/`y` mean column/row on hex); the SVG writer should reuse `resolveGeometry`, `polygonVertices` and `hsla`; stroke miter joins on low-sided polygons (triangles produce long miters: `miterLimit` is 10); stroke drawn after fill so translucent strokes blend over the fill; the renderer allocates `save/restore` per shape (profile before animation); scene JSON is a preview of the Phase 4 preset format (needs a version field, zod schema, grid settings and sliders).

**Step 5: Commit**
```bash
git add docs
git commit -m "docs: record Phase 2a findings"
```
Then finish the branch (merge, PR or keep) per the project workflow.

---

## Later phases (to be detailed when reached)

**Phase 2b: Hex grid.** Hex cells (pointy and flat) behind `Grid`, passing `expectGridContract`; `q`/`s` axial variables and grid-dependent built-in variables; polygons drawn at hex-cell scale; the hex honeycomb preset.

**Phase 3: Web UI.** Tailwind, resizable split pane, CodeMirror 6 formula editors with error markers and autocomplete, layer tabs (add, remove, reorder layers; pick shape), property fields built from `listProperties()`, slider panel, viewport controls.

**Phase 4: Presets and export.** Versioned zod preset schema (replaces the scene JSON preview), localStorage manager, JSON import/export, shipped presets with cell-record snapshot tests, PNG at any pixel size, SVG writer with cell cap reusing `resolveGeometry`/`hsla`.

**Phase 5: CLI/MCP.** `cli` package with `@napi-rs/canvas`: render, validate and list commands; then an MCP server over the same functions.

**Later:** animation with `t` (struct-of-arrays output, compile once evaluate per frame), WebGL/GLSL backend, more shapes (line, star), audio and cursor variables, double-buffered state, video capture.
