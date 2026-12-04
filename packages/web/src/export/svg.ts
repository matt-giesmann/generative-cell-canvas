import { describeSvgRisk, estimateSvgBytes, renderSceneToSvg, type EvaluatedScene, type Grid } from "@gcc/core";
import { ExportError } from "./errors";

export interface SvgExport {
  text: string;
  blob: Blob;
  bytes: number;
}

/**
 * Write the scene as an SVG blob. Refuses (ExportError) above the hard size ceiling before writing anything;
 * larger-than-comfortable SVGs are allowed (the panel warns about them). `widthPx` is the nominal size.
 */
export function buildSvg(
  frame: { grid: Grid; scene: EvaluatedScene },
  opts: { widthPx: number; transparent: boolean; title?: string }
): SvgExport {
  const risk = describeSvgRisk(frame.grid, estimateSvgBytes(frame.scene));
  if (risk.level === "blocked") throw new ExportError(risk.message ?? "This SVG is too large to create.");
  let text: string;
  try {
    text = renderSceneToSvg(frame.grid, frame.scene, { width: opts.widthPx, transparent: opts.transparent, title: opts.title });
  } catch (err) {
    throw new ExportError(`Could not create the SVG: ${err instanceof Error ? err.message : String(err)}`);
  }
  const blob = new Blob([text], { type: "image/svg+xml" });
  return { text, blob, bytes: blob.size };
}
