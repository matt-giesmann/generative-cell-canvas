import { useState, type Dispatch } from "react";
import { findIdentifiers, listProperties, PRESET_LIMITS } from "@gcc/core";
import { validateEquationName, type Action, type EditorState, type EquationState } from "../state/editorState";
import type { FormulaDetail } from "../evaluate";
import { FormulaEditor } from "./FormulaEditor";

const box = "rounded border border-neutral-700 bg-neutral-900 px-2 py-1";

interface Props {
  state: EditorState;
  dispatch: Dispatch<Action>;
  error: { equation?: string; formula?: FormulaDetail } | null;
}

/** Where `name` is read: layer properties first (in layer and property order), then the other equations. */
export function usesOf(state: Pick<EditorState, "layers" | "equations">, eq: EquationState): string[] {
  if (eq.name.trim() === "") return [];
  const reads = (text: string) => findIdentifiers(text).some((t) => t.name === eq.name);
  const out: string[] = [];
  const order = listProperties().map((p) => p.name);
  state.layers.forEach((layer, i) => {
    const label = (layer.name ?? "").trim() !== "" ? `layer "${layer.name!.trim()}"` : `layer ${i + 1}`;
    const names = [...order.filter((n) => n in layer.formulas), ...Object.keys(layer.formulas).filter((n) => !order.includes(n))];
    for (const property of names) if (reads(layer.formulas[property] ?? "")) out.push(`${label} ${property}`);
  });
  for (const other of state.equations) if (other.id !== eq.id && reads(other.formula)) out.push(`equation ${other.name}`);
  return out;
}

function EquationRow({ state, eq, dispatch, error, context }: {
  state: EditorState;
  eq: EquationState;
  dispatch: Dispatch<Action>;
  error: Props["error"];
  context: { hex: boolean; sliders: string[]; equations: string[] };
}) {
  // null: not editing, show the stored name.
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? eq.name;
  const nameError = draft === null ? null : validateEquationName(state, eq.id, draft.trim());
  const nameErrorId = `equation-${eq.id}-name-error`;
  const commit = () => {
    if (draft === null) return;
    const name = draft.trim();
    if (validateEquationName(state, eq.id, name) !== null) return;
    if (name !== eq.name) dispatch({ type: "renameEquation", id: eq.id, name });
    setDraft(null);
  };
  const formulaError = error?.equation !== undefined && error.equation === eq.name ? error.formula ?? null : null;
  const formulaId = `equation-${eq.id}-formula`;
  const errorId = `${formulaId}-error`;
  const uses = usesOf(state, eq);
  return (
    <div role="group" aria-label={`Equation ${eq.name}`} className="flex flex-col gap-1 rounded border border-neutral-800 p-2">
      <div className="flex items-center gap-2">
        <input type="text" aria-label="Equation name" className={`w-28 min-w-0 shrink ${box} ${nameError ? "border-red-500" : ""}`}
          value={shown}
          aria-invalid={nameError ? "true" : undefined} aria-describedby={nameError ? nameErrorId : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); commit(); }
            else if (e.key === "Escape") { e.preventDefault(); setDraft(null); }
          }}
          onBlur={() => { commit(); setDraft(null); }}
        />
        <span aria-hidden="true">=</span>
        <button type="button" aria-label={`Remove equation ${eq.name}`}
          className="ml-auto rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800"
          onClick={() => dispatch({ type: "removeEquation", id: eq.id })}>
          x
        </button>
      </div>
      {nameError && <p id={nameErrorId} role="alert" className="text-red-400">{nameError}</p>}
      <FormulaEditor
        id={formulaId}
        label={`${eq.name} formula`}
        describedBy={formulaError ? errorId : undefined}
        value={eq.formula}
        placeholder="formula"
        invalid={formulaError !== null}
        diagnostic={formulaError}
        context={context}
        onChange={(text) => dispatch({ type: "updateEquation", id: eq.id, patch: { formula: text } })}
      />
      {formulaError && <p id={errorId} className="text-red-400">{formulaError.message}</p>}
      <p className="text-xs text-neutral-400">{uses.length > 0 ? `Used in: ${uses.join(", ")}` : "Unused"}</p>
    </div>
  );
}

export function EquationsPanel({ state, dispatch, error }: Props) {
  const full = state.equations.length >= PRESET_LIMITS.equations;
  const context = {
    hex: state.gridKind !== "square",
    sliders: state.sliders.map((s) => s.name),
    equations: state.equations.map((e) => e.name).filter((n) => n.trim() !== ""),
  };
  return (
    <section className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Equations</h2>
        <button type="button" disabled={full} aria-describedby={full ? "equation-limit" : undefined}
          className="rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
          onClick={() => dispatch({ type: "addEquation" })}>
          Add equation
        </button>
      </div>
      <p className="text-neutral-400">Name a formula once, then use its name in any formula, including other equations.</p>
      {full && <p id="equation-limit" className="text-amber-300">A scene can have at most {PRESET_LIMITS.equations} equations.</p>}
      {state.equations.map((eq) => (
        <EquationRow key={eq.id} state={state} eq={eq} dispatch={dispatch} error={error} context={context} />
      ))}
    </section>
  );
}
