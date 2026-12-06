import { validatePreset, validatePresetText } from "@gcc/node";
import type { Preset } from "@gcc/core";
import { PRESET_HINT, pickSource, type PresetSourceArgs } from "../source";
import { MCP_MAX_CELL_LAYERS } from "../limits";
import { errorResult, failureResult, textResult, type ToolResult } from "../results";

function summary(preset: Preset): string {
  const g = preset.grid;
  const sliders = preset.sliders.length;
  return `${g.kind} grid ${g.cols} x ${g.rows}, ${preset.layers.length} layer${preset.layers.length === 1 ? "" : "s"}, ${sliders} slider${sliders === 1 ? "" : "s"}`;
}

/** Cheap checks of this server's own limits, so validate does not say OK for a preset render_preset will refuse. */
function limitWarnings(preset: Preset): string[] {
  const work = preset.grid.cols * preset.grid.rows * preset.layers.length;
  if (work > MCP_MAX_CELL_LAYERS) {
    return [
      `render_preset will refuse this preset: ${work.toLocaleString("en-US")} cell-layers (cells x layers); the limit here is ${MCP_MAX_CELL_LAYERS.toLocaleString("en-US")}. Use a smaller grid or fewer layers.`,
    ];
  }
  return [];
}

/** validate_preset: the schema check and a formula dry run. An invalid preset is a normal result (valid: false); only an unusable request is an error. */
export function handleValidate(args: PresetSourceArgs): ToolResult {
  try {
    const picked = pickSource(args);
    if (!picked.ok) return failureResult(picked);
    const checked = picked.via === "shipped" ? ((): ReturnType<typeof validatePresetText> => {
      const r = validatePreset(picked.preset);
      return r.ok ? { ok: true, preset: picked.preset } : r;
    })() : validatePresetText(picked.text);

    if (!checked.ok) {
      const lines = checked.errors.map((e) => `- ${e}`).join("\n");
      const hint = checked.kind === "evaluate" ? "Fix the formula and try again. get_formula_reference lists every function, variable and property." : PRESET_HINT;
      return textResult(
        `Invalid preset (${checked.errors.length} problem${checked.errors.length === 1 ? "" : "s"}):\n${lines}\n${hint}`,
        { valid: false, errors: checked.errors, warnings: [] }
      );
    }
    const { preset } = checked;
    const warnings = limitWarnings(preset);
    const name = preset.name ?? null;
    const head = `Valid preset${name ? ` "${name}"` : ""}: ${summary(preset)}.`;
    return textResult(warnings.length ? `${head}\nWarning: ${warnings.join("\nWarning: ")}` : head, {
      valid: true,
      name,
      grid: { kind: preset.grid.kind, cols: preset.grid.cols, rows: preset.grid.rows },
      layers: preset.layers.length,
      sliders: preset.sliders.length,
      errors: [],
      warnings,
    });
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
