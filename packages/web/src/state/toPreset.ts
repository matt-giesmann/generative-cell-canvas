import { parsePreset, PRESET_VERSION, type ParsePresetResult } from "@gcc/core";
import { MAX_DIM, MIN_DIM, parseDim, type FrameInput } from "../evaluate";
import type { SliderState } from "./editorState";

/**
 * The working scene as a validated preset. The grid size is the clamped value that is on screen; blank formulas
 * blank slider names and equations with a blank name or formula and polygons and guides with a blank name are dropped, and a later duplicate slider wins, exactly as evaluation treats them, so
 * the saved image equals the shown image. Ends with `parsePreset`, so anything returned as ok is storable and
 * exportable; a state that cannot be a valid preset comes back as readable errors.
 */
export function toPreset(state: FrameInput, name?: string): ParsePresetResult {
  const cols = parseDim(state.colsText);
  const rows = parseDim(state.rowsText);
  if (!cols || !rows) {
    return { ok: false, errors: [`${!cols ? "Columns" : "Rows"} must be a number from ${MIN_DIM} to ${MAX_DIM}`] };
  }
  const byName = new Map<string, SliderState>();
  for (const s of state.sliders) if (s.name.trim() !== "") byName.set(s.name, s);
  const equations = state.equations.filter((e) => e.name.trim() !== "" && e.formula.trim() !== "").map((e) => ({ name: e.name, formula: e.formula }));
  const polygons = state.polygons.filter((p) => p.name.trim() !== "").map((p) => ({ name: p.name, ...(p.path !== undefined ? { path: p.path } : { points: p.points.map(([x, y]) => [x, y]) }), fillRule: p.fillRule }));
  const guides = state.guides.filter((g) => g.name.trim() !== "").map((g) => ({ name: g.name, path: g.path }));
  return parsePreset({
    version: PRESET_VERSION,
    ...(name !== undefined ? { name } : {}),
    grid: { kind: state.gridKind, cols: cols.value, rows: rows.value },
    seed: state.seed,
    background: { ...state.background },
    layers: state.layers.map((l) => ({
      shape: l.shape,
      ...(l.shape === "custom" && l.polygon !== undefined ? { polygon: l.polygon } : {}),
      ...(l.name !== undefined && l.name.trim() !== "" ? { name: l.name.trim() } : {}),
      ...(l.hidden === true ? { hidden: true } : {}),
      formulas: Object.fromEntries(Object.entries(l.formulas).filter(([, text]) => text.trim() !== "")),
    })),
    sliders: [...byName.values()].map(({ name: n, value, min, max, step }) => ({ name: n, value, min, max, step })),
    ...(equations.length > 0 ? { equations } : {}),
    ...(polygons.length > 0 ? { polygons } : {}),
    ...(guides.length > 0 ? { guides } : {}),
  });
}
