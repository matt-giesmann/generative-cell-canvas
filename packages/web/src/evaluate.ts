import { BRIDGE_LIMITS } from "@gcc/bridge";
import {
  createSquareGrid, createHexGrid, evaluateScene, FormulaError, MAX_SIDE, PipelineError,
  type EvaluatedScene, type Grid,
} from "@gcc/core";
import { toSceneSpec, toSliderValues, type EditorState } from "./state/editorState";

/** The part of the editor state that decides the image. `selected` and `nextId` are deliberately absent. */
export type FrameInput = Pick<EditorState, "gridKind" | "colsText" | "rowsText" | "seed" | "background" | "layers" | "sliders" | "equations" | "polygons" | "guides">;

export const SIZE = 600;
export const MIN_DIM = 1;
/** A sanity bound per side (core's `MAX_SIDE`); the real limit is the cell-layer ceiling, see `cellLayerRefusal`. */
export const MAX_DIM = MAX_SIDE;
export const MAX_CANVAS_HEIGHT = 4000;
/** Bounds for a requested picture width (sharp preview). */
export const MIN_PREVIEW_WIDTH = 200;
export const MAX_PREVIEW_WIDTH = 2000;

export interface Frame {
  grid: Grid;
  scene: EvaluatedScene;
  /** Bitmap size to draw at. */
  width: number;
  height: number;
  warnings: string[];
  /**
   * Set only on a canvas frame drawn through a view filter (the spotlight): the layer indexes it draws. Such a frame
   * is for the screen only and must never be exported or sent to the agent (see `frameForExport`).
   */
  viewLayers?: readonly number[];
}

/** Where a formula failed; `equation` is set when it is an equation's formula rather than a layer property's. */
export interface FormulaDetail { message: string; start: number; end: number; equation?: string }

export type FrameResult =
  | { ok: true; frame: Frame }
  | { ok: false; error: string; layerIndex?: number; property?: string; equation?: string; formula?: FormulaDetail };

/**
 * The refusal for a scene whose cells x layers is over the ceiling (`BRIDGE_LIMITS.maxCellLayers`, below the preset format's own), or null when it is
 * within it. One text for the editor, the agent and the exports, so they never disagree.
 */
export function cellLayerRefusal(cols: number, rows: number, layers: number): string | null {
  const work = cols * rows * layers;
  const max = BRIDGE_LIMITS.maxCellLayers;
  if (work <= max) return null;
  const n = (v: number) => v.toLocaleString("en-US");
  return `Too much work: ${n(cols)} x ${n(rows)} cells x ${n(layers)} ${layers === 1 ? "layer" : "layers"} = ${n(work)} cell-layers; the limit is ${n(max)}. Use a smaller grid or fewer layers.`;
}

/** Above this many cell-layers the editor and the agent are told the scene may be slow (from the measurements in the grid limits design doc). */
export const WARN_CELL_LAYERS = 10_000;

/**
 * The "this may be slow" warning for a scene of this size, or null at or below `WARN_CELL_LAYERS`. With
 * `msPerCellLayer` (measured on the last large picture) it gives a time estimate; without, a generic text.
 */
export function sizeWarning(cols: number, rows: number, layers: number, msPerCellLayer?: number): string | null {
  const work = cols * rows * layers;
  if (work <= WARN_CELL_LAYERS) return null;
  const head = `Large scene: ${work.toLocaleString("en-US")} cell-layers (${cols.toLocaleString("en-US")} x ${rows.toLocaleString("en-US")} cells x ${layers} ${layers === 1 ? "layer" : "layers"})`;
  if (msPerCellLayer === undefined || !(msPerCellLayer > 0)) return `${head}; drawing may take several seconds.`;
  const seconds = (work * msPerCellLayer) / 1000;
  return `${head}; drawing will probably take ${seconds < 1 ? "under a second" : `about ${seconds < 10 ? seconds.toFixed(1) : Math.round(seconds)} s`}.`;
}

/** `sizeWarning` for an editor input (null when the size text is not a number, or the scene is small). */
export function inputSizeWarning(input: Pick<FrameInput, "colsText" | "rowsText" | "layers">, msPerCellLayer?: number): string | null {
  const cols = parseDim(input.colsText);
  const rows = parseDim(input.rowsText);
  return cols && rows ? sizeWarning(cols.value, rows.value, input.layers.length, msPerCellLayer) : null;
}

/** Parses a dimension input. Returns null for empty or non-numeric text, otherwise the value clamped to 1..MAX_DIM (a sanity bound; see `cellLayerRefusal` for the real limit). */
export function parseDim(raw: string): { value: number; clamped: boolean; rounded: boolean } | null {
  if (raw.trim() === "") return null;
  const n = Math.round(Number(raw));
  if (!Number.isFinite(n)) return null;
  const value = Math.min(MAX_DIM, Math.max(MIN_DIM, n));
  return { value, clamped: value !== n, rounded: value === n && n !== Number(raw) };
}

/** Canvas bitmap size for a grid: `targetWidth` (default SIZE, clamped to 200..2000) wide with the grid's aspect, shrunk if the height would exceed the cap. */
export function canvasSize(grid: Pick<Grid, "width" | "height">, targetWidth: number = SIZE): { width: number; height: number; capped: boolean } {
  const wide = Math.min(MAX_PREVIEW_WIDTH, Math.max(MIN_PREVIEW_WIDTH, targetWidth));
  const scale = Math.min(wide / grid.width, MAX_CANVAS_HEIGHT / grid.height);
  return {
    width: Math.max(1, Math.round(grid.width * scale)),
    height: Math.max(1, Math.round(grid.height * scale)),
    capped: scale < wide / grid.width,
  };
}

/** Turn any error from core into a message and, when known, the layer and property it came from. */
export function describeError(err: unknown): { error: string; layerIndex?: number; property?: string; equation?: string; formula?: FormulaDetail } {
  if (err instanceof FormulaError) {
    const where = err.start === err.end ? `at char ${err.start}` : `chars ${err.start}-${err.end}`;
    if (err.equation !== undefined) {
      return { error: `equation ${err.equation}: ${err.message} (${where})`, equation: err.equation, formula: { message: err.message, start: err.start, end: err.end, equation: err.equation } };
    }
    const place = [err.layerIndex !== undefined ? `layer ${err.layerIndex + 1}` : null, err.property ?? null]
      .filter(Boolean)
      .join(", ");
    return { error: `${place ? `${place}: ` : ""}${err.message} (${where})`, layerIndex: err.layerIndex, property: err.property, formula: { message: err.message, start: err.start, end: err.end } };
  }
  if (err instanceof PipelineError) {
    if (err.kind === "equation") return { error: err.message, ...(err.propertyName !== undefined ? { equation: err.propertyName } : {}) };
    const property = err.kind === "property" || err.kind === "formulas" ? err.propertyName : undefined;
    return {
      error:
        err.layerIndex !== undefined && !err.message.startsWith("Layer ")
          ? `layer ${err.layerIndex + 1}: ${err.message}`
          : err.message,
      layerIndex: err.layerIndex,
      property,
    };
  }
  return { error: err instanceof Error ? err.message : String(err) };
}

/** Evaluate the whole editor state. Never throws: errors come back as `{ ok: false }`. */
export function computeFrame(state: FrameInput, targetWidth: number = SIZE, visibleLayers?: readonly number[]): FrameResult {
  const cols = parseDim(state.colsText);
  const rows = parseDim(state.rowsText);
  if (!cols || !rows) {
    return { ok: false, error: `${!cols ? "Columns" : "Rows"} must be a number from ${MIN_DIM} to ${MAX_DIM}` };
  }
  const tooMuch = cellLayerRefusal(cols.value, rows.value, state.layers.length);
  if (tooMuch) return { ok: false, error: tooMuch };
  try {
    const grid: Grid =
      state.gridKind === "square"
        ? createSquareGrid(cols.value, rows.value)
        : createHexGrid(cols.value, rows.value, state.gridKind === "hex-pointy" ? "pointy" : "flat");
    const warnings: string[] = [];
    if (cols.clamped) warnings.push(`columns limited to ${cols.value}`);
    if (rows.clamped) warnings.push(`rows limited to ${rows.value}`);
    if (cols.rounded) warnings.push(`columns rounded to ${cols.value}`);
    if (rows.rounded) warnings.push(`rows rounded to ${rows.value}`);
    const scene = evaluateScene(grid, toSceneSpec(state), {
      seed: state.seed,
      sliders: toSliderValues(state.sliders),
      ...(visibleLayers !== undefined ? { visibleLayers } : {}),
      onEquationNonFinite: (name, count, total) => warnings.push(`equation ${name}: ${count} of ${total} cells were not finite numbers`),
      onNonFinite: (layer, property, count, total) =>
        warnings.push(`layer ${layer + 1} ${property}: ${count} of ${total} cells were not finite numbers; the default is used there`),
    });
    const size = canvasSize(grid, targetWidth);
    if (size.capped) warnings.push(`canvas height limited to ${MAX_CANVAS_HEIGHT} px; width reduced to ${size.width} px`);
    return { ok: true, frame: { grid, scene, width: size.width, height: size.height, warnings, ...(visibleLayers !== undefined ? { viewLayers: visibleLayers } : {}) } };
  } catch (err) {
    return { ok: false, ...describeError(err) };
  }
}
