import { FormulaError } from "./formula/compile";
import type { Grid } from "./grid/types";
import { checkEquations, checkGuides, checkSliders, evaluateGrid, PipelineError, type CellRecord, type EquationCache, type EquationSpec, type GuideSpec } from "./pipeline";
import { pathToPoints } from "./path";
import { getShape } from "./registry/shapes";

/** Scene background color. Saturation and lightness are 0-1. */
export interface Background {
  hue: number;
  saturation: number;
  lightness: number;
}

export const DEFAULT_BACKGROUND: Readonly<Background> = Object.freeze({ hue: 0, saturation: 0, lightness: 0.07 });

/** How overlapping areas of a custom polygon are filled. */
export type FillRule = "nonzero" | "evenodd";

/** A user-drawn polygon: points in about -1..1 around the cell centre (y down); `fillRule` defaults to "nonzero". */
export interface PolygonSpec {
  name: string;
  points: [number, number][];
  fillRule?: FillRule;
}

/** A polygon as a scene is given it: `points`, or `path` (SVG path data, one outline), not both. A path is flattened into a `PolygonSpec` when the scene is evaluated. */
export interface PolygonInput {
  name: string;
  points?: [number, number][];
  path?: string;
  fillRule?: FillRule;
}

/** One layer: a shape and a formula per property (missing or blank means the property default). */
export interface LayerSpec {
  shape: string;
  /** Name of one of the scene's `polygons`; required when `shape` is "custom", ignored otherwise. */
  polygon?: string;
  /** Hidden layers are still validated but evaluate no cells and draw nothing (unless `SceneOptions.visibleLayers` lists them). */
  hidden?: boolean;
  formulas?: Record<string, string>;
}

/** A scene: a background and layers drawn in array order (later layers on top). */
export interface SceneSpec {
  background?: Background;
  layers: LayerSpec[];
  /** Named shared formulas every layer's formulas (and each other) can read by name. */
  equations?: EquationSpec[];
  /** Polygons a layer with shape "custom" can name. */
  polygons?: PolygonInput[];
  /** Named guide paths: every formula reads `<name>_d`, `<name>_t` and `<name>_a` (distance, position along, direction). */
  guides?: GuideSpec[];
}

export interface SceneOptions {
  seed: number;
  /**
   * A view filter: the zero-based layer indexes to draw. When given, exactly those layers draw, even hidden ones;
   * every other layer is undrawn. When absent, every layer that is not `hidden` draws. Undrawn layers are still
   * compiled and validated (errors keep their layerIndex), evaluate no cells and draw nothing.
   */
  visibleLayers?: ReadonlySet<number> | readonly number[];
  sliders?: Record<string, number>;
  /** Called once per equation that produced non-finite values, from the first drawn layer's pass only (every layer sees the same values). */
  onEquationNonFinite?: (name: string, count: number, total: number) => void;
  /** Like the pipeline's onNonFinite, plus the zero-based layer index. */
  onNonFinite?: (layerIndex: number, property: string, count: number, total: number) => void;
}

export interface EvaluatedLayer {
  shape: string;
  /** The polygon a "custom" layer draws (resolved from the scene's polygons); absent for other shapes. */
  polygon?: PolygonSpec;
  /** False for a hidden or filtered-out layer: `records` is then empty and renderers draw nothing. The layer keeps its index. */
  drawn: boolean;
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

/** Check the scene's polygons list and return it by name. Throws a "scene" PipelineError. */
function checkPolygons(polygons: unknown): Map<string, PolygonSpec> {
  const byName = new Map<string, PolygonSpec>();
  if (polygons === undefined) return byName;
  if (!Array.isArray(polygons)) throw sceneError("Scene polygons must be a list");
  for (let i = 0; i < polygons.length; i++) {
    let p = polygons[i] as PolygonSpec | null;
    if (p === null || typeof p !== "object" || typeof p.name !== "string") {
      throw sceneError(`Polygon ${i + 1} must be an object with a name and points`);
    }
    const path = (p as PolygonInput).path;
    if (path !== undefined) {
      if ((p as PolygonInput).points !== undefined) throw sceneError(`Polygon '${p.name}' has both points and a path`);
      if (typeof path !== "string") throw sceneError(`Polygon '${p.name}' path must be text`);
      const flat = pathToPoints(path);
      if (!flat.ok) throw sceneError(`Polygon '${p.name}' path: ${flat.message}`);
      p = { name: p.name, points: flat.points, ...(p.fillRule !== undefined ? { fillRule: p.fillRule } : {}) };
    }
    if (!Array.isArray(p.points) || p.points.length < 3) throw sceneError(`Polygon '${p.name}' needs at least 3 points`);
    for (const pt of p.points) {
      if (!Array.isArray(pt) || pt.length !== 2 || !Number.isFinite(pt[0]) || !Number.isFinite(pt[1])) {
        throw sceneError(`Polygon '${p.name}' points must be [x, y] pairs of finite numbers`);
      }
    }
    if (p.fillRule !== undefined && p.fillRule !== "nonzero" && p.fillRule !== "evenodd") {
      throw sceneError(`Polygon '${p.name}' has an unknown fill rule '${String(p.fillRule)}' (use "nonzero" or "evenodd")`);
    }
    if (byName.has(p.name)) throw sceneError(`Duplicate polygon name '${p.name}'`);
    byName.set(p.name, p);
  }
  return byName;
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
 * a bad background, a bad polygons list or a "custom" layer whose polygon is missing or unknown (with `layerIndex`); kind "slider" or "equation" (bad, duplicate or clashing names); and for a layer's own problems (unknown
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
  checkGuides(scene.guides ?? [], opts.sliders ?? {}, scene.equations ?? []);
  const background = resolveBackground(scene.background);
  const polygons = checkPolygons(scene.polygons);
  // Indexed loops, not forEach/map: those skip the holes of a sparse array.
  for (let i = 0; i < scene.layers.length; i++) {
    const layer = scene.layers[i];
    if (layer === null || typeof layer !== "object") throw sceneError(`Layer ${i + 1} must be an object`, i);
    if (typeof layer.shape !== "string" || !getShape(layer.shape)) {
      throw sceneError(`Layer ${i + 1}: unknown shape '${String(layer.shape)}'`, i);
    }
    if (layer.shape === "custom") {
      if (typeof layer.polygon !== "string") throw sceneError(`Layer ${i + 1}: shape 'custom' needs a polygon`, i);
      if (!polygons.has(layer.polygon)) throw sceneError(`Layer ${i + 1}: unknown polygon '${layer.polygon}'`, i);
    }
  }

  const filter = opts.visibleLayers === undefined ? undefined : new Set(opts.visibleLayers);
  const isDrawn = (i: number): boolean => (filter ? filter.has(i) : scene.layers[i].hidden !== true);
  // Equations are the same in every layer: report their non-finite values once, from the first layer that evaluates cells.
  let firstDrawn = -1;
  for (let i = 0; i < scene.layers.length && firstDrawn < 0; i++) if (isDrawn(i)) firstDrawn = i;

  const equationCache: EquationCache = {};
  const layers: EvaluatedLayer[] = [];
  for (let i = 0; i < scene.layers.length; i++) {
    const layer = scene.layers[i];
    const drawn = isDrawn(i);
    try {
      const records = evaluateGrid(grid, {
        formulas: layer.formulas ?? {},
        seed: opts.seed,
        sliders: opts.sliders,
        equations: scene.equations,
        guides: scene.guides,
        equationCache,
        onEquationNonFinite: i === firstDrawn ? opts.onEquationNonFinite : undefined,
        onNonFinite: opts.onNonFinite ? (p, c, t) => opts.onNonFinite!(i, p, c, t) : undefined,
        omit: unusedShapeProperties(layer.shape),
        validateOnly: !drawn,
      });
      layers.push({ shape: layer.shape, drawn, ...(layer.shape === "custom" ? { polygon: polygons.get(layer.polygon as string) } : {}), records });
    } catch (err) {
      // Problems in a slider, an equation or a guide belong to no layer.
      if (err instanceof FormulaError) {
        if (err.equation === undefined) err.layerIndex = i;
      } else if (err instanceof PipelineError && err.kind !== "slider" && err.kind !== "equation" && err.kind !== "guide") err.layerIndex = i;
      throw err;
    }
  }
  return { background, layers };
}
