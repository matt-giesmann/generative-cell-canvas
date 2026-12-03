import type { Dispatch } from "react";
import { getShape, listProperties, listShapes } from "@gcc/core";
import type { Action, EditorState } from "../state/editorState";

const GROUPS = [
  { title: "Fill", names: ["fillHue", "fillSat", "fillLight", "fillAlpha"] },
  { title: "Stroke", names: ["strokeHue", "strokeSat", "strokeLight", "strokeAlpha", "strokeWidth", "strokeAlign"] },
  { title: "Shape", names: ["size", "rotation", "sides", "visible"] },
];

interface Props {
  state: EditorState;
  dispatch: Dispatch<Action>;
  error: { layerIndex?: number; property?: string } | null;
}

export function LayerEditor({ state, dispatch, error }: Props) {
  const index = state.selected;
  const layer = state.layers[index];
  if (!layer) {
    return <p className="text-sm text-neutral-400">No layers. The image shows only the background. Add a layer to draw shapes.</p>;
  }
  const properties = listProperties();
  const named = new Set(GROUPS.flatMap((g) => g.names));
  const groups = [
    ...GROUPS.map((g) => ({ title: g.title, props: g.names.flatMap((n) => properties.filter((p) => p.name === n)) })),
    { title: "Other", props: properties.filter((p) => !named.has(p.name)) },
  ].filter((g) => g.props.length > 0);
  const usesSides = getShape(layer.shape)?.usesSides ?? true;
  const shapeId = `layer-${layer.id}-shape`;

  return (
    <section className="flex flex-col gap-3 text-sm">
      <div className="flex items-center gap-3">
        <label htmlFor={shapeId}>Shape</label>
        <select
          id={shapeId}
          className="rounded border border-neutral-700 bg-neutral-900 px-2 py-1"
          value={layer.shape}
          onChange={(e) => dispatch({ type: "setShape", index, shape: e.target.value })}
        >
          {listShapes().map((s) => (
            <option key={s.name} value={s.name} title={s.description}>{s.name}</option>
          ))}
        </select>
      </div>
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">{g.title}</h3>
          {g.props.map((p) => {
            const id = `layer-${layer.id}-${p.name}`;
            const invalid = error?.layerIndex === index && error.property === p.name;
            return (
              <div key={p.name} className="grid grid-cols-[7rem_1fr] items-center gap-2">
                <label htmlFor={id} title={`${p.description} (${p.unit})`}>{p.name}</label>
                <input
                  id={id}
                  type="text"
                  spellCheck={false}
                  value={layer.formulas[p.name] ?? ""}
                  placeholder={String(p.default)}
                  aria-invalid={invalid ? true : undefined}
                  disabled={p.name === "sides" && !usesSides}
                  className={`w-full rounded border bg-neutral-900 px-2 py-1 font-mono disabled:opacity-40 ${
                    invalid ? "border-red-500" : "border-neutral-700"
                  }`}
                  onChange={(e) => dispatch({ type: "setFormula", index, property: p.name, text: e.target.value })}
                />
              </div>
            );
          })}
        </div>
      ))}
    </section>
  );
}
