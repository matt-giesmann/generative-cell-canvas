/** One cell: its grid index, center point and bounding box, in grid units. */
export interface Cell {
  col: number;
  row: number;
  cx: number;
  cy: number;
  width: number;
  height: number;
}

/**
 * A grid yields cells by center point. Renderers and the pipeline only use
 * this interface, so square and hex grids are interchangeable.
 */
export interface Grid {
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
