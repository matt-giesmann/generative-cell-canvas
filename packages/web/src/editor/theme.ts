import { EditorView } from "@codemirror/view";

/** Dark look that matches the Tailwind inputs, plus the token colours used by `highlight.ts`. */
export const formulaTheme = EditorView.theme(
  {
    "&": { backgroundColor: "transparent", color: "inherit", fontSize: "inherit" },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": { overflowX: "auto", fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", lineHeight: "1.4" },
    ".cm-content": { padding: "4px 8px", caretColor: "#e5e5e5" },
    ".cm-line": { padding: "0" },
    ".cm-placeholder": { color: "#737373" },
    ".cm-fx-number": { color: "#fbbf24" },
    ".cm-fx-function": { color: "#7dd3fc" },
    ".cm-fx-constant": { color: "#c4b5fd" },
    ".cm-fx-variable": { color: "#86efac" },
    ".cm-fx-slider": { color: "#f9a8d4" },
    ".cm-fx-equation": { color: "#fdba74" },
    ".cm-fx-guide": { color: "#5eead4" },
    ".cm-tooltip": { backgroundColor: "#171717", color: "#e5e5e5", border: "1px solid #404040", borderRadius: "4px" },
    ".cm-fx-hover": { padding: "2px 6px", maxWidth: "28rem", fontSize: "12px" },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "#0369a1", color: "#fff" },
    ".cm-completionDetail": { color: "#a3a3a3", marginLeft: "0.75em", fontStyle: "normal" },
    ".cm-completionInfo": { padding: "2px 6px", maxWidth: "24rem", fontSize: "12px" },
    ".cm-diagnostic": { padding: "2px 6px", fontSize: "12px", borderLeft: "3px solid #ef4444" },
  },
  { dark: true },
);
