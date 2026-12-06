import { listShippedPresets } from "@gcc/node";
import { serializePreset } from "@gcc/core";
import { errorResult, textResult, type ToolResult } from "../results";

export interface ListArgs { include_json?: boolean }

/** list_shipped_presets: slug, name, grid, layer and slider counts; with `include_json` also the complete preset JSON (the best format example there is). */
export function handleListShipped(args: ListArgs): ToolResult {
  try {
    const include = args.include_json === true;
    const infos = listShippedPresets();
    const presets = infos.map((p) => ({
      slug: p.slug,
      name: p.name,
      grid: { kind: p.grid.kind, cols: p.grid.cols, rows: p.grid.rows },
      layers: p.layers,
      sliders: p.sliders,
      ...(include ? { json: serializePreset(p.preset) } : {}),
    }));
    const lines = infos.map(
      (p) => `- ${p.slug}: ${p.name} (${p.grid.kind} grid ${p.grid.cols} x ${p.grid.rows}, ${p.layers} layer${p.layers === 1 ? "" : "s"}, ${p.sliders} slider${p.sliders === 1 ? "" : "s"})`
    );
    let text = `${infos.length} shipped presets. Use a slug or name as 'shipped' in render_preset or validate_preset.\n${lines.join("\n")}`;
    if (include) text += `\n\n${presets.map((p) => `--- ${p.slug} ---\n${(p as { json: string }).json}`).join("\n\n")}`;
    return textResult(text, { presets });
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
