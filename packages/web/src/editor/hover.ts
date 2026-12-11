import type { Extension } from "@codemirror/state";
import { hoverTooltip } from "@codemirror/view";
import { CONSTANT_DOCS, CONSTANT_VALUES, FUNCTION_DOCS, HEX_VARIABLES, VARIABLE_DOCS } from "@gcc/core";
import { guideVariables, type FormulaContext } from "./formulaContext";
import { classify } from "./scan";

/** One line of help for a name in a formula, or null when there is nothing to say. */
export function describeWord(name: string, calledLikeFunction: boolean, ctx: FormulaContext): string | null {
  const kind = classify(name, calledLikeFunction, ctx);
  if (kind === "function") return `${FUNCTION_DOCS[name].signature}: ${FUNCTION_DOCS[name].description}`;
  if (kind === "constant") return `${name} = ${Number(CONSTANT_VALUES[name].toPrecision(6))}: ${CONSTANT_DOCS[name]}`;
  if (kind === "variable") return `${name}: ${VARIABLE_DOCS[name]}`;
  if (kind === "guide") return `${name}: ${guideVariables(ctx).find((v) => v.name === name)!.doc}`;
  if (kind === "slider") return `${name}: slider`;
  if (kind === "equation") return `${name}: equation`;
  if (HEX_VARIABLES.includes(name)) return `${name}: only available on hex grids`;
  return null;
}

/** Hover help for the name under the pointer. */
export function formulaHover(getContext: () => FormulaContext): Extension {
  return hoverTooltip((view, pos) => {
    const range = view.state.wordAt(pos);
    if (!range) return null;
    const text = view.state.doc.toString();
    const message = describeWord(text.slice(range.from, range.to), /^\s*\(/.test(text.slice(range.to)), getContext());
    if (!message) return null;
    return {
      pos: range.from,
      end: range.to,
      above: true,
      create: () => {
        const dom = document.createElement("div");
        dom.className = "cm-fx-hover";
        dom.textContent = message;
        return { dom };
      },
    };
  });
}
