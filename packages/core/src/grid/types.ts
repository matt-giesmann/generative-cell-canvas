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
  /** Total extent in grid units. */
  readonly width: number;
  readonly height: number;
  cells(): Cell[];
}
