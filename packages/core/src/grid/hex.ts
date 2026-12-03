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
