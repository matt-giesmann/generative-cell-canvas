import type { Cell, Grid } from "./types";
import { checkDimensions, MAX_CELLS } from "./dims";

export { MAX_CELLS };

/** Unit cells, origin top-left, row-major order; throws RangeError for invalid or oversized dimensions. */
export function createSquareGrid(cols: number, rows: number): Grid {
  checkDimensions(cols, rows);
  return {
    kind: "square",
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
