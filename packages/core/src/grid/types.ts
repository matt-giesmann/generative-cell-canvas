/** One cell: its grid index, center point and bounding box, in grid units. */
export interface Cell {
  col: number;
  row: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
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
}

export type GridKind = "square" | "hex";

/**
 * A grid yields cells by center point. Renderers and the pipeline only use
 * this interface, so square and hex grids are interchangeable.
 */
export interface Grid {
  /** Which kind of cells this grid has. The pipeline offers the `q` and `s` variables only on hex grids. A "hex" grid must set integer `q` and `s` (and normally `fit`) on every cell, since formulas read them (cells without them read as 0). */
  readonly kind: GridKind;
  readonly cols: number;
  readonly rows: number;
  /**
   * Total extent in grid units. The extent starts at 0 and contains every
   * cell bounding box: for every cell, 0 <= cx - width/2 and
   * cx + width/2 <= grid.width (likewise for y with height). Consumers rely
   * on this: the pipeline computes u = cx / grid.width and the renderer
   * scales by pixelWidth / grid.width.
   */
  readonly width: number;
  readonly height: number;
  /**
   * Returns a fresh, mutable array on every call, in row-major order (row by
   * row, columns left to right). Call once per render and reuse the array.
   */
  cells(): Cell[];
}
