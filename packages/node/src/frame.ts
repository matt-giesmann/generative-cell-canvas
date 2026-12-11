import {
  createHexGrid, createSquareGrid, evaluateScene, FormulaError, PipelineError, PRESET_LIMITS,
  type EvaluatedScene, type Grid, type Preset,
} from "@gcc/core";
import { failure, type Failure } from "./result";

/**
 * Default cap on cells x layers for one evaluation: the preset format's ceiling (`PRESET_LIMITS.cellLayers`),
 * measured in docs/plans/2026-12-10-grid-limits-design.md (about 8 s and 950 MB RSS at 1.47M cell-layers in Node).
 * Callers may lower it (and cannot usefully raise it: the preset format refuses more).
 */
export const DEFAULT_MAX_CELL_LAYERS = PRESET_LIMITS.cellLayers;

export const MIN_SEED = -2_147_483_648;
export const MAX_SEED = 2_147_483_647;

/** Null when the seed is usable, otherwise the failure. Noise uses a 32-bit integer, so other values would silently alias. */
export function checkSeed(seed: number): Failure | null {
  if (!Number.isInteger(seed) || seed < MIN_SEED || seed > MAX_SEED) {
    return failure("invalid", `seed must be a whole number from ${MIN_SEED} to ${MAX_SEED}`);
  }
  return null;
}

export interface FrameOptions {
  /** Replaces `preset.seed` for this evaluation only. A whole number in the 32-bit range (the noise function truncates to 32 bits). */
  seed?: number;
  /** See `DEFAULT_MAX_CELL_LAYERS`. A whole number, at least 1. */
  maxCellLayers?: number;
  /** A view filter for `evaluateScene` (zero-based layer indexes): exactly these layers draw, even hidden ones. Absent: every layer that is not `hidden` draws. */
  visibleLayers?: ReadonlySet<number> | readonly number[];
}

/** The evaluated image: what both renderers draw. `warnings` are things that are not errors (non-finite values). */
export interface Frame {
  grid: Grid;
  scene: EvaluatedScene;
  warnings: string[];
}

export type FrameResult = { ok: true; frame: Frame } | Failure;

export function createPresetGrid(grid: Preset["grid"]): Grid {
  if (grid.kind === "square") return createSquareGrid(grid.cols, grid.rows);
  return createHexGrid(grid.cols, grid.rows, grid.kind === "hex-pointy" ? "pointy" : "flat");
}

/** One readable line for anything `evaluateScene` can throw: `layer 2, size: message (at char 5)`. */
export function describeEvalError(err: unknown): string {
  if (err instanceof FormulaError) {
    const where = err.start === err.end ? `at char ${err.start}` : `chars ${err.start}-${err.end}`;
    const place = [
      err.layerIndex !== undefined ? `layer ${err.layerIndex + 1}` : null,
      err.equation !== undefined ? `equation ${err.equation}` : null,
      err.property ?? null,
    ]
      .filter(Boolean)
      .join(", ");
    return `${place ? `${place}: ` : ""}${err.message} (${where})`;
  }
  if (err instanceof PipelineError) {
    return err.layerIndex !== undefined && !err.message.startsWith("Layer ")
      ? `layer ${err.layerIndex + 1}: ${err.message}`
      : err.message;
  }
  return err instanceof Error ? err.message : String(err);
}

/**
 * Preset to evaluated frame: grid, then `evaluateScene` with the preset's sliders, exactly the pipeline the web
 * app runs. Never throws for expected problems.
 */
export function buildFrame(preset: Preset, options: FrameOptions = {}): FrameResult {
  if (options.seed !== undefined) {
    const bad = checkSeed(options.seed);
    if (bad) return bad;
  }
  const max = options.maxCellLayers ?? DEFAULT_MAX_CELL_LAYERS;
  if (!Number.isSafeInteger(max) || max < 1) return failure("invalid", "maxCellLayers must be a whole number of at least 1");
  const cells = preset.grid.cols * preset.grid.rows;
  const work = cells * preset.layers.length;
  if (work > max) {
    return failure(
      "limit",
      `Too much work: ${cells.toLocaleString("en-US")} cells x ${preset.layers.length} layers = ${work.toLocaleString("en-US")} cell-layers; the limit is ${max.toLocaleString("en-US")}`
    );
  }
  try {
    const grid = createPresetGrid(preset.grid);
    const warnings: string[] = [];
    const sliders: Record<string, number> = Object.create(null);
    for (const s of preset.sliders) sliders[s.name] = s.value;
    const scene = evaluateScene(
      grid,
      {
        background: { ...preset.background },
        layers: preset.layers.map((l) => ({ shape: l.shape, ...(l.polygon !== undefined ? { polygon: l.polygon } : {}), ...(l.hidden === true ? { hidden: true } : {}), formulas: { ...l.formulas } })),
        equations: (preset.equations ?? []).map((e) => ({ name: e.name, formula: e.formula })),
        polygons: (preset.polygons ?? []).map((p) => ({ name: p.name, ...(p.path !== undefined ? { path: p.path } : { points: (p.points ?? []).map(([x, y]): [number, number] => [x, y]) }), ...(p.fillRule ? { fillRule: p.fillRule } : {}) })),
        ...(preset.guides && preset.guides.length > 0 ? { guides: preset.guides.map((g) => ({ name: g.name, path: g.path })) } : {}),
      },
      {
        seed: options.seed ?? preset.seed,
        sliders,
        ...(options.visibleLayers !== undefined ? { visibleLayers: options.visibleLayers } : {}),
        onEquationNonFinite: (name, count, total) =>
          warnings.push(`equation ${name}: ${count} of ${total} cells were not finite numbers`),
        onNonFinite: (layer, property, count, total) =>
          warnings.push(`layer ${layer + 1} ${property}: ${count} of ${total} cells were not finite numbers; the default is used there`),
      }
    );
    return { ok: true, frame: { grid, scene, warnings } };
  } catch (err) {
    return failure("evaluate", describeEvalError(err));
  }
}
