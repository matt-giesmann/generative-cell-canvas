# Generative Cell Canvas, Phase 2b: Hex Grid Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task (or superpowers:subagent-driven-development in one session).

**Goal:** Everything that works on the square grid works on a hex grid: hex cells (flat-top default, pointy-top as a setting) behind the `Grid` interface, `q`/`s` cube-coordinate variables in formulas, shapes that fit hex cells edge to edge, and a web page that lets you pick the grid and see a honeycomb.

**Architecture:** `createHexGrid(cols, rows, orientation)` returns the same `Grid` interface as the square grid, with a `kind` tag. Hex cells carry optional extra data: cube coordinates `q`, `s` and a `fit` diameter (the size that `size = 1` refers to). The pipeline adds the `q`, `s` variables only when `grid.kind` is `"hex"`. `resolveGeometry` uses `cell.fit` when present, so a 6-sided polygon at `size 1` exactly fills a hex cell. The renderer needs no change: it already draws shapes at cell centers.

**Tech Stack:** TypeScript 7, Vitest 5, pnpm 12, Node 22.12+, React + Vite (web page only). No new dependencies.

**Design reference:** `docs/plans/2026-12-02-generative-cell-canvas-design.md`, sections "Phase 2 decisions (cell model)" and "Phase 2a findings (carry into 2b)". Decisions made with the user on 2026-12-03 for this phase:
- Hex grids support both orientations; **flat-top is the default** (it matches the default polygon, which is flat-top at rotation 0).
- On a hex grid `x` and `y` stay **column and row** (same as square). `q` and `s` are extra variables (hex grids only) for patterns that follow the hex axes.
- On hex cells **`size 1` means a 6-sided polygon fills the cell edge to edge** (neighbors touch). Square cells are unchanged.

**Before starting:** `git checkout -b phase-2b-hex-grid` (do not work on `master`). Confirm `node -v` is 22.x and `pnpm test` passes (179 tests).

**Notes that apply to every task**
- Bash cwd resets between calls in this environment: prefix commands with `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && ...`. Run pnpm with `< /dev/null`. Use node/head/cat for file work, not Python. Never write probe or scratch files inside the repo.
- Core stays DOM-free (tsconfig lib ES2022 only).
- Tests first: write the test, run it, see it fail, implement, see it pass. Do not weaken a test to make it pass; if a plan assertion is wrong, work out which side is right and report exactly what differs.
- Commit message trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Check `git status --short` before each commit so only intended files are included.
- Where a task says "sync the plan", update this file's task blocks to match what was committed (only that section, keep LF line endings).

**Hex geometry used throughout** (circumradius of a hex cell = 1 grid unit; call it `S = 1`, `R3 = sqrt(3)`):

| | flat-top (default) | pointy-top |
|---|---|---|
| cell bounding box (width x height) | `2 x R3` | `R3 x 2` |
| layout ("odd" lines shifted by half a cell) | odd-q: odd **columns** shifted down | odd-r: odd **rows** shifted right |
| center `cx` | `1 + 1.5*col` | `R3/2 + R3*col + (row odd ? R3/2 : 0)` |
| center `cy` | `R3/2 + R3*row + (col odd ? R3/2 : 0)` | `1 + 1.5*row` |
| grid `width` | `1.5*cols + 0.5` | `R3*cols + (rows > 1 ? R3/2 : 0)` |
| grid `height` | `R3*rows + (cols > 1 ? R3/2 : 0)` | `1.5*rows + 0.5` |
| `q`, `r` (cube) | `q = col`, `r = row - (col - (col&1)) / 2` | `q = col - (row - (row&1)) / 2`, `r = row` |

`s = 0 - q - r` (written this way so it is never `-0`). Only `q` and `s` are exposed to formulas, because `r` already means radius. `fit` is `2` for every hex cell (the circumscribed diameter). Neighbor centers are `R3` apart. Row-major order is kept: rows top to bottom, columns left to right within a row (centers' `cx` strictly increase along a row in both layouts).

---

### Task 1: Grid interface additions and a stronger contract helper

**Files:**
- Create: `packages/core/src/grid/dims.ts`, `packages/core/src/testing/gridContract.test.ts`
- Modify: `packages/core/src/grid/types.ts`, `packages/core/src/grid/square.ts`, `packages/core/src/testing/gridContract.ts`
- Modify tests: `packages/core/src/grid/square.test.ts` (add one test), and any test that builds a `Grid` object by hand (grep `cells()` and `cols:` in `packages/core/src` test files) to add `kind: "square"`

**Step 1: Write the failing tests.**
- Add to `grid/square.test.ts`:
```ts
  it("is tagged as a square grid and its cells carry no hex data", () => {
    const grid = createSquareGrid(2, 2);
    expect(grid.kind).toBe("square");
    for (const c of grid.cells()) {
      expect(c.q).toBeUndefined();
      expect(c.s).toBeUndefined();
      expect(c.fit).toBeUndefined();
    }
  });
```
- Create `packages/core/src/testing/gridContract.test.ts` (the Phase 1 helper had no negative tests):
```ts
import { describe, it, expect } from "vitest";
import { expectGridContract } from "./gridContract";
import { createSquareGrid } from "../grid/square";
import type { Cell, Grid } from "../grid/types";

const cell = (o: Partial<Cell> = {}): Cell => ({ col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1, ...o });
const grid = (kind: Grid["kind"], cells: Cell[], width = 4, height = 4): Grid => ({
  kind, cols: cells.length, rows: 1, width, height, cells: () => cells.map((c) => ({ ...c })),
});

describe("expectGridContract", () => {
  it("accepts a real square grid", () => {
    expectGridContract(createSquareGrid(3, 2));
  });

  it("rejects duplicate cells", () => {
    expect(() => expectGridContract(grid("square", [cell(), cell()]))).toThrow();
  });

  it("rejects a cell outside the grid extent", () => {
    expect(() => expectGridContract(grid("square", [cell({ cx: 10 })]))).toThrow();
  });

  it("rejects a non-positive fit", () => {
    expect(() => expectGridContract(grid("square", [cell({ fit: 0 })]))).toThrow();
  });

  it("requires integer q and s on hex grids and forbids them on square grids", () => {
    expect(() => expectGridContract(grid("hex", [cell()]))).toThrow();
    expect(() => expectGridContract(grid("hex", [cell({ q: 0.5, s: 0 })]))).toThrow();
    expect(() => expectGridContract(grid("square", [cell({ q: 0, s: 0 })]))).toThrow();
    expectGridContract(grid("hex", [cell({ q: 0, s: 0 })]));
  });

  it("rejects hex cells that share the same q and s", () => {
    const a = cell({ q: 0, s: 0 });
    const b = cell({ col: 1, cx: 1.5, q: 0, s: 0 });
    expect(() => expectGridContract({ ...grid("hex", [a, b]), cols: 2 })).toThrow();
  });

  it("rejects a fit that is NaN, Infinity or negative", () => {
    for (const fit of [NaN, Infinity, -2]) {
      expect(() => expectGridContract(grid("square", [cell({ fit })]))).toThrow();
    }
  });

  it("rejects hex cells with a non-integer or missing q or s", () => {
    expect(() => expectGridContract(grid("hex", [cell({ q: 0, s: 0.5 })]))).toThrow();
    expect(() => expectGridContract(grid("hex", [cell({ q: 0 })]))).toThrow();
    expect(() => expectGridContract(grid("hex", [cell({ s: 0 })]))).toThrow();
  });

  it("accepts hex cells that share q but differ in s", () => {
    const a = cell({ q: 0, s: 0 });
    const b = cell({ col: 1, cx: 1.5, q: 0, s: 1 });
    expectGridContract({ ...grid("hex", [a, b]), cols: 2 });
  });

  it("rejects an unknown grid kind", () => {
    expect(() => expectGridContract(grid("tri" as Grid["kind"], [cell()]))).toThrow();
  });
  // Added after review: also requires Number.isFinite(c.fit) in the helper.
});
```

**Step 2: Run to verify they fail** (`kind`, `q`, `s`, `fit` do not exist yet; the TypeScript error shows under typecheck, and vitest fails on the new assertions).

**Step 3: Implement.**

`grid/types.ts`: add to `Cell`
```ts
  /**
   * Hex grids only: cube coordinates (q, r, s with q + r + s = 0). Only q and s
   * are exposed because `r` already names the radius variable in formulas.
   */
  q?: number;
  s?: number;
  /**
   * Diameter, in grid units, of the circle that a `size` of 1 refers to. Hex
   * cells set it to the diameter of their circumscribed circle so a 6-sided
   * polygon at size 1 fills the cell. When absent (square cells), size 1 means
   * the cell's smaller side.
   */
  fit?: number;
```
and export `export type GridKind = "square" | "hex";`, and add `readonly kind: GridKind;` to `Grid` (with a doc comment: "Which kind of cells this grid has. The pipeline offers the `q` and `s` variables only on hex grids").

`grid/dims.ts` (move the validation out of `square.ts` so hex shares it; messages must stay exactly as they are today):
```ts
/** Upper bound on cols * rows, to prevent runaway allocation in cells(). */
export const MAX_CELLS = 2_000_000;

/** Throws RangeError unless cols and rows are positive integers and the product is within MAX_CELLS. */
export function checkDimensions(cols: number, rows: number): void {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) {
    throw new RangeError(`Grid dimensions must be positive integers (got ${cols} x ${rows})`);
  }
  if (cols * rows > MAX_CELLS) {
    throw new RangeError(
      `Grid too large: ${cols} x ${rows} exceeds the ${MAX_CELLS.toLocaleString("en-US")} cell limit`,
    );
  }
}
```
`grid/square.ts`: import `checkDimensions` and `MAX_CELLS` from `./dims`, add `export { MAX_CELLS };` (so `index.ts` and existing tests keep importing it from `./grid/square`), call `checkDimensions(cols, rows)`, and add `kind: "square"` to the returned object.

`testing/gridContract.ts`: add inside `expectGridContract`:
```ts
  expect(["square", "hex"]).toContain(grid.kind);
  const cubeKeys = new Set<string>();
```
and inside the per-cell loop (after the duplicate check):
```ts
    if (c.fit !== undefined) expect(c.fit).toBeGreaterThan(0);
    if (grid.kind === "hex") {
      expect(Number.isInteger(c.q) && Number.isInteger(c.s), `hex cell ${key} needs integer q and s`).toBe(true);
      const cubeKey = `${c.q},${c.s}`;
      expect(cubeKeys.has(cubeKey), `duplicate hex coordinates ${cubeKey}`).toBe(false);
      cubeKeys.add(cubeKey);
    } else {
      expect(c.q === undefined && c.s === undefined, `square cell ${key} must not have q or s`).toBe(true);
    }
```
Fix any hand-built `Grid` literals in other tests by adding `kind: "square"`.

**Step 4: Run** `pnpm test` and `pnpm typecheck`. All previous tests still pass.

**Step 5: Commit**
```bash
git add packages/core/src
git commit -m "feat(core): tag grids with a kind, add hex cell fields, strengthen the grid contract"
```

---

### Task 2: The hex grid

**Files:**
- Create: `packages/core/src/grid/hex.ts`
- Test: `packages/core/src/grid/hex.test.ts`

**Step 1: Write the failing test** `packages/core/src/grid/hex.test.ts`:
```ts
import { describe, it, expect } from "vitest";
import { createHexGrid, type HexOrientation } from "./hex";
import { MAX_CELLS } from "./square";
import { expectGridContract } from "../testing/gridContract";

const R3 = Math.sqrt(3);
const ORIENTATIONS: HexOrientation[] = ["flat", "pointy"];

describe("createHexGrid", () => {
  it("defaults to flat-top", () => {
    expect(createHexGrid(2, 2).cells()).toEqual(createHexGrid(2, 2, "flat").cells());
  });

  it("lays out a 2x2 flat-top grid (odd columns shifted down)", () => {
    const g = createHexGrid(2, 2, "flat");
    expect(g.kind).toBe("hex");
    expect(g.cols).toBe(2);
    expect(g.rows).toBe(2);
    expect(g.width).toBeCloseTo(3.5, 12);
    expect(g.height).toBeCloseTo(2.5 * R3, 12);
    const rows = g.cells().map((c) => [c.col, c.row, c.cx, c.cy, c.q, c.s]);
    const want = [
      [0, 0, 1, R3 / 2, 0, 0],
      [1, 0, 2.5, R3, 1, -1],
      [0, 1, 1, 1.5 * R3, 0, -1],
      [1, 1, 2.5, 2 * R3, 1, -2],
    ];
    expect(rows).toHaveLength(4);
    rows.forEach((r, i) => r.forEach((v, j) => expect(v).toBeCloseTo(want[i][j], 12)));
    for (const c of g.cells()) {
      expect(c.width).toBe(2);
      expect(c.height).toBeCloseTo(R3, 12);
      expect(c.fit).toBe(2);
    }
  });

  it("lays out a 2x2 pointy-top grid (odd rows shifted right)", () => {
    const g = createHexGrid(2, 2, "pointy");
    expect(g.width).toBeCloseTo(2.5 * R3, 12);
    expect(g.height).toBeCloseTo(3.5, 12);
    const rows = g.cells().map((c) => [c.col, c.row, c.cx, c.cy, c.q, c.s]);
    const want = [
      [0, 0, R3 / 2, 1, 0, 0],
      [1, 0, 1.5 * R3, 1, 1, -1],
      [0, 1, R3, 2.5, 0, -1],
      [1, 1, 2 * R3, 2.5, 1, -2],
    ];
    rows.forEach((r, i) => r.forEach((v, j) => expect(v).toBeCloseTo(want[i][j], 12)));
    for (const c of g.cells()) {
      expect(c.width).toBeCloseTo(R3, 12);
      expect(c.height).toBe(2);
      expect(c.fit).toBe(2);
    }
  });

  it("never produces -0 for s", () => {
    for (const o of ORIENTATIONS) {
      expect(Object.is(createHexGrid(1, 1, o).cells()[0].s, 0)).toBe(true);
    }
  });

  it.each(ORIENTATIONS)("satisfies the grid contract (%s)", (o) => {
    for (const [cols, rows] of [[1, 1], [1, 5], [5, 1], [2, 2], [7, 4], [4, 7]]) {
      expectGridContract(createHexGrid(cols, rows, o));
    }
  });

  it.each(ORIENTATIONS)("makes touching neighbors exactly sqrt(3) apart and no two cells closer (%s)", (o) => {
    const cells = createHexGrid(5, 5, o).cells();
    const deltas = new Set(["1,0", "-1,0", "0,1", "0,-1", "1,-1", "-1,1"]);
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        const a = cells[i];
        const b = cells[j];
        const d = Math.hypot(a.cx - b.cx, a.cy - b.cy);
        if (deltas.has(`${b.q! - a.q!},${b.s! - a.s!}`)) expect(d).toBeCloseTo(R3, 9);
        else expect(d).toBeGreaterThan(R3 + 1e-6);
      }
    }
  });

  it.each(ORIENTATIONS)("gives an interior cell six neighbors (%s)", (o) => {
    const cells = createHexGrid(5, 5, o).cells();
    const mid = cells.find((c) => c.col === 2 && c.row === 2)!;
    const near = cells.filter((c) => c !== mid && Math.hypot(c.cx - mid.cx, c.cy - mid.cy) < R3 + 1e-6);
    expect(near).toHaveLength(6);
  });

  it("returns a fresh array each call", () => {
    const g = createHexGrid(2, 2);
    expect(g.cells()).not.toBe(g.cells());
  });

  it("validates dimensions like the square grid", () => {
    expect(() => createHexGrid(0, 3)).toThrow(RangeError);
    expect(() => createHexGrid(2.5, 3)).toThrow(/positive integers/);
    expect(() => createHexGrid(NaN, 3)).toThrow(RangeError);
    expect(() => createHexGrid(MAX_CELLS, 2)).toThrow(/too large/);
  });

  it("rejects an unknown orientation", () => {
    expect(() => createHexGrid(2, 2, "diagonal" as HexOrientation)).toThrow(/orientation/i);
  });

  it.each(ORIENTATIONS)("has a tight extent: cells touch 0 and the grid width and height (%s)", (o) => {
    for (const [cols, rows] of [[1, 1], [1, 2], [1, 7], [2, 1], [7, 1], [3, 3], [5, 4]]) {
      const g = createHexGrid(cols, rows, o);
      const cells = g.cells();
      expect(Math.min(...cells.map((c) => c.cx - c.width / 2))).toBeCloseTo(0, 9);
      expect(Math.min(...cells.map((c) => c.cy - c.height / 2))).toBeCloseTo(0, 9);
      expect(Math.max(...cells.map((c) => c.cx + c.width / 2))).toBeCloseTo(g.width, 9);
      expect(Math.max(...cells.map((c) => c.cy + c.height / 2))).toBeCloseTo(g.height, 9);
    }
  });

  it.each(ORIENTATIONS)("never produces -0 in cx, cy, q or s (%s)", (o) => {
    for (const c of createHexGrid(7, 6, o).cells()) {
      for (const v of [c.cx, c.cy, c.q!, c.s!]) expect(Object.is(v, -0)).toBe(false);
    }
  });
});
```

**Step 2: Run to verify it fails** (cannot resolve `./hex`).

**Step 3: Implement** `packages/core/src/grid/hex.ts`:
```ts
import { checkDimensions } from "./dims";
import type { Cell, Grid } from "./types";

export type HexOrientation = "flat" | "pointy";

const R3 = Math.sqrt(3);

/**
 * A grid of regular hexagons whose circumradius is 1 grid unit.
 *
 * "flat" (default): flat-top hexagons, laid out so odd columns sit half a cell
 * lower. "pointy": pointy-top hexagons, odd rows sit half a cell to the right.
 * `col` and `row` are the layout indices (what formulas call `x` and `y`).
 * `q` and `s` are cube coordinates (q + r + s = 0, r is not exposed). Every
 * cell has `fit` 2, the diameter of its circumscribed circle, so a 6-sided
 * polygon at size 1 fills the cell edge to edge.
 *
 * Row-major order like the square grid. Throws RangeError for invalid or
 * oversized dimensions or an unknown orientation.
 */
export function createHexGrid(cols: number, rows: number, orientation: HexOrientation = "flat"): Grid {
  checkDimensions(cols, rows);
  if (orientation !== "flat" && orientation !== "pointy") {
    throw new RangeError(`Hex orientation must be "flat" or "pointy" (got ${String(orientation)})`);
  }
  const flat = orientation === "flat";
  const width = flat ? 1.5 * cols + 0.5 : R3 * cols + (rows > 1 ? R3 / 2 : 0);
  const height = flat ? R3 * rows + (cols > 1 ? R3 / 2 : 0) : 1.5 * rows + 0.5;
  return {
    kind: "hex",
    cols,
    rows,
    width,
    height,
    cells(): Cell[] {
      const out: Cell[] = [];
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          let cx: number;
          let cy: number;
          let q: number;
          let r: number;
          if (flat) {
            cx = 1 + 1.5 * col;
            cy = R3 / 2 + R3 * row + (col % 2 === 1 ? R3 / 2 : 0);
            q = col;
            r = row - (col - (col & 1)) / 2;
          } else {
            cx = R3 / 2 + R3 * col + (row % 2 === 1 ? R3 / 2 : 0);
            cy = 1 + 1.5 * row;
            q = col - (row - (row & 1)) / 2;
            r = row;
          }
          out.push({
            col, row, cx, cy,
            width: flat ? 2 : R3,
            height: flat ? R3 : 2,
            q, s: 0 - q - r,
            fit: 2,
          });
        }
      }
      return out;
    },
  };
}
```

**Step 4: Run to verify it passes**, then `pnpm test` and `pnpm typecheck`.

**Step 5: Commit**
```bash
git add packages/core/src/grid/hex.ts packages/core/src/grid/hex.test.ts
git commit -m "feat(core): add the hex grid (flat-top default, pointy-top option)"
```

---

### Task 3: `q` and `s` variables on hex grids

**Files:**
- Modify: `packages/core/src/pipeline.ts`
- Modify tests: `packages/core/src/pipeline.test.ts`, `packages/core/src/scene.test.ts` (add one test)

**Rules.** `q` and `s` are available to formulas only when `grid.kind === "hex"`. They are reserved names always (a slider may never be called `q` or `s`, so switching grid type cannot break a preset). On a square grid a formula using `q` fails to compile with the normal "Unknown variable" `FormulaError`. `x`, `y`, `u`, `v`, `r`, `theta`, `t` are unchanged on both grids.

**Step 1: Write the failing tests.** Add to `pipeline.test.ts` (import `createHexGrid` from "./grid/hex"; check the existing imports and slider tests first: if any existing test uses a slider named `q` or `s`, rename that slider in the test and report it):
```ts
  describe("hex grids", () => {
    const hex = createHexGrid(2, 2, "flat");

    it("offers q and s on hex grids", () => {
      const records = evaluateGrid(hex, { formulas: { size: "q + 1", rotation: "s" }, seed: 1 });
      expect(records.map((r) => r.values.size)).toEqual([1, 2, 1, 2]);
      expect(records.map((r) => r.values.rotation)).toEqual([0, -1, -1, -2]);
    });

    it("keeps x and y as column and row on hex grids", () => {
      const records = evaluateGrid(hex, { formulas: { size: "x", rotation: "y" }, seed: 1 });
      expect(records.map((r) => r.values.size)).toEqual([0, 1, 0, 1]);
      expect(records.map((r) => r.values.rotation)).toEqual([0, 0, 1, 1]);
    });

    it("computes u and v from the hex grid extent", () => {
      const records = evaluateGrid(hex, { formulas: { size: "u", rotation: "v" }, seed: 1 });
      const [c] = hex.cells();
      expect(records[0].values.size).toBeCloseTo(c.cx / hex.width, 12);
      expect(records[0].values.rotation).toBeCloseTo(c.cy / hex.height, 12);
    });

    it("does not offer q or s on square grids", () => {
      const square = createSquareGrid(2, 2);
      expect(() => evaluateGrid(square, { formulas: { size: "q" }, seed: 1 })).toThrow(FormulaError);
      expect(() => evaluateGrid(square, { formulas: { size: "s" }, seed: 1 })).toThrow(FormulaError);
    });

    it("reserves q and s as slider names on every grid", () => {
      for (const g of [hex, createSquareGrid(2, 2)]) {
        for (const name of ["q", "s"]) {
          expect(() => evaluateGrid(g, { formulas: {}, seed: 1, sliders: { [name]: 1 } })).toThrow(/reserved/i);
        }
      }
    });
  });
```
(Use the file's existing imports for `createSquareGrid` and `FormulaError`.) Add to `scene.test.ts`:
```ts
  it("evaluates scenes on hex grids, with q and s available in every layer", () => {
    const hex = createHexGrid(2, 2);
    const out = evaluateScene(hex, { layers: [{ shape: "polygon", formulas: { size: "q + 1" } }, { shape: "circle", formulas: { size: "s + 3" } }] }, { seed: 1 });
    expect(out.layers[0].records.map((r) => r.values.size)).toEqual([1, 2, 1, 2]);
    expect(out.layers[1].records.map((r) => r.values.size)).toEqual([3, 2, 2, 1]);
  });
```

**Step 2: Run to verify they fail.**

**Step 3: Implement in `pipeline.ts`:**
- Keep `BUILTIN_VARIABLES` as is and add `const HEX_VARIABLES = ["q", "s"];`.
- Add `...HEX_VARIABLES` to `RESERVED_NAMES`.
- Replace `const variables = [...BUILTIN_VARIABLES, ...Object.keys(sliders)];` with
```ts
  const variables = [...BUILTIN_VARIABLES, ...(grid.kind === "hex" ? HEX_VARIABLES : []), ...Object.keys(sliders)];
```
- Add `q: 0, s: 0` to the scope object's initial values and, in the cell loop, `scope.q = cell.q ?? 0; scope.s = cell.s ?? 0;`.
- Update the scope comment block: `q`, `s` are the cube coordinates on hex grids (undefined variables, and a compile error, on square grids); `x`, `y` are always column and row.
- Update the `evaluateGrid` doc comment's variable mention if it lists variables.

**Step 4: Run** `pnpm test`, `pnpm typecheck`.

**Step 5: Commit**
```bash
git add packages/core/src
git commit -m "feat(core): add q and s cube-coordinate variables on hex grids"
```

---

### Task 4: Shapes fit hex cells (the `fit` size unit)

**Files:**
- Modify: `packages/core/src/render/geometry.ts`
- Test: `packages/core/src/render/geometry.test.ts` (add a describe block; do not change existing tests)

**Rule.** `resolveGeometry` currently uses `cellPx = min(cell.width*sx, cell.height*sy)` as the unit for `size` and `strokeWidth`. When `cell.fit` is a positive finite number, use `cell.fit * min(sx, sy)` instead (shapes are never stretched, so the smaller scale is used). With a hex cell (`fit` 2) and uniform scale `k` pixels per grid unit, `size 1` gives a circumradius of `k` pixels: exactly the cell's own hexagon.

**Step 1: Write the failing tests** (append to `geometry.test.ts`):
```ts
describe("resolveGeometry: cells with a fit diameter (hex)", () => {
  // A flat-top hex cell, circumradius 1 grid unit, drawn at 50 px per grid unit.
  const hexCell: Cell = { col: 0, row: 0, cx: 1, cy: Math.sqrt(3) / 2, width: 2, height: Math.sqrt(3), q: 0, s: 0, fit: 2 };

  it("makes size 1 a polygon with the cell's own circumradius", () => {
    const g = resolveGeometry("polygon", vals({ size: 1 }), hexCell, 50, 50);
    expect(g.fillRadius).toBeCloseTo(50, 9);
    expect(g.cx).toBeCloseTo(50, 9);
    expect(g.cy).toBeCloseTo(50 * Math.sqrt(3) / 2, 9);
  });

  it("scales size linearly", () => {
    expect(resolveGeometry("polygon", vals({ size: 0.5 }), hexCell, 50, 50).fillRadius).toBeCloseTo(25, 9);
  });

  it("uses the smaller scale when sx and sy differ, so shapes are never stretched", () => {
    expect(resolveGeometry("polygon", vals({ size: 1 }), hexCell, 50, 100).fillRadius).toBeCloseTo(50, 9);
    expect(resolveGeometry("polygon", vals({ size: 1 }), hexCell, 100, 50).fillRadius).toBeCloseTo(50, 9);
  });

  it("takes strokeWidth as a fraction of the same unit (fit diameter, 100 px here)", () => {
    const g = resolveGeometry("polygon", vals({ strokeWidth: 0.1 }), hexCell, 50, 50);
    expect(g.strokeWidth).toBeCloseTo(10, 9);
  });

  it("ignores a non-positive or non-finite fit and uses the smaller cell side", () => {
    for (const fit of [0, -2, NaN, Infinity]) {
      const g = resolveGeometry("polygon", vals({ size: 1 }), { ...hexCell, fit }, 50, 50);
      expect(g.fillRadius).toBeCloseTo((Math.sqrt(3) * 50) / 2, 9);
    }
  });

  it("leaves square cells (no fit) unchanged", () => {
    expect(resolveGeometry("circle", vals(), cell, 100, 100).fillRadius).toBe(50);
  });
});
```
(`cell` and `vals` are the helpers already defined at the top of `geometry.test.ts`.)

**Step 2: Run to verify it fails.**

**Step 3: Implement.** In `resolveGeometry` replace the `cellPx` line with
```ts
  const fitPx = cell.fit !== undefined && Number.isFinite(cell.fit) && cell.fit > 0 ? cell.fit * Math.min(sx, sy) : 0;
  const cellPx = fitPx > 0 ? fitPx : Math.min(cell.width * sx, cell.height * sy);
```
and update the doc comment: sizes are fractions of the cell's unit, which is the smaller pixel side for square cells and the `fit` diameter for hex cells.

**Step 4: Run** `pnpm test`, `pnpm typecheck`.

**Step 5: Commit**
```bash
git add packages/core/src/render
git commit -m "feat(core): size shapes by the cell's fit diameter so hexagons fill hex cells"
```

---

### Task 5: Public API and the honeycomb acceptance test

**Files:**
- Create: `packages/core/src/testing/fakeCtx.ts`, `packages/core/src/honeycomb.test.ts`
- Modify: `packages/core/src/index.ts`, `packages/core/src/index.test.ts`, `packages/core/src/hexagonRing.test.ts`

**Step 1: Share the recording fake.** Move the `FakeCtx` class (the recording `ShapeCtx2D` with a `log` of `{ op, args, style?, lineWidth? }`) out of `hexagonRing.test.ts` into `packages/core/src/testing/fakeCtx.ts` (`export class FakeCtx implements ShapeCtx2D`, importing the type from `../index`), and import it back into `hexagonRing.test.ts`. Behavior and assertions of that test stay exactly the same. Leave `render/scene.test.ts` (which has its own fake) alone.

**Step 2: Public surface.** In `index.ts` add the runtime export `createHexGrid` and the types `HexOrientation`, `GridKind` (and make sure `Cell`, `Grid` are exported as types; they should be already). Update the pinned runtime export list and `typeof` checks in `index.test.ts`; add `GridKind` and `HexOrientation` to its type-usage block. Do not export `checkDimensions`.

**Step 3: Write the failing acceptance test** `packages/core/src/honeycomb.test.ts`, importing ONLY from `"./index"` and `./testing/fakeCtx`:
```ts
import { describe, it, expect } from "vitest";
import { createHexGrid, evaluateScene, renderScene, type HexOrientation, type SceneSpec } from "./index";
import { FakeCtx } from "./testing/fakeCtx";

type Pt = { x: number; y: number };

/** Absolute pixel vertices of every filled shape, in draw order (applies translate and rotate). */
function shapes(ctx: FakeCtx): Pt[][] {
  const out: Pt[][] = [];
  let cx = 0, cy = 0, rot = 0;
  for (const o of ctx.log) {
    if (o.op === "translate") { [cx, cy] = o.args; out.push([]); }
    else if (o.op === "rotate") rot = o.args[0];
    else if (o.op === "moveTo" || o.op === "lineTo") {
      const [x, y] = o.args;
      out[out.length - 1].push({ x: cx + x * Math.cos(rot) - y * Math.sin(rot), y: cy + x * Math.sin(rot) + y * Math.cos(rot) });
    }
  }
  return out;
}

const PX = 400;
function draw(orientation: HexOrientation, size: string) {
  const grid = createHexGrid(4, 4, orientation);
  const rotation = orientation === "flat" ? "0" : "pi / 6"; // a flat-top polygon tiles a pointy grid at pi/6
  const spec: SceneSpec = { layers: [{ shape: "polygon", formulas: { sides: "6", size, rotation, fillHue: "q * 40 + s * 20" } }] };
  const ctx = new FakeCtx();
  renderScene(ctx, grid, evaluateScene(grid, spec, { seed: 1 }), PX, (PX * grid.height) / grid.width);
  return { grid, cells: grid.cells(), shapes: shapes(ctx), ctx };
}

const near = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
const sharedVertices = (a: Pt[], b: Pt[]) => a.filter((p) => b.some((q) => near(p, q))).length;
const NEIGHBOR = new Set(["1,0", "-1,0", "0,1", "0,-1", "1,-1", "-1,1"]);

describe.each(["flat", "pointy"] as const)("honeycomb on a %s hex grid", (orientation) => {
  it("draws one hexagon per cell", () => {
    const { cells, shapes: s } = draw(orientation, "1");
    expect(s).toHaveLength(cells.length);
    for (const poly of s) expect(poly).toHaveLength(6);
  });

  it("at size 1, every pair of adjacent cells shares a full edge and no other pair touches", () => {
    const { cells, shapes: s } = draw(orientation, "1");
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        const adjacent = NEIGHBOR.has(`${cells[j].q! - cells[i].q!},${cells[j].s! - cells[i].s!}`);
        expect(sharedVertices(s[i], s[j]), `cells ${i} and ${j}`).toBe(adjacent ? 2 : 0);
      }
    }
  });

  it("at size 0.5 the hexagons shrink toward their centers and no longer touch", () => {
    const full = draw(orientation, "1").shapes;
    const half = draw(orientation, "0.5").shapes;
    const { cells } = draw(orientation, "0.5");
    half.forEach((poly, i) => {
      poly.forEach((p, k) => {
        const c = full[i].reduce((a, q) => ({ x: a.x + q.x / 6, y: a.y + q.y / 6 }), { x: 0, y: 0 });
        expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeCloseTo(Math.hypot(full[i][k].x - c.x, full[i][k].y - c.y) / 2, 6);
      });
    });
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) expect(sharedVertices(half[i], half[j])).toBe(0);
  });

  it("colors cells by their hex coordinates", () => {
    const { ctx, cells } = draw(orientation, "1");
    const fills = ctx.log.filter((o) => o.op === "fill").map((o) => o.style);
    expect(fills).toHaveLength(cells.length);
    expect(new Set(fills).size).toBeGreaterThan(5);
    const a = cells.findIndex((c) => c.q === 0 && c.s === 0);
    expect(fills[a]).toBe("hsl(0 70% 50% / 1)");
  });
});
```
(If `FakeCtx.log` types `args` as `number[]`, the tuple destructuring above is fine; adjust the destructuring minimally if the compiler objects.)

**Step 4: Run to verify it fails, then make it pass** (it should pass with Tasks 1 to 4 plus the index export; if an assertion fails, work out whether the geometry or the test is wrong and report). Then `pnpm test`, `pnpm typecheck`.

**Step 5: Commit**
```bash
git add packages/core/src
git commit -m "feat(core): export createHexGrid and add the honeycomb acceptance test"
```

---

### Task 6: Web page: grid picker and honeycomb example

**Files:**
- Modify: `packages/web/src/App.tsx`

**What changes.** Keep the scene JSON editor. Add:
- A grid picker: a select with "Square", "Hex, flat-top", "Hex, pointy-top"; number inputs for columns and rows (1 to 100, clamped).
- An examples select that loads both a grid setting and a scene: "Hexagon rings (square grid)" (the current default scene, 20x20 square), "Honeycomb (flat-top hex grid)" (16 x 14, flat) and "Honeycomb (pointy-top hex grid)" (16 x 14, pointy; its layers use `rotation: "pi / 6"` so hexagons tile).
- The canvas height follows the grid's aspect: width stays 600 px, height = `600 * grid.height / grid.width` (so cells are not stretched).
- Grid construction (which can throw `RangeError`) happens inside the existing try/catch; errors keep the last frame and clear the old warning, as now.

**As built (deviations from the text below).** Columns and rows are text inputs (state `colsText`, `rowsText`) parsed by `parseDim`: empty or non-numeric text shows an error and keeps the last frame; numbers are rounded and clamped to 1..100, with a warning ("columns limited to N"). The effect depends on `[text, gridKind, colsText, rowsText]`. The flex row holding the canvas needs `alignItems: "flex-start"`: with the default `stretch` the browser stretched the canvas vertically (found in review of the first screenshots, fixed in commit 7ff768d; no regression test because `packages/web` has no test setup).

**Step 1: Honeycomb example scene.** Define a function in `App.tsx`:
```ts
const honeycomb = (rotation: string) =>
  JSON.stringify(
    {
      background: { hue: 230, saturation: 0.25, lightness: 0.07 },
      layers: [
        {
          shape: "polygon",
          formulas: {
            sides: "6",
            size: "0.94",
            rotation,
            fillHue: "q * 30 + s * 12",
            fillSat: "0.6",
            fillLight: "0.3 + 0.2 * noise(u * 5, v * 5)",
            strokeWidth: "0.06",
            strokeHue: "q * 30 + s * 12 + 180",
            strokeLight: "0.65",
          },
        },
        {
          shape: "circle",
          formulas: {
            size: "0.25 + 0.2 * sin(x * 0.8 + y * 0.5)",
            fillHue: "q * 30 + s * 12 + 180",
            fillLight: "0.6",
          },
        },
      ],
    },
    null,
    2
  );
```
and an `EXAMPLES` array of `{ label, grid: { kind: "square" | "hex-flat" | "hex-pointy", cols, rows }, scene: string }` using the existing `DEFAULT_SCENE` and `honeycomb("0")` / `honeycomb("pi / 6")`.

**Step 2: Implement** in the component: state for `gridKind`, `cols`, `rows` alongside `text`; the effect depends on `[text, gridKind, cols, rows]`; build the grid with `createSquareGrid(cols, rows)` or `createHexGrid(cols, rows, gridKind === "hex-pointy" ? "pointy" : "flat")`; set `canvas.width = SIZE` and `canvas.height = Math.max(1, Math.round((SIZE * grid.height) / grid.width))` inside the effect before drawing, and render `<canvas ref={canvasRef} />` without fixed width/height attributes. The hint paragraph also lists `q s` as "hex grids only". Label every control (`<label htmlFor>`). Setting `canvas.width` clears the canvas, so do it only after evaluation succeeded (the last good frame stays on error).

**Step 3: Typecheck and build.** `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `packages/web/dist`). No type casts to satisfy `ShapeCtx2D`.

**Step 4: Verify in a real browser** with the Playwright tools. A Vite dev server may already be running on port 5173 (from earlier work: serves this repo and hot-reloads); if so, use it and leave it running; if not, start `pnpm --filter @gcc/web dev` in the background and stop it afterwards. Save screenshots OUTSIDE the repo (`C:\Users\mgiesman\scratch-shots\`; Playwright may only write under `C:\Users\mgiesman\claudedev`, so move them afterward), and LOOK at them. Check:
- Default (Hexagon rings, square grid) looks as before.
- "Honeycomb (flat-top hex grid)": a honeycomb of touching hexagon cells with visible rings and varying hues along the hex axes, circles inside; no gaps between neighbors, no overlap. Describe honestly what you see.
- "Honeycomb (pointy-top hex grid)": same, pointy orientation, tiling correctly.
- Switching the grid select to "Hex, flat-top" while the square scene is loaded shows hex-placed rings; changing columns/rows changes the grid; the canvas height changes with the grid aspect.
- Using `q` in a formula on the Square grid shows the "Unknown variable 'q'" error naming the layer, and the image stays.
- Columns set to 0 or 5000: the page clamps or shows an error without crashing.
- No console errors other than the favicon 404.

**Step 5: Commit**
```bash
git add packages/web
git commit -m "feat(web): grid picker and honeycomb examples"
```

---

### Task 7: Phase 2b wrap-up

**Step 1: Run everything.** `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `dist` afterward); `git status --short` empty.

**Step 2: Check core stays headless.** Grep `packages/core/src` for `document`, `window`, `localStorage`, `from "react`, `HTMLCanvas`, `node:`, `process.`: only prose and test strings may match.

**Step 3: Measure.** In a scratch script OUTSIDE the repo, time `evaluateScene` and `renderScene` (counting fake context) for the honeycomb example scene on a 100x100 hex grid and compare with the 2a square numbers (76 ms and 163 ms at 100x100 for the two-layer hexagon-ring scene). Record the numbers.

**Step 4: Update the design doc.**
- Phases list: mark 2b done.
- Add a section "Phase 2b decisions (hex grid)" with the three user decisions above, the layout table (orientation, odd-q / odd-r, circumradius 1, `fit` 2), the `q`/`s` rules (cube coordinates, hex only, always reserved), and the `size` unit change for hex.
- Add "Phase 2b findings (carry into Phase 3)": timings; deviations from this plan made during execution; known limits (canvas aspect must follow the grid's aspect or cells stretch while shapes do not; a flat-top polygon on a pointy grid needs `rotation = pi / 6`, nothing sets it automatically; `neighbors(cell)` was not built because nothing needs it yet; `r` and `theta` are still computed from `u`/`v` over the grid extent and are aspect-distorted, which is more visible on hex grids than square: decide before polar presets ship; `u`, `v` on hex measure from the extent, so staggered edge cells have slightly asymmetric values); Phase 3 notes (grid settings belong in the Phase 4 preset format: kind, orientation, cols, rows; the web grid controls are a stand-in; the SVG writer must reuse `resolveGeometry` and so honors `fit`).
- In "Phase 1 findings", mark the "`BUILTIN_VARIABLES` must become grid-dependent when hex arrives" bullet and the "Hex needs neighbors(cell) and Grid.kind/orientation" bullet as resolved or partly resolved (kind yes, neighbors deferred), and the "x/y need a decision for hex" bullet as decided (column and row).

**Step 5: Commit**
```bash
git add docs
git commit -m "docs: record Phase 2b decisions and findings"
```
Then run a final whole-branch review and finish the branch (merge, PR or keep) per the project workflow.

---

## Later phases (to be detailed when reached)

**Phase 3: Web UI.** Tailwind, resizable split pane, CodeMirror 6 formula editors with error markers and autocomplete, layer tabs (add, remove, reorder layers; pick shape), property fields built from `listProperties()`, slider panel, viewport and grid controls (replacing the Phase 2b stand-ins).

**Phase 4: Presets and export.** Versioned zod preset schema (scene plus grid kind, orientation, size, seed, sliders), localStorage manager, JSON import/export, shipped presets with cell-record snapshot tests, PNG at any pixel size, SVG writer with cell cap reusing `resolveGeometry` and `hsla`.

**Phase 5: CLI/MCP.** `cli` package with `@napi-rs/canvas`: render, validate and list commands; then an MCP server over the same functions.

**Later:** animation with `t` (struct-of-arrays output, compile once evaluate per frame), WebGL/GLSL backend, more shapes (line, star), audio and cursor variables, double-buffered state, neighbor lookup, video capture.
