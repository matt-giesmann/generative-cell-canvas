import type { Dispatch } from "react";
import type { Background } from "@gcc/core";
import type { Action, EditorState } from "../state/editorState";

const FIELDS: { key: keyof Background; label: string; step: number; min?: number; max?: number }[] = [
  { key: "hue", label: "Background hue", step: 1 },
  { key: "saturation", label: "Background saturation", step: 0.01, min: 0, max: 1 },
  { key: "lightness", label: "Background lightness", step: 0.01, min: 0, max: 1 },
];

export function BackgroundPanel({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  return (
    <section className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      {FIELDS.map((f) => (
        <div key={f.key} className="flex items-center gap-2">
          <label htmlFor={`bg-${f.key}`}>{f.label}</label>
          <input
            id={`bg-${f.key}`}
            type="number"
            step={f.step}
            min={f.min}
            max={f.max}
            className="w-24 rounded border border-neutral-700 bg-neutral-900 px-2 py-1"
            value={state.background[f.key]}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (e.target.value.trim() !== "" && Number.isFinite(n)) dispatch({ type: "setBackground", patch: { [f.key]: n } });
            }}
          />
        </div>
      ))}
    </section>
  );
}
