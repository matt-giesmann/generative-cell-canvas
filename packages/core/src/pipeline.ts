import { compileFormula, FormulaError, type CompiledFormula } from "./formula/compile";
import { createFunctions, FUNCTION_ARITY } from "./formula/functions";
import type { Cell, Grid } from "./grid/types";
import { LAYER_PROPERTIES } from "./registry/properties";

/**
 * Default value of every layer property, derived from the property registry.
 * Shared by every layer. Not considered a stable export until the Phase 4 preset format.
 */
export const PROPERTY_DEFAULTS: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(LAYER_PROPERTIES.map((p) => [p.name, p.default]))
);

const BUILTIN_VARIABLES = ["x", "y", "u", "v", "r", "theta", "t"];
/** Cube coordinates: offered to formulas on hex grids only, but reserved as slider names on every grid. */
const HEX_VARIABLES = ["q", "s"];

const SLIDER_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MATHJS_LITERALS = ["true", "false", "null", "undefined", "NaN", "Infinity", "not"];
const RESERVED_NAMES = new Set([
  ...BUILTIN_VARIABLES,
  ...HEX_VARIABLES,
  ...Object.keys(FUNCTION_ARITY),
  "pi",
  "e",
  "__proto__",
  "constructor",
  "prototype",
  // mathjs parses these to constants or fails on them, so a slider of this name could never be read.
  ...MATHJS_LITERALS,
]);

/**
 * A problem with the pipeline's own inputs (as opposed to a FormulaError,
 * which describes a problem inside one formula's text).
 * `propertyName` is the offending slider or property name, when there is one.
 * (It is not called `name` because that is Error.name, which is "PipelineError".)
 */
export class PipelineError extends Error {
  constructor(
    message: string,
    public kind: "slider" | "property" | "formulas" | "scene",
    public propertyName?: string,
    public layerIndex?: number,
  ) {
    super(message);
    this.name = "PipelineError";
  }
}

/** Slider names are user input: they must be plain identifiers that cannot shadow built-ins. */
export function checkSliders(sliders: Record<string, number>): void {
  for (const [name, value] of Object.entries(sliders)) {
    if (!SLIDER_NAME.test(name)) throw new PipelineError(`Invalid slider name '${name}'`, "slider", name);
    if (RESERVED_NAMES.has(name)) throw new PipelineError(`Slider name '${name}' is reserved`, "slider", name);
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new PipelineError(`Slider '${name}' must be a finite number`, "slider", name);
    }
  }
}

export interface PipelineOptions {
  /** Property name to formula text. Missing, null or blank means use the default. */
  formulas: Record<string, string>;
  /** Noise seed. Truncated to a 32-bit integer; NaN becomes 0. */
  seed: number;
  /** Slider name to value. Names must be plain identifiers; values must be finite numbers. */
  sliders?: Record<string, number>;
  /**
   * Called once per property after evaluation if any cell's result was NaN or
   * infinite and was replaced by the default. `count` is how many cells fell
   * back, `total` is the number of cells.
   */
  onNonFinite?: (property: string, count: number, total: number) => void;
}

export interface CellRecord {
  cell: Cell;
  values: Record<string, number>;
}

/**
 * Evaluate each property's formula for every cell of the grid.
 *
 * Inputs: the grid, a formula per property (blank or missing means the
 * property's default), a noise seed, and optional slider values that formulas
 * can read as variables.
 *
 * Output: one record per cell, row-major, in the same order as `grid.cells()`.
 * Each record holds the cell and a value for every known property. Results that
 * are NaN or infinite are replaced by the property's default (see `onNonFinite`).
 *
 * Errors: PipelineError for bad slider names or values, unknown properties and
 * malformed `formulas`; FormulaError (from the compiler) for a formula that
 * does not compile. All formulas are compiled before any cell is evaluated.
 *
 * Call once per render and reuse the result.
 */
export function evaluateGrid(grid: Grid, opts: PipelineOptions): CellRecord[] {
  const sliders = opts.sliders ?? {};
  checkSliders(sliders);
  const functions = createFunctions(opts.seed);
  const variables = [...BUILTIN_VARIABLES, ...(grid.kind === "hex" ? HEX_VARIABLES : []), ...Object.keys(sliders)];

  const formulas = opts.formulas ?? {};
  if (typeof formulas !== "object" || Array.isArray(formulas)) {
    throw new PipelineError("Formulas must be an object of property name to text", "formulas");
  }
  const compiled: Record<string, CompiledFormula> = {};
  for (const [prop, text] of Object.entries(formulas)) {
    if (!Object.hasOwn(PROPERTY_DEFAULTS, prop)) {
      throw new PipelineError(`Unknown property '${prop}'`, "property", prop);
    }
    if (text === undefined || text === null) continue;
    if (typeof text !== "string") throw new PipelineError(`Formula for '${prop}' must be text`, "formulas", prop);
    if (text.trim() === "") continue;
    try {
      compiled[prop] = compileFormula(text, { variables, functions });
    } catch (err) {
      if (err instanceof FormulaError) err.property = prop;
      throw err;
    }
  }

  const props = Object.entries(PROPERTY_DEFAULTS).map(
    ([prop, fallback]) => [prop, fallback, compiled[prop]] as [string, number, CompiledFormula | undefined],
  );
  const fallbackCounts = props.map(() => 0);

  // One scope object is reused for every cell: compiled formulas only read from it.
  // u, v: cell center divided by the grid extent, so 0 to 1 across the grid.
  // r: true distance from the grid center divided by half the smaller side of
  //    the extent: 0 at the center, 1 at the edge of the largest inscribed
  //    circle, about 1.41 at the corners of a square grid. The same on every grid.
  // theta: atan2(dy, dx) of the true offsets from the center. y points down, so
  //    it runs clockwise on screen; range (-PI, PI], 0 points right.
  // t: fixed at 0 until animation lands.
  // x, y: always the column and row, on every grid.
  // q, s: cube coordinates on hex grids (undefined variables, and a compile
  //    error, on square grids). Only q and s are exposed because r means radius.
  const scope: Record<string, number> = { ...sliders, t: 0, x: 0, y: 0, q: 0, s: 0, u: 0, v: 0, r: 0, theta: 0 };

  const halfW = grid.width / 2;
  const halfH = grid.height / 2;
  const rScale = Math.min(grid.width, grid.height) / 2;

  const cells = grid.cells();
  const records: CellRecord[] = new Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    const cell = cells[i];
    const u = cell.cx / grid.width;
    const v = cell.cy / grid.height;
    scope.x = cell.col;
    scope.y = cell.row;
    scope.q = cell.q ?? 0;
    scope.s = cell.s ?? 0;
    scope.u = u;
    scope.v = v;
    const dx = cell.cx - halfW;
    const dy = cell.cy - halfH;
    scope.r = Math.hypot(dx, dy) / rScale;
    scope.theta = Math.atan2(dy, dx);
    const values: Record<string, number> = {};
    for (let p = 0; p < props.length; p++) {
      const [prop, fallback, fn] = props[p];
      const result = fn ? fn(scope) : fallback;
      if (Number.isFinite(result)) {
        values[prop] = result;
      } else {
        values[prop] = fallback;
        fallbackCounts[p]++;
      }
    }
    records[i] = { cell, values };
  }

  if (opts.onNonFinite) {
    props.forEach(([prop], p) => {
      if (fallbackCounts[p] > 0) opts.onNonFinite!(prop, fallbackCounts[p], cells.length);
    });
  }
  return records;
}
