import { BUILTIN_VARIABLES, CONSTANT_VALUES, FUNCTION_ARITY, HEX_VARIABLES } from "@gcc/core";
import { guideVariables, type FormulaContext } from "./formulaContext";

export type TokenKind = "number" | "function" | "constant" | "variable" | "slider" | "equation" | "guide";
export interface Span { from: number; to: number; kind: TokenKind }

// Group 1: a number. Group 2: a name.
const TOKEN = /(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)/g;

/** What a name means in a formula, or null if it is not known here. `calledLikeFunction`: the next non-space character is `(`. */
export function classify(name: string, calledLikeFunction: boolean, ctx: FormulaContext): TokenKind | null {
  if (calledLikeFunction && Object.hasOwn(FUNCTION_ARITY, name)) return "function";
  if (Object.hasOwn(CONSTANT_VALUES, name)) return "constant";
  if (BUILTIN_VARIABLES.includes(name) || (ctx.hex && HEX_VARIABLES.includes(name))) return "variable";
  if (ctx.sliders.includes(name)) return "slider";
  if (ctx.equations?.includes(name)) return "equation";
  if (guideVariables(ctx).some((v) => v.name === name)) return "guide";
  return null;
}

/** Styled ranges of a formula, in order. Unknown names get no span. */
export function scanFormula(text: string, ctx: FormulaContext): Span[] {
  const spans: Span[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const from = m.index as number;
    const to = from + m[0].length;
    if (m[1] !== undefined) {
      spans.push({ from, to, kind: "number" });
      continue;
    }
    const kind = classify(m[0], /^\s*\(/.test(text.slice(to)), ctx);
    if (kind) spans.push({ from, to, kind });
  }
  return spans;
}
