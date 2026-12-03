import type { Dispatch } from "react";
import type { Background } from "@gcc/core";
import { NumberField } from "./NumberField";
import type { Action, EditorState } from "../state/editorState";

const FIELDS: { key: keyof Background; label: string }[] = [
  { key: "hue", label: "Background hue" },
  { key: "saturation", label: "Background saturation" },
  { key: "lightness", label: "Background lightness" },
];

export function BackgroundPanel({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  return (
    <section className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
      {FIELDS.map((f) => (
        <div key={f.key} className="flex items-center gap-2">
          <NumberField
            id={`bg-${f.key}`}
            label={f.label}
            value={state.background[f.key]}
            onValue={(n) => dispatch({ type: "setBackground", patch: { [f.key]: n } })}
          />
        </div>
      ))}
    </section>
  );
}
