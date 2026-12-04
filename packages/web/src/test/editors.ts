import { act } from "@testing-library/react";
import { EditorView } from "@codemirror/view";

/** The CodeMirror view behind an editor element (the textbox or any element inside it). */
export function viewOf(el: Element): EditorView {
  const view = EditorView.findFromDOM(el.closest(".cm-editor") as HTMLElement);
  if (!view) throw new Error("Not a CodeMirror editor");
  return view;
}

/** Replace the whole text, as typing would. */
export function setFormulaText(el: Element, text: string): void {
  const view = viewOf(el);
  act(() => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, userEvent: "input.type" });
  });
}

export function formulaText(el: Element): string {
  return viewOf(el).state.doc.toString();
}

/** The grey default shown while a formula is empty. */
export function placeholderOf(el: Element): string {
  return el.closest(".cm-editor")?.querySelector(".cm-placeholder")?.textContent ?? "";
}
