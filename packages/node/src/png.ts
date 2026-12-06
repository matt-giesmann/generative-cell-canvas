import { describeExportRisk, exportSize, renderScene, type Preset, type ShapeCtx2D } from "@gcc/core";
import { buildFrame, createPresetGrid } from "./frame";
import { checkRenderWidth, DEFAULT_RENDER_WIDTH, type RenderOptions, type RenderResult } from "./renderTypes";
import { failure } from "./result";

/**
 * Render a preset to PNG bytes through `@napi-rs/canvas`: the same steps as the web's PNG export (`exportSize`,
 * `describeExportRisk`, `renderScene` with `skipBackground` for a transparent image). A `blocked` size is refused
 * before any canvas is created; a `warn` size adds a warning and goes on. The native module is loaded here, on
 * first use, so importing this library never needs it.
 */
export async function renderPresetToPng(preset: Preset, options: RenderOptions = {}): Promise<RenderResult> {
  const width = options.width ?? DEFAULT_RENDER_WIDTH;
  const badWidth = checkRenderWidth(width);
  if (badWidth) return badWidth;
  // The image size depends only on the grid and the width, so refuse a blocked size before the (slow) evaluation.
  const size = exportSize(createPresetGrid(preset.grid), width);
  const risk = describeExportRisk(size);
  if (risk.level === "blocked") return failure("limit", risk.message ?? "This image is too large to create.");
  const built = buildFrame(preset, options);
  if (!built.ok) return built;
  const { grid, scene, warnings } = built.frame;
  if (risk.level === "warn" && risk.message) warnings.push(risk.message);

  let napi: typeof import("@napi-rs/canvas");
  try {
    napi = await import("@napi-rs/canvas");
  } catch (err) {
    return failure("encode", `PNG output needs the native module @napi-rs/canvas, which could not be loaded: ${err instanceof Error ? err.message : String(err)}`);
  }
  try {
    const canvas = napi.createCanvas(size.width, size.height);
    // napi's declared fillStyle type also allows gradients; core's ShapeCtx2D declares a write-only string (the same trick as for the browser context).
    renderScene(canvas.getContext("2d") as unknown as ShapeCtx2D, grid, scene, size.width, size.height, {
      skipBackground: options.transparent === true,
    });
    const data = canvas.toBuffer("image/png");
    return { ok: true, format: "png", data, width: size.width, height: size.height, warnings };
  } catch (err) {
    return failure("encode", `Could not create the PNG: ${err instanceof Error ? err.message : String(err)}`);
  }
}
