import { useRef, type Dispatch, type KeyboardEvent } from "react";
import { PRESET_LIMITS } from "@gcc/core";
import type { Action, EditorState } from "../state/editorState";

const button =
  "rounded border border-neutral-600 px-2 py-1 text-sm hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

export function LayerTabs({
  state,
  dispatch,
  errorLayerIndex,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  errorLayerIndex?: number;
}) {
  const { layers, selected } = state;
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const go = (to: number) => {
    dispatch({ type: "selectLayer", index: to });
    tabRefs.current[to]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent, i: number) => {
    const n = layers.length;
    const to =
      e.key === "ArrowRight" ? (i + 1) % n : e.key === "ArrowLeft" ? (i - 1 + n) % n :
      e.key === "Home" ? 0 : e.key === "End" ? n - 1 : null;
    if (to === null) return;
    e.preventDefault();
    go(to);
  };
  const none = layers.length === 0;
  const full = layers.length >= PRESET_LIMITS.layers;
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <div role="tablist" aria-label="Layers" className="flex flex-wrap gap-1">
          {layers.map((layer, i) => (
            <button
              key={layer.id}
              ref={(el) => { tabRefs.current[i] = el; }}
              id={`layer-tab-${layer.id}`}
              type="button"
              role="tab"
              aria-selected={i === selected}
              aria-controls="layer-panel"
              tabIndex={i === selected ? 0 : -1}
              onKeyDown={(e) => onKeyDown(e, i)}
              className={`rounded border px-2 py-1 text-sm ${
                i === selected ? "border-sky-500 bg-neutral-800" : "border-neutral-700 hover:bg-neutral-800"
              }`}
              onClick={() => dispatch({ type: "selectLayer", index: i })}
            >
              {`Layer ${i + 1}: ${layer.shape}`}
              {errorLayerIndex === i && (
                <span aria-hidden="true" data-testid="layer-error-marker" className="ml-1.5 inline-block h-2 w-2 rounded-full bg-red-500" />
              )}
              {errorLayerIndex === i && <span className="sr-only"> (has an error)</span>}
            </button>
          ))}
        </div>
        <button type="button" className={button} disabled={full} aria-describedby={full ? "layer-limit" : undefined}
          onClick={() => dispatch({ type: "addLayer" })}>Add layer</button>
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
      {full && <p id="layer-limit" className="text-xs text-amber-300">A scene can have at most {PRESET_LIMITS.layers} layers.</p>}
    </section>
  );
}
