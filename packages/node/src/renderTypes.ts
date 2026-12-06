import { failure, type Failure } from "./result";

/** Width used when none is given: the web's default export width, for PNG pixels and as the SVG's nominal size. */
export const DEFAULT_RENDER_WIDTH = 1080;
export const MIN_RENDER_WIDTH = 1;
export const MAX_RENDER_WIDTH = 100_000;

export interface RenderOptions {
  /** Image width in pixels (SVG: the nominal width). A whole number from 1 to 100000. Default 1080. */
  width?: number;
  /** PNG: no background fill (alpha 0 where nothing is drawn). SVG: no background rectangle. */
  transparent?: boolean;
  /** Replaces the preset's seed for this render only. */
  seed?: number;
  /** See `DEFAULT_MAX_CELL_LAYERS`. */
  maxCellLayers?: number;
}

/** A finished image. `data` is the file content; `width` and `height` are its pixel (PNG) or nominal (SVG) size. */
export interface RenderOutput {
  ok: true;
  format: "png" | "svg";
  data: Uint8Array;
  width: number;
  height: number;
  /** Things worth telling the user that are not errors: non-finite values, large-image and large-SVG warnings. */
  warnings: string[];
}

export type RenderResult = RenderOutput | Failure;

/** Null when the width is fine, otherwise the failure to return. This is the library's range; PNG sizes are judged again by `describeExportRisk`. */
export function checkRenderWidth(width: number): Failure | null {
  if (!Number.isInteger(width) || width < MIN_RENDER_WIDTH || width > MAX_RENDER_WIDTH) {
    return failure("invalid", `width must be a whole number from ${MIN_RENDER_WIDTH} to ${MAX_RENDER_WIDTH} (got ${width})`);
  }
  return null;
}
