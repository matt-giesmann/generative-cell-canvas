import type { Cell, Grid } from "./types";

/** Upper bound on cols * rows, to prevent runaway allocation in cells(). */
export const MAX_CELLS = 2_000_000;

/** Unit cells, origin top-left, row-major order; throws RangeError for invalid or oversized dimensions. */
export function createSquareGrid(cols: number, rows: number): Grid {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols <= 0 || rows <= 0) {
    throw new RangeError(`Grid dimensions must be positive integers (got ${cols} x ${rows})`);
  }
  if (cols * rows > MAX_CELLS) {
    throw new RangeError(
      `Grid too large: ${cols} x ${rows} exceeds the ${MAX_CELLS.toLocaleString("en-US")} cell limit`,
    );
  }
  return {
    cols,
    rows,
    width: cols,
    height: rows,
    cells(): Cell[] {
      const out: Cell[] = [];
      for (let row = 0; row < rows; row++) {
        for (let col = 0; col < cols; col++) {
          out.push({ col, row, cx: col + 0.5, cy: row + 0.5, width: 1, height: 1 });
        }
      }
      return out;
    },
  };
}
