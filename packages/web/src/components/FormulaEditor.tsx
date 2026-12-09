import { useEffect, useLayoutEffect, useRef } from "react";
import { PRESET_LIMITS } from "@gcc/core";
import { autocompletion } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { setDiagnostics } from "@codemirror/lint";
import { Annotation, Compartment, EditorState, Prec, Transaction, type Extension } from "@codemirror/state";
import { EditorView, keymap, placeholder as cmPlaceholder } from "@codemirror/view";
import { formulaCompletionSource } from "../editor/completions";
import { contextChanged, type FormulaContext } from "../editor/formulaContext";
import { formulaHighlight } from "../editor/highlight";
import { formulaHover } from "../editor/hover";
import { formulaTheme } from "../editor/theme";

export interface FormulaDiagnostic { message: string; start: number; end: number }

interface Props {
  /** DOM id of the editable element. */
  id: string;
  /** Accessible name. */
  label: string;
  describedBy?: string;
  value: string;
  placeholder: string;
  disabled?: boolean;
  invalid?: boolean;
  /** Where the current formula error is, shown as an underline with a message. */
  diagnostic?: FormulaDiagnostic | null;
  context: FormulaContext;
  onChange: (text: string) => void;
}

/** Marks changes that came from the `value` prop, so they are not reported back through `onChange`. */
const External = Annotation.define<boolean>();

/** A pasted newline becomes a space: a formula is one line. */
const singleLine = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.newDoc.lines <= 1) return tr;
  const text = tr.newDoc.toString().replace(/\r?\n/g, " ");
  return [
    {
      changes: { from: 0, to: tr.startState.doc.length, insert: text },
      selection: { anchor: Math.min(tr.newSelection.main.head, text.length) },
      userEvent: "input.paste",
      // Keep the marker so a value from outside that contains a newline is not echoed back either.
      annotations: tr.annotation(External) ? [External.of(true), Transaction.addToHistory.of(false)] : [],
    },
  ];
});

/**
 * A formula may not grow past the preset limit (a longer one could not be saved or exported). A paste that does not
 * fit is cut to fit; once full, more input is refused. Text from outside (the value prop) is never altered.
 */
const lengthLimit = EditorState.transactionFilter.of((tr) => {
  const max = PRESET_LIMITS.formulaLength;
  if (!tr.docChanged || tr.annotation(External) || tr.newDoc.length <= max || tr.newDoc.length <= tr.startState.doc.length) return tr;
  if (tr.startState.doc.length >= max) return [];
  const text = tr.newDoc.sliceString(0, max);
  return [
    {
      changes: { from: 0, to: tr.startState.doc.length, insert: text },
      selection: { anchor: Math.min(tr.newSelection.main.head, max) },
      userEvent: "input.paste",
    },
  ];
});

function attributes(p: Pick<Props, "id" | "label" | "describedBy" | "invalid" | "disabled">): Extension {
  const attrs: Record<string, string> = {
    id: p.id,
    "aria-label": p.label,
    "aria-multiline": "false",
    spellcheck: "false",
    autocorrect: "off",
    autocapitalize: "off",
  };
  if (p.describedBy) attrs["aria-describedby"] = p.describedBy;
  if (p.invalid) attrs["aria-invalid"] = "true";
  if (p.disabled) attrs["aria-disabled"] = "true";
  return EditorView.contentAttributes.of(attrs);
}

const editable = (disabled?: boolean): Extension => [EditorView.editable.of(!disabled), EditorState.readOnly.of(!!disabled)];

export function FormulaEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latest = useRef(props);
  // Declared before the other effects so they (and the lazily read extensions) see the current props.
  useLayoutEffect(() => {
    latest.current = props;
  });
  const hasDiagnostics = useRef(false);
  const compartments = useRef({ attrs: new Compartment(), editable: new Compartment() });

  // Create the view once. Everything that changes later is pushed in by the effects below.
  // Safe under StrictMode: the cleanup destroys the view and the re-run builds a fresh one from the latest props.
  useEffect(() => {
    const p = latest.current;
    const view = new EditorView({
      parent: host.current as HTMLElement,
      state: EditorState.create({
        doc: p.value.replace(/\r?\n/g, " "),
        extensions: [
          singleLine,
          lengthLimit,
          history(),
          Prec.high(keymap.of([{ key: "Enter", run: () => true, shift: () => true }, { key: "Mod-Enter", run: () => true }])),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          autocompletion({ override: [formulaCompletionSource(() => latest.current.context)], icons: false }),
          formulaHighlight(() => latest.current.context),
          formulaHover(() => latest.current.context),
          cmPlaceholder(p.placeholder),
          formulaTheme,
          compartments.current.attrs.of(attributes(p)),
          compartments.current.editable.of(editable(p.disabled)),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((tr) => tr.annotation(External))) {
              latest.current.onChange(u.state.doc.toString());
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // The text from outside (a preset, Apply JSON, another layer). Only dispatches when it differs from the
  // document, so the user's own typing (already in the document) never resets the caret.
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== props.value) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: props.value }, annotations: [External.of(true), Transaction.addToHistory.of(false)] });
    }
  }, [props.value]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.current.attrs.reconfigure(attributes(props)),
    });
  }, [props.id, props.label, props.describedBy, props.invalid, props.disabled]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: compartments.current.editable.reconfigure(editable(props.disabled)) });
  }, [props.disabled]);

  // Tell the highlighter when the sliders or the grid kind changed.
  const contextKey = `${props.context.hex}|${props.context.sliders.join("\u0000")}|${(props.context.equations ?? []).join("\u0000")}`;
  useEffect(() => {
    viewRef.current?.dispatch({ effects: contextChanged.of(null) });
  }, [contextKey]);

  // The formula error as a diagnostic. A zero-width error is widened to one character inside the text.
  const d = props.diagnostic;
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const length = view.state.doc.length;
    const diagnostics = [];
    if (d && length > 0) {
      let from = Math.min(Math.max(d.start, 0), length);
      let to = Math.min(Math.max(d.end, from), length);
      if (to === from) {
        if (to < length) to += 1;
        else from -= 1;
      }
      diagnostics.push({ from, to, severity: "error" as const, message: d.message });
    }
    if (diagnostics.length === 0 && !hasDiagnostics.current) return;
    hasDiagnostics.current = diagnostics.length > 0;
    view.dispatch(setDiagnostics(view.state, diagnostics));
  }, [d?.message, d?.start, d?.end, props.value]);

  return (
    <div
      ref={host}
      className={`min-w-0 rounded border bg-neutral-900 focus-within:ring-2 focus-within:ring-sky-500 ${
        props.invalid ? "border-red-500" : "border-neutral-700"
      } ${props.disabled ? "opacity-40" : ""}`}
    />
  );
}
