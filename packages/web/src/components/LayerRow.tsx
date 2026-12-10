import type { Dispatch, ReactNode } from "react";
import { PRESET_LIMITS } from "@gcc/core";
import type { Action, EditorState } from "../state/editorState";
import { ArrowDownIcon, ArrowUpIcon, EyeIcon, EyeOffIcon, PlusIcon, SpotlightIcon, TrashIcon } from "./icons";

const iconButton =
  "shrink-0 rounded border border-neutral-600 p-1.5 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

/** Id of the dropdown; the layer editor group is labelled by it. */
export const LAYER_SELECT_ID = "layer-select";

/** The name shown for a layer: its own name, or "Layer N" when it has none. */
export const layerDisplayName = (layer: { name?: string }, i: number) => layer.name?.trim() || `Layer ${i + 1}`;

export function LayerRow({
  state,
  dispatch,
  errorLayerIndex,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  errorLayerIndex?: number;
}) {
  const { layers, selected } = state;
  const none = layers.length === 0;
  const full = layers.length >= PRESET_LIMITS.layers;
  const selectedHasError = !none && errorLayerIndex === selected;
  const current = none ? undefined : layers[selected];
  const hidden = current?.hidden === true;
  const spotlit = current !== undefined && state.spotlight.includes(current.id);
  const button = (label: string, icon: ReactNode, disabled: boolean, onClick: () => void, describedBy?: string, pressed?: boolean) => (
    <button type="button" className={iconButton} title={label} aria-label={label} aria-pressed={pressed} disabled={disabled} aria-describedby={describedBy} onClick={onClick}>
      {icon}
    </button>
  );
  return (
    <section className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {/* The count is its own visible text: a native select can only show the text of its selected option. */}
        <span className="shrink-0 text-sm tabular-nums text-neutral-300">{`${none ? 0 : selected + 1} / ${layers.length}`}</span>
        <select
          id={LAYER_SELECT_ID}
          aria-label="Layer"
          className="min-w-[5rem] flex-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1.5 text-sm"
          value={none ? "" : String(selected)}
          disabled={none}
          aria-describedby={selectedHasError ? "layer-error-note" : undefined}
          onChange={(e) => dispatch({ type: "selectLayer", index: Number(e.target.value) })}
        >
          {layers.map((layer, i) => (
            <option key={layer.id} value={String(i)}>
              {`${i + 1}. ${layerDisplayName(layer, i)} (${layer.shape})${errorLayerIndex === i ? " ⚠" : ""}${layer.hidden ? " ⊘ hidden" : ""}${state.spotlight.includes(layer.id) ? " ★ spotlight" : ""}`}
            </option>
          ))}
        </select>
        {button("Add layer", <PlusIcon />, full, () => dispatch({ type: "addLayer" }), full ? "layer-limit" : undefined)}
        {button("Remove layer", <TrashIcon />, none, () => dispatch({ type: "removeLayer", index: selected }))}
        {button("Move layer up", <ArrowUpIcon />, none || selected === 0, () => dispatch({ type: "moveLayer", index: selected, delta: -1 }))}
        {button("Move layer down", <ArrowDownIcon />, none || selected === layers.length - 1, () => dispatch({ type: "moveLayer", index: selected, delta: 1 }))}
        {button(hidden ? "Show layer" : "Hide layer", hidden ? <EyeOffIcon /> : <EyeIcon />, none, () => dispatch({ type: "setLayerHidden", index: selected, hidden: !hidden }), undefined, hidden)}
        {button(spotlit ? "Remove spotlight" : "Spotlight layer", <SpotlightIcon />, none, () => dispatch({ type: "toggleSpotlight", index: selected }), undefined, spotlit)}
      </div>
      {selectedHasError && <span id="layer-error-note" className="sr-only">This layer has a formula error.</span>}
      <p className="text-xs text-neutral-400">Layers are drawn in order; later layers are on top.</p>
      {full && <p id="layer-limit" className="text-xs text-amber-300">A scene can have at most {PRESET_LIMITS.layers} layers.</p>}
    </section>
  );
}
