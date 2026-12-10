import { useState, type Dispatch } from "react";
import { PRESET_LIMITS, type FillRule } from "@gcc/core";
import { validatePolygonName, type Action, type EditorState, type PolygonState } from "../state/editorState";
import { centerPoints, normalizePoints, parseSvgPoints, TEMPLATES, type Pt } from "../state/polygonTools";
import { PolygonCanvas } from "./PolygonCanvas";

const box = "rounded border border-neutral-700 bg-neutral-900 px-2 py-1";
const button = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

/** Where the polygon is drawn: custom layers that refer to it, labelled like the Equations panel (by name, else by number). */
export function layersUsing(state: Pick<EditorState, "layers">, polygon: PolygonState): string[] {
  const out: string[] = [];
  state.layers.forEach((layer, i) => {
    if (layer.shape === "custom" && layer.polygon === polygon.name) out.push((layer.name ?? "").trim() !== "" ? `layer "${layer.name!.trim()}"` : `layer ${i + 1}`);
  });
  return out;
}

const LIMIT = PRESET_LIMITS.polygonCoordinate;

/** One coordinate: keeps its own text, commits a valid number on blur or Enter, otherwise reports and goes back to the stored value. */
function CoordinateField({ label, value, onCommit, onInvalid }: {
  label: string;
  value: number;
  onCommit: (n: number) => void;
  onInvalid: (message: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const commit = () => {
    if (draft === null) return;
    const n = draft.trim() === "" ? NaN : Number(draft);
    setDraft(null);
    if (!Number.isFinite(n) || Math.abs(n) > LIMIT) { onInvalid(`${label}: enter a number from -${LIMIT} to ${LIMIT}`); return; }
    if (n !== value) onCommit(n);
    else onInvalid("");
  };
  return (
    <input type="text" inputMode="decimal" aria-label={label} className={`w-20 ${box}`}
      value={draft ?? String(value)}
      onChange={(e) => setDraft(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") { e.preventDefault(); commit(); }
        else if (e.key === "Escape") { e.preventDefault(); setDraft(null); }
      }}
      onBlur={commit}
    />
  );
}

function PolygonDetails({ state, polygon, dispatch }: { state: EditorState; polygon: PolygonState; dispatch: Dispatch<Action> }) {
  // null: not editing, show the stored name.
  const [draft, setDraft] = useState<string | null>(null);
  const [tableError, setTableError] = useState("");
  const [paste, setPaste] = useState("");
  const [pasteError, setPasteError] = useState("");
  const shown = draft ?? polygon.name;
  const nameError = draft === null ? null : validatePolygonName(state, polygon.id, draft);
  const nameErrorId = `polygon-${polygon.id}-name-error`;
  const commit = () => {
    if (draft === null) return;
    if (validatePolygonName(state, polygon.id, draft) !== null) return;
    if (draft.trim() !== polygon.name) dispatch({ type: "renamePolygon", id: polygon.id, name: draft.trim() });
    setDraft(null);
  };
  const setPoints = (points: Pt[]) => dispatch({ type: "setPolygonPoints", id: polygon.id, points });
  const { points } = polygon;
  const uses = layersUsing(state, polygon);
  const maxPoints = PRESET_LIMITS.polygonPoints;
  const addPoint = () => {
    const [ax, ay] = points[points.length - 1];
    const [bx, by] = points[0];
    setPoints([...points, [Math.round(((ax + bx) / 2) * 1000) / 1000, Math.round(((ay + by) / 2) * 1000) / 1000]]);
  };
  const setCoordinate = (i: number, axis: 0 | 1, n: number) => {
    setTableError("");
    setPoints(points.map((p, k) => (k === i ? (axis === 0 ? [n, p[1]] : [p[0], n]) : p)));
  };
  const apply = () => {
    const r = parseSvgPoints(paste);
    if (!r.ok) { setPasteError(r.error); return; }
    setPasteError("");
    setPaste("");
    setPoints(r.points);
  };
  const pasteId = `polygon-${polygon.id}-paste`;
  return (
    <div role="group" aria-label={`Polygon ${polygon.name}`} className="flex flex-col gap-2 rounded border border-neutral-800 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={`polygon-${polygon.id}-name`}>Polygon name</label>
        <input id={`polygon-${polygon.id}-name`} type="text" className={`w-36 min-w-0 shrink ${box} ${nameError ? "border-red-500" : ""}`}
          value={shown}
          aria-invalid={nameError ? "true" : undefined} aria-describedby={nameError ? nameErrorId : undefined}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); commit(); }
            else if (e.key === "Escape") { e.preventDefault(); setDraft(null); }
          }}
          onBlur={() => { commit(); setDraft(null); }}
        />
        <label htmlFor={`polygon-${polygon.id}-fill`}>Fill rule</label>
        <select id={`polygon-${polygon.id}-fill`} className={box} value={polygon.fillRule}
          onChange={(e) => dispatch({ type: "updatePolygon", id: polygon.id, patch: { fillRule: e.target.value as FillRule } })}>
          <option value="nonzero">nonzero</option>
          <option value="evenodd">evenodd</option>
        </select>
      </div>
      {nameError && <p id={nameErrorId} role="alert" className="text-red-400">{nameError}</p>}
      <p className="text-xs text-neutral-400">{uses.length > 0 ? `Used by: ${uses.join(", ")}` : "Unused"}</p>

      <PolygonCanvas name={polygon.name} points={points} fillRule={polygon.fillRule} onChange={setPoints} />

      <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Shape tools">
        {(Object.keys(TEMPLATES) as (keyof typeof TEMPLATES)[]).map((t) => (
          <button key={t} type="button" className={button} onClick={() => setPoints(TEMPLATES[t].map(([x, y]): Pt => [x, y]))}>{t}</button>
        ))}
        <button type="button" className={button} onClick={() => setPoints(centerPoints(points))}>Center</button>
        <button type="button" className={button} onClick={() => setPoints(normalizePoints(points))}>Normalize</button>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor={pasteId}>Paste SVG points</label>
        <textarea id={pasteId} rows={2} className={`font-mono ${box} ${pasteError ? "border-red-500" : ""}`} placeholder="0,-1 0.87,0.5 -0.87,0.5"
          value={paste}
          aria-invalid={pasteError ? "true" : undefined} aria-describedby={pasteError ? `${pasteId}-error` : undefined}
          onChange={(e) => { setPaste(e.target.value); setPasteError(""); }} />
        <div className="flex items-center gap-2">
          <button type="button" className={button} onClick={apply}>Apply</button>
          <span className="text-xs text-neutral-400">Replaces the points; larger drawings are scaled to fit.</span>
        </div>
        {pasteError && <p id={`${pasteId}-error`} role="alert" className="text-red-400">{pasteError}</p>}
      </div>

      <table className="text-sm">
        <caption className="text-left text-xs text-neutral-400">Points ({points.length})</caption>
        <tbody>
          {points.map(([x, y], i) => (
            <tr key={i}>
              <th scope="row" className="pr-2 text-left font-normal">{i + 1}</th>
              <td className="pr-1"><CoordinateField label={`Point ${i + 1} x`} value={x} onCommit={(n) => setCoordinate(i, 0, n)} onInvalid={setTableError} /></td>
              <td className="pr-1"><CoordinateField label={`Point ${i + 1} y`} value={y} onCommit={(n) => setCoordinate(i, 1, n)} onInvalid={setTableError} /></td>
              <td>
                <button type="button" aria-label={`Remove point ${i + 1}`} disabled={points.length <= 3} className={button}
                  onClick={() => { setTableError(""); setPoints(points.filter((_, k) => k !== i)); }}>x</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {tableError && <p role="alert" className="text-red-400">{tableError}</p>}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={button} disabled={points.length >= maxPoints} aria-describedby={points.length >= maxPoints ? "polygon-point-limit" : undefined}
          onClick={addPoint}>Add point</button>
        {points.length >= maxPoints && <span id="polygon-point-limit" className="text-amber-300">A polygon can have at most {maxPoints} points.</span>}
        {points.length <= 3 && <span className="text-xs text-neutral-400">A polygon needs at least 3 points.</span>}
      </div>
    </div>
  );
}

export function PolygonsPanel({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const full = state.polygons.length >= PRESET_LIMITS.polygons;
  const selected = state.polygons.find((p) => p.id === selectedId) ?? state.polygons[0];
  const selectId = "polygon-select";
  return (
    <section className="flex flex-col gap-2 text-sm">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Polygons</h2>
        <button type="button" disabled={full} aria-describedby={full ? "polygon-limit" : undefined} className={button}
          onClick={() => { setSelectedId(state.nextId); dispatch({ type: "addPolygon" }); }}>
          Add polygon
        </button>
      </div>
      <p className="text-neutral-400">Draw a shape once, then pick it as "Custom: name" in a layer's Shape.</p>
      {full && <p id="polygon-limit" className="text-amber-300">A scene can have at most {PRESET_LIMITS.polygons} polygons.</p>}
      {!selected && <p className="text-neutral-400">No polygons yet. Add one to draw your own shape.</p>}
      {selected && (
        <>
          <div className="flex items-center gap-2">
            <label htmlFor={selectId}>Polygon</label>
            <select id={selectId} className={`min-w-0 flex-1 ${box}`} value={selected.id} onChange={(e) => setSelectedId(Number(e.target.value))}>
              {state.polygons.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
            <button type="button" aria-label={`Remove polygon ${selected.name}`} className={button}
              onClick={() => dispatch({ type: "removePolygon", id: selected.id })}>Remove</button>
          </div>
          <PolygonDetails key={selected.id} state={state} polygon={selected} dispatch={dispatch} />
        </>
      )}
    </section>
  );
}
