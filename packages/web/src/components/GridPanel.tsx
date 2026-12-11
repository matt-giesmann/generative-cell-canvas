import type { Dispatch } from "react";
import { NumberField } from "./NumberField";
import { MAX_DIM } from "../evaluate";
import type { Action, EditorState, GridKindChoice } from "../state/editorState";

const input = "w-full min-w-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1";

export function GridPanel({ state, dispatch, sizeNote }: { state: EditorState; dispatch: Dispatch<Action>; sizeNote?: string | null }) {
  return (
    <section className="grid grid-cols-2 items-end gap-2 text-sm">
      <div className="col-span-2 flex flex-col gap-1">
        <label htmlFor="grid-kind">Grid</label>
        <select
          id="grid-kind"
          className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1"
          value={state.gridKind}
          onChange={(e) => dispatch({ type: "setGridKind", kind: e.target.value as GridKindChoice })}
        >
          <option value="square">Square</option>
          <option value="hex-flat">Hex, flat-top</option>
          <option value="hex-pointy">Hex, pointy-top</option>
        </select>
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="cols">Columns</label>
        <input id="cols" type="number" min={1} max={MAX_DIM} className={input} value={state.colsText}
          onChange={(e) => dispatch({ type: "setCols", text: e.target.value })} />
      </div>
      <div className="flex flex-col gap-1">
        <label htmlFor="rows">Rows</label>
        <input id="rows" type="number" min={1} max={MAX_DIM} className={input} value={state.rowsText}
          onChange={(e) => dispatch({ type: "setRows", text: e.target.value })} />
      </div>
      <div className="flex flex-col gap-1">
        <NumberField id="seed" label="Seed" className={input} value={state.seed} onValue={(n) => dispatch({ type: "setSeed", seed: n })} />
      </div>
      <button type="button" className="rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800"
        onClick={() => dispatch({ type: "setSeed", seed: Math.floor(Math.random() * 1_000_000) })}>
        Random seed
      </button>
      {sizeNote && <p className="col-span-2 text-amber-300">{sizeNote}</p>}
    </section>
  );
}
