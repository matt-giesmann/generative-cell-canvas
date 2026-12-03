import type { Dispatch } from "react";
import type { Action, EditorState } from "../state/editorState";

const button =
  "rounded border border-neutral-600 px-2 py-1 text-sm hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

export function LayerTabs({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  const { layers, selected } = state;
  const none = layers.length === 0;
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Layers" className="flex flex-wrap gap-1">
          {layers.map((layer, i) => (
            <button
              key={layer.id}
              type="button"
              role="tab"
              aria-selected={i === selected}
              className={`rounded border px-2 py-1 text-sm ${
                i === selected ? "border-sky-500 bg-neutral-800" : "border-neutral-700 hover:bg-neutral-800"
              }`}
              onClick={() => dispatch({ type: "selectLayer", index: i })}
            >
              {`Layer ${i + 1}: ${layer.shape}`}
            </button>
          ))}
        </div>
        <button type="button" className={button} onClick={() => dispatch({ type: "addLayer" })}>Add layer</button>
        <button type="button" className={button} disabled={none} onClick={() => dispatch({ type: "removeLayer", index: selected })}>
          Remove layer
        </button>
        <button type="button" className={button} disabled={none || selected === 0}
          onClick={() => dispatch({ type: "moveLayer", index: selected, delta: -1 })}>
          Move layer earlier
        </button>
        <button type="button" className={button} disabled={none || selected === layers.length - 1}
          onClick={() => dispatch({ type: "moveLayer", index: selected, delta: 1 })}>
          Move layer later
        </button>
      </div>
      <p className="text-xs text-neutral-400">Layers are drawn in order; later layers are on top.</p>
    </section>
  );
}
