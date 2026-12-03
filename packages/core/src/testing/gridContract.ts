import { expect } from "vitest";
import type { Grid } from "../grid/types";

const EPS = 1e-9;

/** Test utility: asserts the invariants every Grid implementation must satisfy. */
export function expectGridContract(grid: Grid): void {
  const cells = grid.cells();
  expect(cells).toHaveLength(grid.cols * grid.rows);

  expect(["square", "hex"]).toContain(grid.kind);
  const seen = new Set<string>();
  const cubeKeys = new Set<string>();
  let prevRow = -1;
  let prevCol = -1;
  for (const c of cells) {
    const key = `${c.col},${c.row}`;
    expect(seen.has(key), `duplicate cell ${key}`).toBe(false);
    seen.add(key);

    if (c.fit !== undefined) {
      expect(Number.isFinite(c.fit), `cell ${key} fit must be finite`).toBe(true);
      expect(c.fit).toBeGreaterThan(0);
    }
    if (grid.kind === "hex") {
      expect(Number.isInteger(c.q) && Number.isInteger(c.s), `hex cell ${key} needs integer q and s`).toBe(true);
      const cubeKey = `${c.q},${c.s}`;
      expect(cubeKeys.has(cubeKey), `duplicate hex coordinates ${cubeKey}`).toBe(false);
      cubeKeys.add(cubeKey);
    } else {
      expect(c.q === undefined && c.s === undefined, `square cell ${key} must not have q or s`).toBe(true);
    }

    expect(c.width).toBeGreaterThan(0);
    expect(c.height).toBeGreaterThan(0);
    expect(c.cx - c.width / 2).toBeGreaterThanOrEqual(-EPS);
    expect(c.cy - c.height / 2).toBeGreaterThanOrEqual(-EPS);
    expect(c.cx + c.width / 2).toBeLessThanOrEqual(grid.width + EPS);
    expect(c.cy + c.height / 2).toBeLessThanOrEqual(grid.height + EPS);

    // Row-major: row never decreases; within a row, col strictly increases.
    expect(c.row).toBeGreaterThanOrEqual(prevRow);
    if (c.row === prevRow) expect(c.col).toBeGreaterThan(prevCol);
    prevRow = c.row;
    prevCol = c.col;
  }
}
