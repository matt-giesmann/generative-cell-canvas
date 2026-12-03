import { expect } from "vitest";
import type { Grid } from "../grid/types";

const EPS = 1e-9;

/** Test utility: asserts the invariants every Grid implementation must satisfy. */
export function expectGridContract(grid: Grid): void {
  const cells = grid.cells();
  expect(cells).toHaveLength(grid.cols * grid.rows);

  const seen = new Set<string>();
  let prevRow = -1;
  let prevCol = -1;
  for (const c of cells) {
    const key = `${c.col},${c.row}`;
    expect(seen.has(key), `duplicate cell ${key}`).toBe(false);
    seen.add(key);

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
