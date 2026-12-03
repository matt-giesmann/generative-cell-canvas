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
