import type { Completion, CompletionContext, CompletionResult, CompletionSource } from "@codemirror/autocomplete";
import { BUILTIN_VARIABLES, CONSTANT_DOCS, FUNCTION_DOCS, HEX_VARIABLES, VARIABLE_DOCS } from "@gcc/core";
import { guideVariables, type FormulaContext } from "./formulaContext";

/** Everything a formula can name right now. */
export function formulaCompletions(ctx: FormulaContext): Completion[] {
  const options: Completion[] = [];
  for (const [name, doc] of Object.entries(FUNCTION_DOCS)) {
    options.push({ label: name, type: "function", detail: doc.signature, info: doc.description, apply: `${name}(` });
  }
  for (const [name, text] of Object.entries(CONSTANT_DOCS)) {
    options.push({ label: name, type: "constant", info: text });
  }
  const variables = [...BUILTIN_VARIABLES, ...(ctx.hex ? HEX_VARIABLES : [])];
  for (const name of variables) options.push({ label: name, type: "variable", info: VARIABLE_DOCS[name] });
  for (const name of ctx.sliders) options.push({ label: name, type: "variable", detail: "slider" });
  for (const name of ctx.equations ?? []) if (name.trim() !== "") options.push({ label: name, type: "variable", detail: "equation" });
  for (const v of guideVariables(ctx)) options.push({ label: v.name, type: "variable", detail: "guide", info: v.doc });
  return options;
}

const WORD = /[A-Za-z_][A-Za-z0-9_]*/;

/** CodeMirror completion source. `getContext` is read on every request, so it always sees the current grid and sliders. */
export function formulaCompletionSource(getContext: () => FormulaContext): CompletionSource {
  return (cc: CompletionContext): CompletionResult | null => {
    const word = cc.matchBefore(WORD);
    if (!word) return cc.explicit ? { from: cc.pos, options: formulaCompletions(getContext()) } : null;
    // The "e" in "2e3" is part of a number, not a name.
    if (word.from > 0 && /[\d.]/.test(cc.state.doc.sliceString(word.from - 1, word.from))) return null;
    return { from: word.from, options: formulaCompletions(getContext()), validFor: /^[A-Za-z_][A-Za-z0-9_]*$/ };
  };
}
