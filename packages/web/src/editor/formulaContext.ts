import { StateEffect } from "@codemirror/state";

/** What a formula can use besides the fixed names: depends on the grid and the sliders. */
export interface FormulaContext {
  /** True on hex grids, where `q` and `s` exist. */
  hex: boolean;
  /** Slider names. */
  sliders: string[];
  /** Equation names (blank ones are ignored). */
  equations?: string[];
}

/** Dispatched when the context changes, so decorations are rebuilt. */
export const contextChanged = StateEffect.define<null>();
