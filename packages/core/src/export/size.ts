import type { Grid } from "../grid/types";
import { formatBytes } from "./format";

/** Smallest and largest image width the app offers for a custom PNG width (whole pixels). */
export const MIN_EXPORT_WIDTH = 64;
export const MAX_EXPORT_WIDTH = 8192;

/** The width choices the UI lists (1080 p, 2 x, and 4K). */
export const EXPORT_WIDTH_PRESETS: readonly number[] = Object.freeze([1080, 2160, 3840]);

/**
 * No image side may be longer than this. Chrome, Firefox and desktop Safari all draw at least 16384 px on one
 * side; beyond it a canvas can silently fail.
 */
export const MAX_EXPORT_SIDE = 16384;

/**
 * No image may have more pixels than this (about 134 megapixels, 512 MB of RGBA). Half of Chrome's hard cap of
 * 268,435,456 pixels, which leaves room for the encoder's copy during `toBlob`. With the width cap above this is
 * a backstop for callers that pass bigger widths (the CLI); the side limit usually trips first.
 */
export const MAX_EXPORT_AREA = 134_217_728;

/** Up to this many pixels (4096 x 4096) every mainstream browser, including iOS Safari, can draw; above it we warn. */
export const SAFE_EXPORT_AREA = 16_777_216;

export interface ExportSize {
  width: number;
  height: number;
}

/**
 * Pixel size of an export: `widthPx` (rounded to a whole pixel) wide, with the height that keeps the grid's
 * aspect ratio (hex grids are not square), at least 1. Throws RangeError for a width below 1 or not finite.
 * It does not apply the browser limits: callers must run `describeExportRisk` on the result before creating a canvas.
 */
export function exportSize(grid: Pick<Grid, "width" | "height">, widthPx: number): ExportSize {
  if (!Number.isFinite(widthPx) || widthPx < 1) {
    throw new RangeError(`Export width must be a finite number of at least 1 px, got ${widthPx}`);
  }
  const width = Math.round(widthPx);
  return { width, height: Math.max(1, Math.round((width * grid.height) / grid.width)) };
}

export type ParsedExportWidth = { ok: true; width: number } | { ok: false; error: string };

/** Validate a typed custom width: digits only, from MIN_EXPORT_WIDTH to MAX_EXPORT_WIDTH. */
export function parseExportWidth(text: string): ParsedExportWidth {
  const trimmed = text.trim();
  if (!/^\d+$/.test(trimmed)) return { ok: false, error: "Enter the width as a whole number of pixels" };
  const width = Number(trimmed);
  if (width < MIN_EXPORT_WIDTH) return { ok: false, error: `Width must be at least ${MIN_EXPORT_WIDTH} px` };
  if (width > MAX_EXPORT_WIDTH) return { ok: false, error: `Width can be at most ${MAX_EXPORT_WIDTH} px` };
  return { ok: true, width };
}

export type RiskLevel = "ok" | "warn" | "blocked";

/** How risky an export is: a one-line summary, and a message for anything but "ok". "blocked" must not be attempted. */
export interface ExportRisk {
  level: RiskLevel;
  summary: string;
  message: string | null;
}

/** Judge a PNG size against the browser canvas limits. */
export function describeExportRisk(size: ExportSize): ExportRisk {
  const area = size.width * size.height;
  const megapixels = (area / 1e6).toFixed(1);
  const summary = `${size.width} x ${size.height} px (${megapixels} megapixels, about ${formatBytes(area * 4)} of memory)`;
  if (size.width > MAX_EXPORT_SIDE || size.height > MAX_EXPORT_SIDE) {
    return {
      level: "blocked",
      summary,
      message: `The image would be ${size.width} x ${size.height} px, but no side may be longer than ${MAX_EXPORT_SIDE} px (a browser cannot draw more). Choose a smaller width.`,
    };
  }
  if (area > MAX_EXPORT_AREA) {
    return {
      level: "blocked",
      summary,
      message: `The image would have ${megapixels} megapixels; the limit is ${(MAX_EXPORT_AREA / 1e6).toFixed(1)}. Choose a smaller width.`,
    };
  }
  if (area > SAFE_EXPORT_AREA) {
    return {
      level: "warn",
      summary,
      message: `Large image (${megapixels} megapixels). It may take a few seconds and use about ${formatBytes(area * 4)} of memory, and some browsers, notably Safari on iPhone and iPad, cannot draw images this large. If the export fails, choose a smaller width.`,
    };
  }
  return { level: "ok", summary, message: null };
}
