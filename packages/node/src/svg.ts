import { describeSvgRisk, estimateSvgBytes, exportSize, renderSceneToSvg, type Preset } from "@gcc/core";
import { buildFrame } from "./frame";
import { checkRenderWidth, DEFAULT_RENDER_WIDTH, type RenderOptions, type RenderResult } from "./renderTypes";
import { failure } from "./result";

/**
 * Render a preset to SVG text (UTF-8 bytes): the same steps as the web's SVG export. Refuses (kind `limit`)
 * when the estimated size is over core's ceiling; a large estimate or cell count only adds a warning. The
 * `<title>` is the preset's name.
 */
export function renderPresetToSvg(preset: Preset, options: RenderOptions = {}): RenderResult {
  const width = options.width ?? DEFAULT_RENDER_WIDTH;
  const badWidth = checkRenderWidth(width);
  if (badWidth) return badWidth;
  const built = buildFrame(preset, options);
  if (!built.ok) return built;
  const { grid, scene, warnings } = built.frame;
  const risk = describeSvgRisk(grid, estimateSvgBytes(scene));
  if (risk.level === "blocked") return failure("limit", risk.message ?? "This SVG is too large to create.");
  if (risk.level === "warn" && risk.message) warnings.push(risk.message);
  let text: string;
  try {
    text = renderSceneToSvg(grid, scene, { width, transparent: options.transparent === true, title: preset.name });
  } catch (err) {
    return failure("encode", `Could not create the SVG: ${err instanceof Error ? err.message : String(err)}`);
  }
  const size = exportSize(grid, width);
  return { ok: true, format: "svg", data: Buffer.from(text, "utf8"), width: size.width, height: size.height, warnings };
}
