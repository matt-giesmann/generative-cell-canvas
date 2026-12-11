import { useState, type Dispatch } from "react";
import { PRESET_LIMITS, getShape, listProperties, listShapes, type PropertyDef } from "@gcc/core";
import type { Action, EditorState } from "../state/editorState";
import type { FormulaDetail } from "../evaluate";
import { FormulaEditor } from "./FormulaEditor";
import { LAYER_SELECT_ID } from "./LayerRow";

/** Select values for custom polygons, kept apart from built-in shape names. */
const CUSTOM_PREFIX = "polygon:";
/** Shape select groups: these built-ins under Basic, the other built-ins (star, roundrect, ring) under Shapes; custom entries are the Custom group. */
const BASIC_SHAPES = ["polygon", "circle", "oval"];

const GROUPS = [
  { title: "Fill", names: ["fillHue", "fillSat", "fillLight", "fillAlpha"] },
  { title: "Stroke", names: ["strokeHue", "strokeSat", "strokeLight", "strokeAlpha", "strokeWidth", "strokeAlign"] },
  { title: "Shape", names: ["size", "rotation", "sides", "aspect", "innerRatio", "corner", "visible"] },
];

interface Props {
  state: EditorState;
  dispatch: Dispatch<Action>;
  error: { layerIndex?: number; property?: string; formula?: FormulaDetail } | null;
}

/** Split properties into the display groups; anything not named in GROUPS lands in "Other". Empty groups are dropped. */
export function groupProperties<P extends Pick<PropertyDef, "name">>(properties: readonly P[]): { title: string; props: P[] }[] {
  const named = new Set(GROUPS.flatMap((g) => g.names));
  return [
    ...GROUPS.map((g) => ({ title: g.title, props: g.names.flatMap((n) => properties.filter((p) => p.name === n)) })),
    { title: "Other", props: properties.filter((p) => !named.has(p.name)) },
  ].filter((g) => g.props.length > 0);
}

/** Properties some shape declares as its own; every other property is common to all shapes. */
const shapeSpecific = () => new Set(listShapes().flatMap((s) => s.properties));

export function LayerEditor({ state, dispatch, error }: Props) {
  const index = state.selected;
  const layer = state.layers[index];
  // The layer whose unused properties are shown; selecting another layer hides them again.
  const [revealedFor, setRevealedFor] = useState<number | null>(null);
  if (!layer) {
    return <p id="layer-panel" className="text-sm text-neutral-400">No layers. The image shows only the background. Add a layer to draw shapes.</p>;
  }
  const specific = shapeSpecific();
  const own = getShape(layer.shape)?.properties;
  const all = listProperties();
  const isUsed = (name: string) => !own || !specific.has(name) || own.includes(name);
  // A layer keeps the formulas of properties its shape does not use; they are still evaluated, so their errors still count.
  const unused = all.filter((p) => !isUsed(p.name) && (layer.formulas[p.name] ?? "").trim() !== "");
  const revealed = revealedFor === layer.id && unused.length > 0;
  const groups = groupProperties(all.filter((p) => isUsed(p.name)));
  const hiddenError = error?.layerIndex === index && error.property !== undefined && unused.some((p) => p.name === error.property) ? error.property : undefined;
  const context = { hex: state.gridKind !== "square", sliders: state.sliders.map((s) => s.name), equations: state.equations.map((e) => e.name).filter((n) => n.trim() !== "") };
  const isCustom = layer.shape === "custom";
  const shapeValue = isCustom ? CUSTOM_PREFIX + (layer.polygon ?? "") : layer.shape;
  const missingPolygon = isCustom && !state.polygons.some((p) => p.name === layer.polygon);
  const noPolygons = state.polygons.length === 0;
  const nameId = `layer-${layer.id}-name`;
  const shapeId = `layer-${layer.id}-shape`;

  const renderRow = (p: PropertyDef) => {
    const id = `layer-${layer.id}-${p.name}`;
    const invalid = error?.layerIndex === index && error.property === p.name;
    const message = invalid ? error?.formula?.message : undefined;
    return (
      <div key={p.name} className="grid grid-cols-[7rem_1fr] items-center gap-2">
        <span title={`${p.description} (${p.unit})`}>{p.name}</span>
        <span id={`${id}-help`} className="sr-only">{`${p.description} (${p.unit})`}</span>
        {invalid && message && <span id={`${id}-error`} className="sr-only">{`Error: ${message}`}</span>}
        <FormulaEditor
          key={id}
          id={id}
          label={p.name}
          describedBy={invalid && message ? `${id}-help ${id}-error` : `${id}-help`}
          value={layer.formulas[p.name] ?? ""}
          placeholder={String(p.default)}
                    invalid={invalid}
          diagnostic={invalid ? error?.formula ?? null : null}
          context={context}
          onChange={(text) => dispatch({ type: "setFormula", index, property: p.name, text })}
        />
      </div>
    );
  };

  return (
    <section id="layer-panel" role="group" aria-labelledby={LAYER_SELECT_ID} className="flex flex-col gap-3 text-sm">
      <div className="flex items-center gap-3">
        <label htmlFor={nameId}>Layer name</label>
        <input
          id={nameId}
          type="text"
          maxLength={PRESET_LIMITS.layerNameLength}
          placeholder={`Layer ${index + 1}`}
          className="min-w-0 flex-1 rounded border border-neutral-700 bg-neutral-900 px-2 py-1"
          value={layer.name ?? ""}
          onChange={(e) => dispatch({ type: "setLayerName", index, name: e.target.value })}
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <label htmlFor={shapeId}>Shape</label>
        <select
          id={shapeId}
          className="min-w-0 max-w-full rounded border border-neutral-700 bg-neutral-900 px-2 py-1"
          value={shapeValue}
          aria-describedby={noPolygons ? `${shapeId}-hint` : undefined}
          onChange={(e) => {
            const v = e.target.value;
            if (v.startsWith(CUSTOM_PREFIX)) dispatch({ type: "setLayerPolygon", index, polygon: v.slice(CUSTOM_PREFIX.length) });
            else dispatch({ type: "setShape", index, shape: v });
          }}
        >
          <optgroup label="Basic">
            {listShapes().filter((s) => BASIC_SHAPES.includes(s.name)).map((s) => (
              <option key={s.name} value={s.name} title={s.description}>{s.name}</option>
            ))}
          </optgroup>
          <optgroup label="Shapes">
            {listShapes().filter((s) => s.name !== "custom" && !BASIC_SHAPES.includes(s.name)).map((s) => (
              <option key={s.name} value={s.name} title={s.description}>{s.name}</option>
            ))}
          </optgroup>
          {(state.polygons.length > 0 || missingPolygon) && (
            <optgroup label="Custom">
              {state.polygons.map((p) => (
                <option key={p.id} value={CUSTOM_PREFIX + p.name}>{`Custom: ${p.name}`}</option>
              ))}
              {missingPolygon && <option value={shapeValue}>{`Custom: ${layer.polygon || "(none)"} (missing)`}</option>}
            </optgroup>
          )}
        </select>
        {noPolygons && <span id={`${shapeId}-hint`} className="text-xs text-neutral-400">Add one in the Custom shapes panel to use a custom shape</span>}
      </div>
      {groups.map((g) => (
        <div key={g.title} className="flex flex-col gap-1">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">{g.title}</h3>
          {g.props.map(renderRow)}
        </div>
      ))}
      {unused.length > 0 && (
        <div className="flex flex-col gap-1">
          {hiddenError && (
            <p className="text-red-400">{`A formula for a property this shape does not use has an error: ${hiddenError}`}</p>
          )}
          <button
            type="button"
            className="self-start rounded border border-neutral-700 px-2 py-1"
            aria-expanded={revealed}
            onClick={() => setRevealedFor(revealed ? null : layer.id)}
          >
            {revealed ? "Hide unused properties" : "Show unused properties"}
          </button>
          {revealed && (
            <>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-400">Unused by this shape</h3>
              {unused.map(renderRow)}
            </>
          )}
        </div>
      )}
    </section>
  );
}
