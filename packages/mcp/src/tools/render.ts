import { exportSize } from "@gcc/core";
import {
  checkSeed, createPresetGrid, failure, renderPresetToPng, renderPresetToSvg, type RenderOptions,
} from "@gcc/node";
import {
  MCP_DEFAULT_WIDTH, MCP_MAX_CELL_LAYERS, MCP_MAX_PIXELS, MCP_MAX_PNG_BYTES, MCP_MAX_SVG_CELL_LAYERS, MCP_MAX_SVG_CHARS, MCP_MAX_WIDTH,
} from "../limits";
import { errorResult, failureResult, type ImageBlock, type TextBlock, type ToolResult } from "../results";
import { PRESET_HINT, resolvePresetSource, type PresetSourceArgs } from "../source";

export interface RenderArgs extends PresetSourceArgs {
  width?: number;
  transparent?: boolean;
  seed?: number;
  svg?: boolean;
}

const n = (value: number) => value.toLocaleString("en-US");
const kb = (bytes: number) => `${(bytes / 1024).toFixed(bytes < 10_240 ? 1 : 0)} KB`;

/**
 * render_preset: PNG as an image block (always), the SVG as a text block (when `svg` is true). Limits are this
 * server's own (limits.ts); core's risk checks run inside the library on top of them. Every refusal is an
 * `isError` result with one sentence naming the limit.
 */
export async function handleRender(args: RenderArgs): Promise<ToolResult> {
  try {
    const source = resolvePresetSource(args);
    if (!source.ok) return failureResult(source, PRESET_HINT);
    const { preset } = source;

    const width = args.width ?? MCP_DEFAULT_WIDTH;
    if (!Number.isInteger(width) || width < 1 || width > MCP_MAX_WIDTH) {
      return failureResult(failure("invalid", `width must be a whole number from 1 to ${MCP_MAX_WIDTH} (got ${width}); this tool returns the image inside the reply, so it is kept small`));
    }
    if (args.seed !== undefined) {
      const bad = checkSeed(args.seed);
      if (bad) return failureResult(bad);
    }
    const size = exportSize(createPresetGrid(preset.grid), width);
    if (size.width * size.height > MCP_MAX_PIXELS) {
      return failureResult(
        failure("limit", `the image would be ${n(size.width)} x ${n(size.height)} pixels (${n(size.width * size.height)}); the limit here is ${n(MCP_MAX_PIXELS)} pixels. Use a smaller width`)
      );
    }

    const options: RenderOptions = { width, transparent: args.transparent === true, seed: args.seed, maxCellLayers: MCP_MAX_CELL_LAYERS };
    const png = await renderPresetToPng(preset, options);
    if (!png.ok) return failureResult(png);
    if (png.data.byteLength > MCP_MAX_PNG_BYTES) {
      return failureResult(
        failure("limit", `the PNG is ${n(png.data.byteLength)} bytes; the limit here is ${n(MCP_MAX_PNG_BYTES)}. Use a smaller width or a simpler preset`)
      );
    }
    const warnings = [...png.warnings];

    let svgText: string | undefined;
    if (args.svg === true) {
      const svg = renderPresetToSvg(preset, { ...options, maxCellLayers: MCP_MAX_SVG_CELL_LAYERS });
      if (!svg.ok) {
        warnings.push(`The SVG was not included: ${svg.errors.join("; ")}`);
      } else if (svg.data.byteLength > MCP_MAX_SVG_CHARS) {
        warnings.push(`The SVG was not included: it is ${n(svg.data.byteLength)} characters; the limit here is ${n(MCP_MAX_SVG_CHARS)}.`);
      } else {
        svgText = Buffer.from(svg.data).toString("utf8");
        warnings.push(...svg.warnings.filter((w) => !warnings.includes(w)));
      }
    }

    const seed = args.seed ?? preset.seed;
    const name = preset.name ?? null;
    const summary =
      `Rendered${name ? ` "${name}"` : ""}: ${png.width} x ${png.height} px PNG (${kb(png.data.byteLength)}), seed ${seed}, ` +
      `${options.transparent ? "transparent" : "opaque"} background.` +
      (svgText !== undefined ? " The SVG follows as text." : "") +
      warnings.map((w) => `\nWarning: ${w}`).join("");

    const content: Array<TextBlock | ImageBlock> = [
      { type: "image", data: Buffer.from(png.data).toString("base64"), mimeType: "image/png" },
      { type: "text", text: summary },
    ];
    if (svgText !== undefined) content.push({ type: "text", text: svgText });
    return {
      content,
      structuredContent: {
        name, width: png.width, height: png.height, bytes: png.data.byteLength, seed,
        transparent: options.transparent === true, svgIncluded: svgText !== undefined, warnings,
      },
    };
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
