import { compileFormula, type CompiledFormula } from "./formula/compile";
import { createFunctions } from "./formula/functions";
import type { Cell, Grid } from "./grid/types";

/** Phase 1 has one property. Phase 2 replaces this with a registry. */
export const PROPERTY_DEFAULTS: Record<string, number> = { hue: 0 };

const BUILTIN_VARIABLES = ["x", "y", "u", "v", "r", "theta", "t"];

const SLIDER_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const RESERVED_NAMES = new Set([...BUILTIN_VARIABLES, "pi", "e", "__proto__", "constructor", "prototype"]);

/** Slider names are user input: they must be plain identifiers that cannot shadow built-ins. */
function checkSliderNames(names: string[]): void {
  for (const name of names) {
    if (!SLIDER_NAME.test(name)) throw new Error(`Invalid slider name '${name}'`);
    if (RESERVED_NAMES.has(name)) throw new Error(`Slider name '${name}' is reserved`);
  }
}

export interface PipelineOptions {
  /** Property name to formula text. Missing or blank means use the default. */
  formulas: Record<string, string>;
  seed: number;
  sliders?: Record<string, number>;
}

export interface CellRecord {
  cell: Cell;
  values: Record<string, number>;
}

export function evaluateGrid(grid: Grid, opts: PipelineOptions): CellRecord[] {
  const sliders = opts.sliders ?? {};
  checkSliderNames(Object.keys(sliders));
  const functions = createFunctions(opts.seed);
  const variables = [...BUILTIN_VARIABLES, ...Object.keys(sliders)];

  const compiled: Record<string, CompiledFormula> = {};
  for (const [prop, text] of Object.entries(opts.formulas)) {
    if (!Object.hasOwn(PROPERTY_DEFAULTS, prop)) throw new Error(`Unknown property '${prop}'`);
    if (text.trim() === "") continue;
    compiled[prop] = compileFormula(text, { variables, functions });
  }

  return grid.cells().map((cell) => {
    const u = cell.cx / grid.width;
    const v = cell.cy / grid.height;
    const scope = {
      ...sliders,
      x: cell.col,
      y: cell.row,
      u,
      v,
      r: Math.hypot(u - 0.5, v - 0.5),
      theta: Math.atan2(v - 0.5, u - 0.5),
      t: 0,
    };
    const values: Record<string, number> = {};
    for (const [prop, fallback] of Object.entries(PROPERTY_DEFAULTS)) {
      const fn = compiled[prop];
      const result = fn ? fn(scope) : fallback;
      values[prop] = Number.isFinite(result) ? result : fallback;
    }
    return { cell, values };
  });
}
