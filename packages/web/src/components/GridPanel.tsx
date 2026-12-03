import type { Dispatch } from "react";
import type { Action, EditorState, GridKindChoice } from "../state/editorState";

const input = "w-24 rounded border border-neutral-700 bg-neutral-900 px-2 py-1";

export function GridPanel({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  return (
    <section className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm">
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
      <label htmlFor="cols">Columns</label>
      <input id="cols" type="number" min={1} max={100} className={input} value={state.colsText}
        onChange={(e) => dispatch({ type: "setCols", text: e.target.value })} />
      <label htmlFor="rows">Rows</label>
      <input id="rows" type="number" min={1} max={100} className={input} value={state.rowsText}
        onChange={(e) => dispatch({ type: "setRows", text: e.target.value })} />
      <label htmlFor="seed">Seed</label>
      <input id="seed" type="number" className={input} value={state.seed}
        onChange={(e) => {
          const n = Number(e.target.value);
          if (e.target.value.trim() !== "" && Number.isFinite(n)) dispatch({ type: "setSeed", seed: n });
        }} />
      <button type="button" className="rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800"
        onClick={() => dispatch({ type: "setSeed", seed: Math.floor(Math.random() * 1_000_000) })}>
        Random seed
      </button>
    </section>
  );
}
