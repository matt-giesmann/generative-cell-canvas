import { compileFormula, FormulaError, type CompiledFormula } from "./formula/compile";
import { createFunctions, FUNCTION_ARITY, type FormulaFunctions } from "./formula/functions";
import { findIdentifiers } from "./formula/rename";
import { BUILTIN_VARIABLES, HEX_VARIABLES } from "./formula/names";
import type { Cell, Grid } from "./grid/types";
import { LAYER_PROPERTIES } from "./registry/properties";

/**
 * Default value of every layer property, derived from the property registry.
 * Shared by every layer. Not considered a stable export until the Phase 4 preset format.
 */
export const PROPERTY_DEFAULTS: Readonly<Record<string, number>> = Object.freeze(
  Object.fromEntries(LAYER_PROPERTIES.map((p) => [p.name, p.default]))
);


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
    public kind: "slider" | "equation" | "property" | "formulas" | "scene",
    public propertyName?: string,
    public layerIndex?: number,
  ) {
    super(message);
    this.name = "PipelineError";
  }
}

/** Slider and equation names are user input: they must be plain identifiers that cannot shadow built-ins. */
function checkVariableName(what: "slider" | "equation", name: string): void {
  const label = what === "slider" ? "Slider" : "Equation";
  if (typeof name !== "string" || !SLIDER_NAME.test(name)) throw new PipelineError(`Invalid ${what} name '${String(name)}'`, what, name);
  if (RESERVED_NAMES.has(name)) throw new PipelineError(`${label} name '${name}' is reserved`, what, name);
}

export function checkSliders(sliders: Record<string, number>): void {
  for (const [name, value] of Object.entries(sliders)) {
    checkVariableName("slider", name);
    if (typeof value !== "number" || !Number.isFinite(value)) {
      throw new PipelineError(`Slider '${name}' must be a finite number`, "slider", name);
    }
  }
}

/** A named shared formula: evaluated once per cell and readable by every formula as a variable. */
export interface EquationSpec {
  name: string;
  formula: string;
}

/** Name rules shared with sliders, plus uniqueness among equations and against the sliders. Throws PipelineError kind "equation". */
export function checkEquationName(name: string): void {
  checkVariableName("equation", name);
}

export function checkEquations(equations: EquationSpec[], sliders: Record<string, number> = {}): void {
  if (!Array.isArray(equations)) throw new PipelineError("Equations must be a list of { name, formula }", "equation");
  const seen = new Set<string>();
  for (let i = 0; i < equations.length; i++) {
    const eq = equations[i];
    if (eq === null || typeof eq !== "object") throw new PipelineError(`Equation ${i + 1} must be an object with a name and a formula`, "equation");
    checkEquationName(eq.name);
    if (seen.has(eq.name)) throw new PipelineError(`Duplicate equation name '${eq.name}'`, "equation", eq.name);
    if (Object.hasOwn(sliders, eq.name)) {
      throw new PipelineError(`Equation name '${eq.name}' is already used by a slider`, "equation", eq.name);
    }
    if (typeof eq.formula !== "string") throw new PipelineError(`Formula of equation '${eq.name}' must be text`, "equation", eq.name);
    seen.add(eq.name);
  }
}

/**
 * Compile the equations and return them in dependency order (an equation comes after every equation it uses).
 * Compiled with `variables` (which must already contain every equation name). A self-reference or cycle is a
 * FormulaError at the reference that closes it, with `equation` set. Input order decides ties.
 */
function compileEquations(
  equations: EquationSpec[],
  opts: { variables: string[]; functions: FormulaFunctions },
): { name: string; fn: CompiledFormula }[] {
  const byName = new Map<string, { name: string; formula: string; fn: CompiledFormula }>();
  for (const eq of equations) {
    try {
      byName.set(eq.name, { ...eq, fn: compileFormula(eq.formula, opts) });
    } catch (err) {
      if (err instanceof FormulaError) err.equation = eq.name;
      throw err;
    }
  }
  const ordered: { name: string; fn: CompiledFormula }[] = [];
  const done = new Set<string>();
  const stack: string[] = [];
  const visit = (name: string): void => {
    const eq = byName.get(name)!;
    stack.push(name);
    for (const dep of eq.fn.variables) {
      if (!byName.has(dep) || done.has(dep)) continue;
      const at = stack.indexOf(dep);
      if (at >= 0) {
        const token = findIdentifiers(eq.formula).find((t) => t.name === dep);
        const err = new FormulaError(
          dep === name ? `Equation '${name}' uses itself` : `Circular reference: ${[...stack.slice(at), dep].join(" -> ")}`,
          token?.start ?? 0,
          token?.end ?? eq.formula.length,
        );
        err.equation = name;
        throw err;
      }
      visit(dep);
    }
    stack.pop();
    done.add(name);
    ordered.push({ name, fn: eq.fn });
  };
  for (const eq of equations) if (!done.has(eq.name)) visit(eq.name);
  return ordered;
}

/**
 * Per-cell equation values shared between evaluateGrid calls over the same grid, sliders, seed and equations
 * (evaluateScene makes one per call). Start with `{}`. Filled by the first full pass; later passes read it instead of
 * running the equation formulas. A pass whose cell count or equation names differ ignores it.
 */
export interface EquationCache {
  cells?: number;
  names?: string[];
  /** One array per equation in dependency order, indexed by cell. Present only once a full pass has filled it. */
  values?: Float64Array[];
}

export interface PipelineOptions {
  /** Property name to formula text. Missing, null or blank means use the default. */
  formulas: Record<string, string>;
  /** Noise seed. Truncated to a 32-bit integer; NaN becomes 0. */
  seed: number;
  /** Slider name to value. Names must be plain identifiers; values must be finite numbers. */
  sliders?: Record<string, number>;
  /**
   * Named shared formulas. Each is evaluated once per cell, in dependency order, into the scope that every formula
   * reads. Names follow the slider rules and must differ from every slider name and each other.
   */
  equations?: EquationSpec[];
  /** Share equation values across calls: see EquationCache. Never touched when `validateOnly` is set. */
  equationCache?: EquationCache;
  /** Like `onNonFinite` for an equation (it stays non-finite in scope, so each property that reads it falls back). */
  onEquationNonFinite?: (name: string, count: number, total: number) => void;
  /**
   * Called once per property after evaluation if any cell's result was NaN or
   * infinite and was replaced by the default. `count` is how many cells fell
   * back, `total` is the number of cells.
   */
  onNonFinite?: (property: string, count: number, total: number) => void;
  /**
   * Properties left out of every record's `values` (not evaluated). Their formulas are still compiled, so a bad
   * one is still an error. Used for the shape-specific properties a layer's shape does not use.
   */
  omit?: readonly string[];
  /** Compile and validate everything but evaluate no cells: returns no records and reports nothing non-finite. */
  validateOnly?: boolean;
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
  const equations = opts.equations ?? [];
  checkEquations(equations, sliders);
  const functions = createFunctions(opts.seed);
  const variables = [
    ...BUILTIN_VARIABLES,
    ...(grid.kind === "hex" ? HEX_VARIABLES : []),
    ...Object.keys(sliders),
    ...equations.map((eq) => eq.name),
  ];

  const formulas = opts.formulas ?? {};
  if (typeof formulas !== "object" || Array.isArray(formulas)) {
    throw new PipelineError("Formulas must be an object of property name to text", "formulas");
  }
  const orderedEquations = compileEquations(equations, { variables, functions });
  const equationFallbacks = orderedEquations.map(() => 0);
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

  if (opts.validateOnly) return [];

  const omit = new Set(opts.omit ?? []);
  const props = Object.entries(PROPERTY_DEFAULTS)
    .filter(([prop]) => !omit.has(prop))
    .map(([prop, fallback]) => [prop, fallback, compiled[prop]] as [string, number, CompiledFormula | undefined]);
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
  const scope: Record<string, number> = { ...sliders, ...Object.fromEntries(orderedEquations.map((eq) => [eq.name, 0])), t: 0, x: 0, y: 0, q: 0, s: 0, u: 0, v: 0, r: 0, theta: 0 };

  const halfW = grid.width / 2;
  const halfH = grid.height / 2;
  const rScale = Math.min(grid.width, grid.height) / 2;

  const cells = grid.cells();
  const records: CellRecord[] = new Array(cells.length);

  const cache = opts.equationCache;
  const names = orderedEquations.map((eq) => eq.name);
  const reuse =
    cache !== undefined &&
    cache.values !== undefined &&
    cache.cells === cells.length &&
    cache.names !== undefined &&
    cache.names.length === names.length &&
    names.every((n, e) => n === cache.names![e]);
  const cached = reuse ? cache!.values! : undefined;
  // Fill only from an empty cache: a mismatched one is left as it is.
  const fresh = cache !== undefined && cache.values === undefined ? names.map(() => new Float64Array(cells.length)) : undefined;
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
    if (cached) {
      for (let e = 0; e < orderedEquations.length; e++) scope[orderedEquations[e].name] = cached[e][i];
    } else {
      for (let e = 0; e < orderedEquations.length; e++) {
        const result = orderedEquations[e].fn(scope);
        scope[orderedEquations[e].name] = result;
        if (!Number.isFinite(result)) equationFallbacks[e]++;
        if (fresh) fresh[e][i] = result;
      }
    }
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

  if (fresh) {
    cache!.cells = cells.length;
    cache!.names = names;
    cache!.values = fresh;
  }
  if (opts.onEquationNonFinite && !cached) {
    orderedEquations.forEach((eq, e) => {
      if (equationFallbacks[e] > 0) opts.onEquationNonFinite!(eq.name, equationFallbacks[e], cells.length);
    });
  }
  if (opts.onNonFinite) {
    props.forEach(([prop], p) => {
      if (fallbackCounts[p] > 0) opts.onNonFinite!(prop, fallbackCounts[p], cells.length);
    });
  }
  return records;
}
