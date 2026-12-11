import { StateEffect } from "@codemirror/state";
import { guideVariableDocs, guideVariableNames } from "@gcc/core";

/** What a formula can use besides the fixed names: depends on the grid and the sliders. */
export interface FormulaContext {
  /** True on hex grids, where `q` and `s` exist. */
  hex: boolean;
  /** Slider names. */
  sliders: string[];
  /** Equation names (blank ones are ignored). */
  equations?: string[];
  /** Guide names (blank ones are ignored): each supplies `<name>_d`, `<name>_t` and `<name>_a`. */
  guides?: string[];
}

/** Every guide variable the context offers, with its help text. */
export function guideVariables(ctx: Pick<FormulaContext, "guides">): { name: string; doc: string }[] {
  const out: { name: string; doc: string }[] = [];
  for (const g of ctx.guides ?? []) {
    if (g.trim() === "") continue;
    const names = guideVariableNames(g);
    const docs = guideVariableDocs(g);
    names.forEach((name, i) => out.push({ name, doc: docs[i] }));
  }
  return out;
}

/** The formula context for the current editor state. */
export function formulaContextOf(state: { gridKind: string; sliders: { name: string }[]; equations: { name: string }[]; guides: { name: string }[] }): FormulaContext {
  return {
    hex: state.gridKind !== "square",
    sliders: state.sliders.map((s) => s.name),
    equations: state.equations.map((e) => e.name).filter((n) => n.trim() !== ""),
    guides: state.guides.map((g) => g.name).filter((n) => n.trim() !== ""),
  };
}

/** Dispatched when the context changes, so decorations are rebuilt. */
export const contextChanged = StateEffect.define<null>();
