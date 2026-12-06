import {
  createHexGrid, createSquareGrid, evaluateScene, FormulaError, PipelineError,
  type EvaluatedScene, type Grid, type Preset,
} from "@gcc/core";
import { failure, type Failure } from "./result";

/**
 * Default cap on cells x layers for one evaluation. The preset format allows 4,000,000, but every cell becomes
 * an object, and running out of heap is a crash that cannot be caught. Measured on the dev machine (Task 12):
 * 2,500,000 cell-layers take about 21 s and 1.3 GB RSS; 3,000,000 pass 1.5 GB. Callers may raise or lower it.
 */
export const DEFAULT_MAX_CELL_LAYERS = 2_500_000;

export interface FrameOptions {
  /** Replaces `preset.seed` for this evaluation only. Must be finite. */
  seed?: number;
  /** See `DEFAULT_MAX_CELL_LAYERS`. */
  maxCellLayers?: number;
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
    const place = [err.layerIndex !== undefined ? `layer ${err.layerIndex + 1}` : null, err.property ?? null]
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
  if (options.seed !== undefined && !Number.isFinite(options.seed)) return failure("invalid", "seed must be a finite number");
  const max = options.maxCellLayers ?? DEFAULT_MAX_CELL_LAYERS;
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
        layers: preset.layers.map((l) => ({ shape: l.shape, formulas: { ...l.formulas } })),
      },
      {
        seed: options.seed ?? preset.seed,
        sliders,
        onNonFinite: (layer, property, count, total) =>
          warnings.push(`layer ${layer + 1} ${property}: ${count} of ${total} cells were not finite numbers; the default is used there`),
      }
    );
    return { ok: true, frame: { grid, scene, warnings } };
  } catch (err) {
    return failure("evaluate", describeEvalError(err));
  }
}
