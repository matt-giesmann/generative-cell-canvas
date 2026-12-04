import { RangeSetBuilder, type Extension } from "@codemirror/state";
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from "@codemirror/view";
import { contextChanged, type FormulaContext } from "./formulaContext";
import { scanFormula } from "./scan";

function build(view: EditorView, ctx: FormulaContext): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const s of scanFormula(view.state.doc.toString(), ctx)) {
    builder.add(s.from, s.to, Decoration.mark({ class: `cm-fx-${s.kind}` }));
  }
  return builder.finish();
}

/** Colours numbers, functions, constants, variables and slider names. `getContext` is read on every rebuild. */
export function formulaHighlight(getContext: () => FormulaContext): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view, getContext());
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.transactions.some((tr) => tr.effects.some((e) => e.is(contextChanged)))) {
          this.decorations = build(u.view, getContext());
        }
      }
    },
    { decorations: (v) => v.decorations },
  );
}
