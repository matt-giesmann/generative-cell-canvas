import { estimateSvgBytes, renderScene } from "@gcc/core";
import { computeFrame, WARN_CELL_LAYERS, type FormulaDetail, type FrameInput, type FrameResult } from "./evaluate";

/** One request to the canvas worker: plain data only (it crosses `postMessage`). */
export interface CanvasJob {
  id: number;
  input: FrameInput;
  /** The picture width to compute at. */
  targetWidth: number;
  /** The spotlight as layer indexes (undefined when none). */
  visible?: readonly number[];
}

/** The drawing surface `renderScene` needs. */
export type Ctx2D = Parameters<typeof renderScene>[0];

/** What a job draws on: an `OffscreenCanvas` in the worker, a fake in tests. */
export interface DrawingSurface {
  getContext(kind: "2d"): Ctx2D | null;
  transferToImageBitmap(): ImageBitmap;
}

export interface GridSize { cols: number; rows: number; width: number; height: number }

/** The failure fields shared by every result type (where a formula failed, when known). */
export interface CanvasFailure {
  ok: false;
  error: string;
  layerIndex?: number;
  property?: string;
  equation?: string;
  formula?: FormulaDetail;
}

/** What describes a drawn picture, apart from the pixels. */
export interface CanvasInfo {
  width: number;
  height: number;
  warnings: string[];
  grid: GridSize;
  /**
   * The SVG size estimate for the UNFILTERED scene (an export ignores the spotlight); null when that scene does
   * not evaluate (only the spotlighted layers did).
   */
  svgBytes: number | null;
  /** Set only when the picture was drawn through the spotlight: the layer indexes it shows. */
  viewLayers?: readonly number[];
  /** Milliseconds per cell-layer this picture took, set only for a scene above the warning size (below it, fixed costs dominate): the basis of the time estimate. */
  msPerCellLayer?: number;
}

/** What the main thread keeps of an evaluation: no scene, only what the UI reads, and how to paint it. */
export type CanvasResult = (CanvasInfo & { ok: true; draw(ctx: CanvasRenderingContext2D): void; /** Frees what the picture holds (the worker engine's bitmap); drawing afterwards does nothing. Idempotent. */ release?(): void }) | CanvasFailure;

/** The good case of `CanvasResult`. */
export type GoodCanvasResult = Extract<CanvasResult, { ok: true }>;

/** A worker's answer: the picture as a bitmap instead of `draw`. */
export type JobOutput = { id: number } & ((CanvasInfo & { ok: true; bitmap: ImageBitmap }) | CanvasFailure);

/** The unfiltered scene's SVG size, evaluating it again only when a spotlight made the view differ. */
function unfilteredSvgBytes(input: FrameInput, targetWidth: number, shown: Extract<FrameResult, { ok: true }>, filtered: boolean): number | null {
  const full = filtered ? computeFrame(input, targetWidth) : shown;
  return full.ok ? estimateSvgBytes(full.frame.scene) : null;
}

/** Evaluate for the canvas: the frame as drawn (through the spotlight) and the description the UI needs. */
export function evaluateForCanvas(input: FrameInput, targetWidth: number, visible?: readonly number[]):
  | { ok: true; frame: Extract<FrameResult, { ok: true }>["frame"]; info: CanvasInfo }
  | CanvasFailure {
  const started = performance.now();
  const r = computeFrame(input, targetWidth, visible);
  const elapsed = performance.now() - started;
  if (!r.ok) return r;
  const { frame } = r;
  const { grid } = frame;
  const work = grid.cols * grid.rows * input.layers.length;
  return {
    ok: true,
    frame,
    info: {
      width: frame.width,
      height: frame.height,
      warnings: frame.warnings,
      grid: { cols: grid.cols, rows: grid.rows, width: grid.width, height: grid.height },
      svgBytes: unfilteredSvgBytes(input, targetWidth, r, visible !== undefined),
      ...(frame.viewLayers !== undefined ? { viewLayers: frame.viewLayers } : {}),
      ...(work > WARN_CELL_LAYERS ? { msPerCellLayer: elapsed / work } : {}),
    },
  };
}

/**
 * Run one job: evaluate, draw into a canvas from `makeCanvas`, and return the bitmap with the description.
 * Never throws for a scene that does not evaluate (that is a `{ ok: false }` answer).
 */
export function runCanvasJob(job: CanvasJob, makeCanvas: (width: number, height: number) => DrawingSurface): JobOutput {
  const started = performance.now();
  const r = evaluateForCanvas(job.input, job.targetWidth, job.visible);
  if (!r.ok) return { id: job.id, ...r };
  const { frame, info } = r;
  const surface = makeCanvas(frame.width, frame.height);
  const ctx = surface.getContext("2d");
  if (!ctx) return { id: job.id, ok: false, error: "The browser could not create a 2d drawing context." };
  renderScene(ctx, frame.grid, frame.scene, frame.width, frame.height);
  // In the worker the picture takes evaluation plus drawing; that whole time is what the estimate is about.
  if (info.msPerCellLayer !== undefined) info.msPerCellLayer = (performance.now() - started) / (frame.grid.cols * frame.grid.rows * job.input.layers.length);
  return { id: job.id, ok: true, ...info, bitmap: surface.transferToImageBitmap() };
}

/** The synchronous engine: evaluate on this thread; `draw` paints the evaluated scene. */
export function computeCanvasResult(input: FrameInput, targetWidth: number, visible?: readonly number[]): CanvasResult {
  const r = evaluateForCanvas(input, targetWidth, visible);
  if (!r.ok) return r;
  const { frame, info } = r;
  return { ok: true, ...info, draw: (ctx) => renderScene(ctx, frame.grid, frame.scene, frame.width, frame.height) };
}
