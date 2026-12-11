import { useMemo, useState, type Dispatch } from "react";
import { createHexGrid, createSquareGrid, guideVariableNames, parseGuidePath, PRESET_LIMITS, type FlatGuide } from "@gcc/core";
import { parseDim } from "../evaluate";
import { validateGuideName, type Action, type EditorState, type GuideState } from "../state/editorState";

const box = "rounded border border-neutral-700 bg-neutral-900 px-2 py-1";
const button = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent";

/** Starter guides: SVG path data in picture coordinates (0 to 1 across, y down). */
export const STARTER_GUIDES: readonly { name: string; label: string; path: string }[] = [
  { name: "diagonal", label: "diagonal", path: "M 0.1 0.1 L 0.9 0.9" },
  { name: "scurve", label: "S-curve", path: "M 0.1 0.85 C 0.1 0.2 0.5 0.2 0.5 0.5 S 0.9 0.8 0.9 0.15" },
  { name: "circle", label: "circle", path: "M 0.9 0.5 A 0.4 0.4 0 1 1 0.1 0.5 A 0.4 0.4 0 1 1 0.9 0.5 Z" },
  { name: "wave", label: "wave", path: "M 0 0.5 Q 0.125 0.2 0.25 0.5 T 0.5 0.5 T 0.75 0.5 T 1 0.5" },
];

/** The grid's shape as two numbers whose smaller one is 1 (so a circle guide is round when the picture is square), or square when the grid size is not usable. */
function pictureAspect(gridKind: EditorState["gridKind"], colsText: string, rowsText: string): [number, number] {
  const cols = parseDim(colsText);
  const rows = parseDim(rowsText);
  if (!cols || !rows) return [1, 1];
  const grid = gridKind === "square" ? createSquareGrid(cols.value, rows.value) : createHexGrid(cols.value, rows.value, gridKind === "hex-pointy" ? "pointy" : "flat");
  const m = Math.min(grid.width, grid.height);
  const r = (n: number) => Math.round((n / m) * 10000) / 10000;
  return [r(grid.width), r(grid.height)];
}

function GuidePreview({ name, path, flat, aspect }: { name: string; path: string; flat: FlatGuide | null; aspect: [number, number] }) {
  const [aw, ah] = aspect;
  const first = flat?.segments[0];
  const last = flat?.segments[flat.segments.length - 1];
  const allClosed = flat !== null && flat.subpaths.length > 0 && flat.subpaths.every((s) => s.closed);
  const dot = 0.025 * Math.min(aw, ah);
  return (
    <svg role="img" aria-label={`Guide ${name} preview`} viewBox={`0 0 ${aw} ${ah}`} style={{ aspectRatio: `${aw} / ${ah}` }}
      className="max-h-28 w-28 shrink-0 rounded border border-neutral-700 bg-neutral-900">
      <g transform={`scale(${aw} ${ah})`}>
        <path d={path} fillRule="evenodd" fill={allClosed ? "rgb(94 234 212 / 0.15)" : "none"} stroke="rgb(94 234 212)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
      </g>
      {first && <circle cx={first.x0 * aw} cy={first.y0 * ah} r={dot} fill="rgb(134 239 172)"><title>Start</title></circle>}
      {last && !allClosed && <circle cx={last.x1 * aw} cy={last.y1 * ah} r={dot} fill="rgb(252 165 165)"><title>End</title></circle>}
    </svg>
  );
}

function GuideRow({ state, guide, dispatch, aspect }: { state: EditorState; guide: GuideState; dispatch: Dispatch<Action>; aspect: [number, number] }) {
  // null: not editing, show the stored value. The reducer ignores a path that does not parse, so an invalid draft lives only here.
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [pathDraft, setPathDraft] = useState<string | null>(null);
  const nameError = nameDraft === null ? null : validateGuideName(state, guide.id, nameDraft.trim());
  const nameErrorId = `guide-${guide.id}-name-error`;
  const commitName = () => {
    if (nameDraft === null) return;
    const name = nameDraft.trim();
    if (validateGuideName(state, guide.id, name) !== null) return;
    if (name !== guide.name) dispatch({ type: "renameGuide", id: guide.id, name });
    setNameDraft(null);
  };
  const pathText = pathDraft ?? guide.path;
  const parsed = useMemo(() => parseGuidePath(pathText), [pathText]);
  const pathError = parsed.ok ? null : parsed.message;
  const pathId = `guide-${guide.id}-path`;
  const flat = parsed.ok ? parsed.guide : parseGuidePath(guide.path).ok ? (parseGuidePath(guide.path) as { ok: true; guide: FlatGuide }).guide : null;
  const shownPath = parsed.ok ? pathText : guide.path;
  const kind = flat === null || flat.subpaths.length === 0 ? "none" : flat.subpaths.every((s) => s.closed) ? "closed" : flat.subpaths.some((s) => s.closed) ? "mixed" : "open";
  const [d, t, a] = guideVariableNames(guide.name);
  return (
    <div role="group" aria-label={`Guide ${guide.name}`} className="flex flex-col gap-2 rounded border border-neutral-800 p-2">
      <div className="flex flex-wrap items-center gap-2">
        <input type="text" aria-label="Guide name" className={`w-32 min-w-0 shrink ${box} ${nameError ? "border-red-500" : ""}`}
          value={nameDraft ?? guide.name}
          aria-invalid={nameError ? "true" : undefined} aria-describedby={nameError ? nameErrorId : undefined}
          onChange={(e) => setNameDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") { e.preventDefault(); commitName(); }
            else if (e.key === "Escape") { e.preventDefault(); setNameDraft(null); }
          }}
          onBlur={() => { commitName(); setNameDraft(null); }}
        />
        <span className="text-xs text-neutral-400">{`${d}, ${t}, ${a}`}</span>
        <button type="button" aria-label={`Remove guide ${guide.name}`} className={`ml-auto ${button}`}
          onClick={() => dispatch({ type: "removeGuide", id: guide.id })}>x</button>
      </div>
      {nameError && <p id={nameErrorId} role="alert" className="text-red-400">{nameError}</p>}
      <div className="flex flex-wrap items-start gap-2">
        <GuidePreview name={guide.name} path={shownPath} flat={flat} aspect={aspect} />
        <div className="flex min-w-[10rem] flex-1 flex-col gap-1">
          <label htmlFor={pathId} className="sr-only">Guide path</label>
          <textarea id={pathId} aria-label="Guide path" rows={4} spellCheck={false} className={`font-mono ${box} ${pathError ? "border-red-500" : ""}`} placeholder="M 0 0.5 L 1 0.5"
            value={pathText}
            aria-invalid={pathError ? "true" : undefined} aria-describedby={pathError ? `${pathId}-error` : undefined}
            onChange={(e) => {
              setPathDraft(e.target.value);
              if (parseGuidePath(e.target.value).ok) dispatch({ type: "setGuidePath", id: guide.id, path: e.target.value });
            }}
            onBlur={() => { if (parsed.ok) setPathDraft(null); }} />
        </div>
      </div>
      {pathError && <p id={`${pathId}-error`} role="alert" className="text-red-400">{pathError}</p>}
      <p className="text-xs text-neutral-400">
        {kind === "closed" ? "Closed: distance is negative inside, use abs() for unsigned"
          : kind === "mixed" ? "Partly closed: distance is signed (negative inside the closed parts), use abs() for unsigned"
          : kind === "open" ? "Open: distance is unsigned" : ""}
      </p>
    </div>
  );
}

export function GuidesPanel({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  const full = state.guides.length >= PRESET_LIMITS.guides;
  const aspect = useMemo(() => pictureAspect(state.gridKind, state.colsText, state.rowsText), [state.gridKind, state.colsText, state.rowsText]);
  const addStarter = (label: string) => {
    const starter = STARTER_GUIDES.find((s) => s.label === label);
    if (!starter || full) return;
    const id = state.nextId;
    dispatch({ type: "addGuide" });
    const taken = new Set([...state.guides.map((g) => g.name), ...state.sliders.map((s) => s.name), ...state.equations.map((e) => e.name)]);
    let name = starter.name;
    for (let n = 2; taken.has(name); n++) name = `${starter.name}${n}`;
    dispatch({ type: "renameGuide", id, name });
    dispatch({ type: "setGuidePath", id, path: starter.path });
  };
  return (
    <section className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-semibold">Guides</h2>
        <div className="flex flex-wrap items-center gap-2">
          <select aria-label="Starter guides" className={box} disabled={full} value="" onChange={(e) => addStarter(e.target.value)}>
            <option value="">Starter guides</option>
            {STARTER_GUIDES.map((s) => <option key={s.name} value={s.label}>{s.label}</option>)}
          </select>
          <button type="button" disabled={full} aria-describedby={full ? "guide-limit" : undefined} className={button}
            onClick={() => dispatch({ type: "addGuide" })}>Add guide</button>
        </div>
      </div>
      <p className="text-neutral-400">A guide is a curve in the picture (SVG path data, coordinates 0 to 1 across, y down). Formulas can use name_d (distance), name_t (0 to 1 along it) and name_a (direction).</p>
      {full && <p id="guide-limit" className="text-amber-300">A scene can have at most {PRESET_LIMITS.guides} guides.</p>}
      {state.guides.length === 0 && <p className="text-neutral-400">No guides yet. Add one to measure cells against a curve.</p>}
      {state.guides.map((g) => <GuideRow key={g.id} state={state} guide={g} dispatch={dispatch} aspect={aspect} />)}
    </section>
  );
}
