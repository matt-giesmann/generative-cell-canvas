import { FormulaError } from "./formula/compile";
import type { Grid } from "./grid/types";
import { checkEquations, checkSliders, evaluateGrid, PipelineError, type CellRecord, type EquationSpec } from "./pipeline";
import { getShape } from "./registry/shapes";

/** Scene background color. Saturation and lightness are 0-1. */
export interface Background {
  hue: number;
  saturation: number;
  lightness: number;
}

export const DEFAULT_BACKGROUND: Readonly<Background> = Object.freeze({ hue: 0, saturation: 0, lightness: 0.07 });

/** One layer: a shape and a formula per property (missing or blank means the property default). */
export interface LayerSpec {
  shape: string;
  formulas?: Record<string, string>;
}

/** A scene: a background and layers drawn in array order (later layers on top). */
export interface SceneSpec {
  background?: Background;
  layers: LayerSpec[];
  /** Named shared formulas every layer's formulas (and each other) can read by name. */
  equations?: EquationSpec[];
}

export interface SceneOptions {
  seed: number;
  sliders?: Record<string, number>;
  /** Called once per equation that produced non-finite values, from the first layer's pass only (every layer sees the same values). */
  onEquationNonFinite?: (name: string, count: number, total: number) => void;
  /** Like the pipeline's onNonFinite, plus the zero-based layer index. */
  onNonFinite?: (layerIndex: number, property: string, count: number, total: number) => void;
}

export interface EvaluatedLayer {
  shape: string;
  records: CellRecord[];
}

export interface EvaluatedScene {
  background: Background;
  layers: EvaluatedLayer[];
}

function sceneError(message: string, layerIndex?: number): PipelineError {
  return new PipelineError(message, "scene", undefined, layerIndex);
}

function resolveBackground(bg: unknown): Background {
  if (bg === undefined) return { ...DEFAULT_BACKGROUND };
  const b = bg as Partial<Background> | null;
  if (
    b === null || typeof b !== "object" ||
    ![b.hue, b.saturation, b.lightness].every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    throw sceneError("Background must be an object with finite numeric hue, saturation and lightness");
  }
  return { hue: b.hue as number, saturation: b.saturation as number, lightness: b.lightness as number };
}

/**
 * Shape-specific properties added after the first release. A layer's records only carry the ones its shape uses, so
 * the records (and the fingerprints of presets that predate them) are unchanged for polygon and circle layers.
 * `sides` is older and stays in every record.
 */
const LATER_SHAPE_PROPERTIES = ["aspect", "innerRatio", "corner"];

function unusedShapeProperties(shape: string): string[] {
  const used = getShape(shape)?.properties ?? [];
  return LATER_SHAPE_PROPERTIES.filter((p) => !used.includes(p));
}

/**
 * Evaluate a scene on a grid: validates the scene, then evaluates each layer's
 * formulas for every cell (see `evaluateGrid`). Layers are independent; sliders
 * and the noise seed are shared.
 *
 * Errors: PipelineError kind "scene" for a malformed scene, an unknown shape or
 * a bad background; kind "slider" or "equation" (bad, duplicate or clashing names); and for a layer's own problems (unknown
 * property, non-text formula) kind "property"/"formulas" with `layerIndex` set.
 * FormulaError carries `layerIndex` and `property`. Everything is validated
 * before any layer is evaluated where possible.
 */
export function evaluateScene(grid: Grid, scene: SceneSpec, opts: SceneOptions): EvaluatedScene {
  if (scene === null || typeof scene !== "object" || !Array.isArray(scene.layers)) {
    throw sceneError("Scene must be an object with a 'layers' array");
  }
  checkSliders(opts.sliders ?? {});
  checkEquations(scene.equations ?? [], opts.sliders ?? {});
  const background = resolveBackground(scene.background);
  // Indexed loops, not forEach/map: those skip the holes of a sparse array.
  for (let i = 0; i < scene.layers.length; i++) {
    const layer = scene.layers[i];
    if (layer === null || typeof layer !== "object") throw sceneError(`Layer ${i + 1} must be an object`, i);
    if (typeof layer.shape !== "string" || !getShape(layer.shape)) {
      throw sceneError(`Layer ${i + 1}: unknown shape '${String(layer.shape)}'`, i);
    }
  }

  const layers: EvaluatedLayer[] = [];
  for (let i = 0; i < scene.layers.length; i++) {
    const layer = scene.layers[i];
    try {
      const records = evaluateGrid(grid, {
        formulas: layer.formulas ?? {},
        seed: opts.seed,
        sliders: opts.sliders,
        equations: scene.equations,
        onEquationNonFinite: i === 0 ? opts.onEquationNonFinite : undefined,
        onNonFinite: opts.onNonFinite ? (p, c, t) => opts.onNonFinite!(i, p, c, t) : undefined,
        omit: unusedShapeProperties(layer.shape),
      });
      layers.push({ shape: layer.shape, records });
    } catch (err) {
      // Problems in a slider or an equation belong to no layer.
      if (err instanceof FormulaError) {
        if (err.equation === undefined) err.layerIndex = i;
      } else if (err instanceof PipelineError && err.kind !== "slider" && err.kind !== "equation") err.layerIndex = i;
      throw err;
    }
  }
  return { background, layers };
}
