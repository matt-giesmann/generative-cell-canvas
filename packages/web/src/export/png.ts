import { describeExportRisk, exportSize, renderScene, type EvaluatedScene, type Grid } from "@gcc/core";
import { ExportError } from "./errors";

const TOO_BIG = "The browser could not create an image this large. Choose a smaller width.";

export interface PngResult {
  blob: Blob;
  width: number;
  height: number;
}

/**
 * Render the scene to a PNG at `widthPx` wide (the height follows the grid aspect) through an off-screen canvas.
 * The existing frame is reused: nothing is evaluated here. Throws ExportError with a readable message when the
 * size is over the browser limits or the browser fails (no context, a drawing error, a canvas that silently
 * failed, `toBlob` returning null). The canvas is shrunk to 0 x 0 afterwards, success or not, to release its memory.
 */
export async function renderPng(
  frame: { grid: Grid; scene: EvaluatedScene },
  opts: { widthPx: number; transparent: boolean },
  createCanvas: () => HTMLCanvasElement = () => document.createElement("canvas")
): Promise<PngResult> {
  const size = exportSize(frame.grid, opts.widthPx);
  const risk = describeExportRisk(size);
  if (risk.level === "blocked") throw new ExportError(risk.message ?? TOO_BIG);

  const canvas = createCanvas();
  try {
    canvas.width = size.width;
    canvas.height = size.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new ExportError(TOO_BIG);
    try {
      renderScene(ctx, frame.grid, frame.scene, size.width, size.height, { skipBackground: opts.transparent });
    } catch (err) {
      throw new ExportError(`Could not draw the image: ${err instanceof Error ? err.message : String(err)}`);
    }
    // An opaque export starts with a fully opaque background; if the corner reads back transparent, the canvas failed silently.
    if (!opts.transparent && !isOpaqueAtCorner(ctx)) throw new ExportError(TOO_BIG);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
    if (!blob) throw new ExportError(TOO_BIG);
    return { blob, width: size.width, height: size.height };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

function isOpaqueAtCorner(ctx: CanvasRenderingContext2D): boolean {
  try {
    return ctx.getImageData(0, 0, 1, 1).data[3] === 255;
  } catch {
    return false;
  }
}
