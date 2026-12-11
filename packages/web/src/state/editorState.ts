import { checkEquationName, checkGuideName, DEFAULT_BACKGROUND, guideVariableNames, parseGuidePath, pathToPoints, PipelineError, PRESET_LIMITS, renameVariable, SHIPPED_PRESETS, type Background, type FillRule, type Preset, type SceneSpec } from "@gcc/core";
import type { Edit } from "@gcc/bridge";
import { MAX_DIM, MIN_DIM } from "../evaluate";
import { applyEdits } from "./agentEdits";

export type GridKindChoice = "square" | "hex-flat" | "hex-pointy";

export interface LayerState {
  id: number;
  shape: string;
  /** Display name as typed; blank or missing means unnamed. */
  name?: string;
  formulas: Record<string, string>;
  /** Name of the polygon a `custom` layer draws. Kept when the shape changes away, so switching back restores it. */
  polygon?: string;
  /** True to skip the layer when drawing (saved with the scene). Absent when shown: only `true` is ever stored. */
  hidden?: boolean;
}

export interface SliderState {
  id: number;
  name: string;
  value: number;
  min: number;
  max: number;
  step: number;
}

/** A named shared formula: evaluated once per cell, readable by every formula as a variable. */
export interface EquationState {
  id: number;
  name: string;
  formula: string;
}

/** A user-drawn polygon (points around the cell centre, about -1..1, y down); layers with shape `custom` refer to it by name. */
export interface PolygonState {
  id: number;
  name: string;
  /** The outline. With a `path` it is the flattened path (kept in step by the reducer), otherwise the polygon itself. */
  points: [number, number][];
  /** SVG path data; when present the shape is defined by it and `points` is derived. */
  path?: string;
  fillRule: FillRule;
}

/** A guide path: a named curve (SVG path data in picture coordinates, 0 to 1 across, y down) that formulas read as `<name>_d`, `<name>_t` and `<name>_a`. */
export interface GuideState {
  id: number;
  name: string;
  path: string;
}

/** Who made the latest content change: the user's own edit, an agent push, a preset or imported scene, or an agent undo. */
export type ChangeSource = "user" | "agent" | "load" | "undo";

export interface EditorState {
  gridKind: GridKindChoice;
  /** Raw text of the columns/rows inputs, so typing is never fought by validation. */
  colsText: string;
  rowsText: string;
  seed: number;
  background: Background;
  layers: LayerState[];
  /** Index of the layer shown in the editor (0 when there are no layers). */
  selected: number;
  sliders: SliderState[];
  equations: EquationState[];
  polygons: PolygonState[];
  guides: GuideState[];
  /**
   * Ids of the layers spotlighted on the canvas (view only, NOT content: no revision, not saved, not in the Log,
   * not seen by exports or the agent). While any is set, the canvas draws only those layers, hidden or not.
   */
  spotlight: number[];
  nextId: number;
  /** Bumped by every loadScene/loadPreset, so views holding a local draft of the scene can start over. */
  loadCount: number;
  /** Bumped by every action that changes any of the 10 image-deciding fields (see CONTENT). Lets an agent detect that the user edited. */
  revision: number;
  /** One level of undo for what an agent pushed; null when there is nothing to undo. */
  agentUndo: AgentUndo | null;
  /** The answer to the latest agent request, read by the bridge hook from the committed state. */
  agentOutcome: AgentOutcome | null;
  /** The source of the latest content change (set where revision is bumped); "load" for the initial scene. */
  lastSource: ChangeSource;
}

/** The fields that decide the image (the same ten as the frame input). */
const CONTENT = ["gridKind", "colsText", "rowsText", "seed", "background", "layers", "sliders", "equations", "polygons", "guides"] as const;
export type Content = Pick<EditorState, (typeof CONTENT)[number]>;
const pickContent = (s: EditorState): Content => ({
  gridKind: s.gridKind, colsText: s.colsText, rowsText: s.rowsText, seed: s.seed, background: s.background, layers: s.layers, sliders: s.sliders, equations: s.equations, polygons: s.polygons, guides: s.guides,
});
const contentChanged = (a: EditorState, b: EditorState) => CONTENT.some((k) => a[k] !== b[k]);

export interface AgentUndo {
  before: Content;
  /** The undo is offered only while the state is still at this revision (nothing changed since the agent). */
  afterRevision: number;
}
export type AgentOutcome =
  | { requestId: string; ok: true; applied: number; warnings: string[] }
  | { requestId: string; ok: false; code: "stale_revision" | "invalid_edit" | "invalid_preset"; errors: { index?: number; message: string }[]; currentRevision: number };

/** A scene to load: layers and background, optionally a grid. Presets and imported JSON use this. */
export interface SceneLoad {
  gridKind?: GridKindChoice;
  cols?: number;
  rows?: number;
  background: Background;
  layers: { shape: string; polygon?: string; name?: string; hidden?: boolean; formulas?: Record<string, string> }[];
  /** The scene's equations; absent means none (equations belong to the scene, unlike sliders). */
  equations?: { name: string; formula: string }[];
  /** The scene's polygons; absent means none (they belong to the scene like equations). */
  polygons?: { name: string; points?: [number, number][]; path?: string; fillRule?: FillRule }[];
  /** The scene's guides; absent means none. */
  guides?: { name: string; path: string }[];
}

/** The editor-state fields a preset sets, without ids (the reducer assigns those). */
export interface PresetLoad {
  gridKind: GridKindChoice;
  colsText: string;
  rowsText: string;
  seed: number;
  background: Background;
  layers: { shape: string; polygon?: string; name?: string; hidden?: boolean; formulas: Record<string, string> }[];
  sliders: Omit<SliderState, "id">[];
  equations: Omit<EquationState, "id">[];
  polygons: Omit<PolygonState, "id">[];
  guides: Omit<GuideState, "id">[];
}

/** A polygon of a preset or scene file as editor state (without id): a path is flattened into `points` (an unusable path leaves them empty; validation refuses it before this). */
function polygonFromSpec(p: { name: string; points?: [number, number][]; path?: string; fillRule?: FillRule }): Omit<PolygonState, "id"> {
  const fillRule = p.fillRule ?? "nonzero";
  if (p.path !== undefined) {
    const flat = pathToPoints(p.path);
    return { name: p.name, points: flat.ok ? flat.points : [], path: p.path, fillRule };
  }
  return { name: p.name, points: (p.points ?? []).map(([x, y]): [number, number] => [x, y]), fillRule };
}

/** Map a preset onto the editor's vocabulary, copying everything. */
export function presetToLoad(preset: Preset): PresetLoad {
  return {
    gridKind: preset.grid.kind,
    // The editor shows at most MAX_DIM, so the text says what is drawn (and what a draft or export will hold).
    colsText: String(Math.min(MAX_DIM, Math.max(MIN_DIM, preset.grid.cols))),
    rowsText: String(Math.min(MAX_DIM, Math.max(MIN_DIM, preset.grid.rows))),
    seed: preset.seed,
    background: { ...preset.background },
    layers: preset.layers.map((l) => ({ shape: l.shape, ...(l.polygon !== undefined ? { polygon: l.polygon } : {}), ...(l.name !== undefined ? { name: l.name } : {}), ...(l.hidden === true ? { hidden: true } : {}), formulas: { ...l.formulas } })),
    sliders: preset.sliders.map((s) => ({ name: s.name, value: s.value, min: s.min, max: s.max, step: s.step })),
    equations: (preset.equations ?? []).map((e) => ({ name: e.name, formula: e.formula })),
    polygons: (preset.polygons ?? []).map(polygonFromSpec),
    guides: (preset.guides ?? []).map((g) => ({ name: g.name, path: g.path })),
  };
}

export type Action =
  | { type: "setGridKind"; kind: GridKindChoice }
  | { type: "setCols"; text: string }
  | { type: "setRows"; text: string }
  | { type: "setSeed"; seed: number }
  | { type: "setBackground"; patch: Partial<Background> }
  | { type: "addLayer" }
  | { type: "removeLayer"; index: number }
  | { type: "moveLayer"; index: number; delta: -1 | 1 }
  | { type: "selectLayer"; index: number }
  | { type: "setShape"; index: number; shape: string }
  | { type: "setLayerName"; index: number; name: string }
  | { type: "setLayerHidden"; index: number; hidden: boolean }
  | { type: "toggleSpotlight"; index: number }
  | { type: "clearSpotlight" }
  | { type: "setFormula"; index: number; property: string; text: string }
  | { type: "addSlider" }
  | { type: "updateSlider"; id: number; patch: Partial<Omit<SliderState, "id">> }
  | { type: "removeSlider"; id: number }
  | { type: "addEquation" }
  | { type: "updateEquation"; id: number; patch: Partial<Omit<EquationState, "id">> }
  | { type: "removeEquation"; id: number }
  | { type: "renameEquation"; id: number; name: string }
  | { type: "addPolygon" }
  | { type: "updatePolygon"; id: number; patch: { name?: string; fillRule?: FillRule } }
  | { type: "setPolygonPoints"; id: number; points: [number, number][] }
  /** Make the polygon a path polygon; a path that does not parse and flatten is ignored. */
  | { type: "setPolygonPath"; id: number; path: string }
  | { type: "removePolygon"; id: number }
  | { type: "renamePolygon"; id: number; name: string }
  | { type: "setLayerPolygon"; index: number; polygon: string }
  | { type: "addGuide" }
  /** Change the guide's path; a path that does not parse is ignored. */
  | { type: "setGuidePath"; id: number; path: string }
  /** Rename (an invalid name is ignored); uses of the three variables in formulas follow. */
  | { type: "renameGuide"; id: number; name: string }
  | { type: "removeGuide"; id: number }
  | { type: "loadScene"; scene: SceneLoad }
  | { type: "loadPreset"; preset: Preset }
  | { type: "applyAgentPreset"; requestId: string; preset: Preset; baseRevision?: number }
  | { type: "applyAgentEdits"; requestId: string; edits: Edit[]; baseRevision?: number }
  | { type: "undoAgent" };

const clampIndex = (i: number, n: number) => (n === 0 ? 0 : Math.min(Math.max(i, 0), n - 1));

function layersFrom(scene: SceneLoad, firstId: number): LayerState[] {
  return scene.layers.map((l, i) => ({ id: firstId + i, shape: l.shape, ...(l.polygon !== undefined ? { polygon: l.polygon } : {}), ...(l.name !== undefined ? { name: l.name } : {}), ...(l.hidden === true ? { hidden: true } : {}), formulas: { ...(l.formulas ?? {}) } }));
}

/** A fresh state: the given preset (default: the first shipped one) loaded into an empty editor. */
export function initialState(preset: Preset = SHIPPED_PRESETS[0]): EditorState {
  return step(
    {
      gridKind: "square",
      colsText: "20",
      rowsText: "20",
      seed: 1,
      background: { ...DEFAULT_BACKGROUND },
      layers: [],
      selected: 0,
      sliders: [],
      equations: [],
      polygons: [],
      guides: [],
      spotlight: [],
      nextId: 1,
      loadCount: 0,
      revision: 0,
      agentUndo: null,
      agentOutcome: null,
      lastSource: "load",
    },
    { type: "loadPreset", preset }
  );
}

/** Applies an action, then counts a revision when any content field changed (reference comparison: every real change makes a new object). */
export function reducer(state: EditorState, action: Action): EditorState {
  const stepped = reduceOne(state, action);
  if (!contentChanged(state, stepped)) return stepped;
  return { ...stepped, revision: state.revision + 1, lastSource: sourceOf(action) };
}

function sourceOf(action: Action): ChangeSource {
  switch (action.type) {
    case "applyAgentPreset":
    case "applyAgentEdits":
      return "agent";
    case "undoAgent":
      return "undo";
    case "loadPreset":
    case "loadScene":
      return "load";
    default:
      return "user";
  }
}

// A function, not a constant: evaluate.ts and this file import each other, so MAX_DIM may not exist yet when this module is first run.
const gridClampWarning = () => `The editor shows grids up to ${MAX_DIM} x ${MAX_DIM}, so the grid is drawn at that size.`;

function staleOutcome(state: EditorState, requestId: string, baseRevision: number): EditorState {
  return {
    ...state,
    agentOutcome: {
      requestId,
      ok: false,
      code: "stale_revision",
      errors: [{ message: `The scene is at revision ${state.revision}, not ${baseRevision}.` }],
      currentRevision: state.revision,
    },
  };
}

function reduceOne(state: EditorState, action: Action): EditorState {
  switch (action.type) {
    case "applyAgentPreset": {
      if (action.baseRevision !== undefined && action.baseRevision !== state.revision) return staleOutcome(state, action.requestId, action.baseRevision);
      const next = step(state, { type: "loadPreset", preset: action.preset });
      const clamped = action.preset.grid.cols > MAX_DIM || action.preset.grid.rows > MAX_DIM;
      // Consecutive agent requests with nothing from the user in between keep the first snapshot.
      const before = state.agentUndo?.afterRevision === state.revision ? state.agentUndo.before : pickContent(state);
      return {
        ...next,
        // loadCount is only for loads the USER makes: it remounts the Scene panel and so discards an unapplied JSON draft
        loadCount: state.loadCount,
        agentOutcome: { requestId: action.requestId, ok: true, applied: 1, warnings: clamped ? [gridClampWarning()] : [] },
        // loadPreset always makes new layers and sliders arrays, so the wrapper bumps the revision by exactly one
        agentUndo: { before, afterRevision: state.revision + 1 },
      };
    }
    case "applyAgentEdits": {
      if (action.baseRevision !== undefined && action.baseRevision !== state.revision) return staleOutcome(state, action.requestId, action.baseRevision);
      const result = applyEdits(state, action.edits, step);
      if (!result.ok) {
        return {
          ...state,
          agentOutcome: { requestId: action.requestId, ok: false, code: "invalid_edit", errors: result.errors, currentRevision: state.revision },
        };
      }
      const outcome: AgentOutcome = { requestId: action.requestId, ok: true, applied: result.applied, warnings: result.warnings };
      // Nothing changed (applyEdits hands back the same state): no new revision, no undo entry, the old undo stays.
      if (result.state === state) return { ...state, agentOutcome: outcome };
      const before = state.agentUndo?.afterRevision === state.revision ? state.agentUndo.before : pickContent(state);
      // applyEdits changed content, so the wrapper bumps the revision by exactly one. selected, loadCount: untouched by design.
      return { ...result.state, agentOutcome: outcome, agentUndo: { before, afterRevision: state.revision + 1 } };
    }
    case "undoAgent": {
      if (!state.agentUndo || state.agentUndo.afterRevision !== state.revision) return state;
      return {
        ...state,
        ...state.agentUndo.before,
        selected: clampIndex(state.selected, state.agentUndo.before.layers.length),
        spotlight: keepExisting(state.spotlight, state.agentUndo.before.layers),
        // no loadCount bump (see applyAgentPreset): the Scene panel keeps its draft and shows that the scene changed
        agentUndo: null,
      };
    }
    default:
      return step(state, action as StepAction);
  }
}

export type StepAction = Exclude<Action, { type: "applyAgentPreset" | "applyAgentEdits" | "undoAgent" }>;

/** The reducer of the editor's own actions (UI, import); exported for the agent edit code of Phase 5c-2. */
export function step(state: EditorState, action: StepAction): EditorState {
  switch (action.type) {
    case "setGridKind":
      return { ...state, gridKind: action.kind };
    case "setCols":
      return { ...state, colsText: action.text };
    case "setRows":
      return { ...state, rowsText: action.text };
    case "setSeed":
      return { ...state, seed: action.seed };
    case "setBackground":
      return { ...state, background: { ...state.background, ...action.patch } };
    case "addLayer": {
      if (state.layers.length >= PRESET_LIMITS.layers) return state;
      const layer: LayerState = { id: state.nextId, shape: "polygon", formulas: {} };
      return { ...state, layers: [...state.layers, layer], selected: state.layers.length, nextId: state.nextId + 1 };
    }
    case "removeLayer": {
      if (!state.layers[action.index]) return state;
      const layers = state.layers.filter((_, i) => i !== action.index);
      const shifted = action.index < state.selected ? state.selected - 1 : state.selected;
      return { ...state, layers, selected: clampIndex(shifted, layers.length), spotlight: keepExisting(state.spotlight, layers) };
    }
    case "moveLayer": {
      const from = action.index;
      const to = from + action.delta;
      if (!state.layers[from] || !state.layers[to]) return state;
      const layers = [...state.layers];
      [layers[from], layers[to]] = [layers[to], layers[from]];
      const selected = state.selected === from ? to : state.selected === to ? from : state.selected;
      return { ...state, layers, selected };
    }
    case "selectLayer":
      return state.layers[action.index] ? { ...state, selected: action.index } : state;
    case "setShape":
      return updateLayer(state, action.index, (l) => ({ ...l, shape: action.shape }));
    case "setLayerName": {
      const current = state.layers[action.index];
      if (!current || (current.name ?? "") === action.name) return state;
      return updateLayer(state, action.index, (l) => ({ ...l, name: action.name }));
    }
    case "setLayerHidden": {
      const current = state.layers[action.index];
      if (!current || (current.hidden === true) === action.hidden) return state;
      return updateLayer(state, action.index, ({ hidden: _was, ...rest }) => (action.hidden ? { ...rest, hidden: true } : rest));
    }
    case "toggleSpotlight": {
      const layer = state.layers[action.index];
      if (!layer) return state;
      const on = state.spotlight.includes(layer.id);
      return { ...state, spotlight: on ? state.spotlight.filter((id) => id !== layer.id) : [...state.spotlight, layer.id] };
    }
    case "clearSpotlight":
      return state.spotlight.length === 0 ? state : { ...state, spotlight: [] };
    case "setFormula":
      return updateLayer(state, action.index, (l) => ({ ...l, formulas: { ...l.formulas, [action.property]: action.text } }));
    case "addSlider": {
      if (state.sliders.length >= PRESET_LIMITS.sliders) return state;
      const used = new Set(state.sliders.map((s) => s.name));
      let n = 1;
      while (used.has(`k${n}`)) n++;
      const slider: SliderState = { id: state.nextId, name: `k${n}`, value: 0.5, min: 0, max: 1, step: 0.01 };
      return { ...state, sliders: [...state.sliders, slider], nextId: state.nextId + 1 };
    }
    case "updateSlider":
      if (action.patch.name !== undefined && validateSliderName(state, action.id, action.patch.name) !== null) return state;
      return { ...state, sliders: state.sliders.map((s) => (s.id === action.id ? applySliderPatch(s, action.patch) : s)) };
    case "removeSlider":
      return { ...state, sliders: state.sliders.filter((s) => s.id !== action.id) };
    case "addEquation": {
      if (state.equations.length >= PRESET_LIMITS.equations) return state;
      const used = new Set([...state.equations.map((e) => e.name), ...state.sliders.map((x) => x.name)]);
      let n = 1;
      while (used.has(`eq${n}`) || !isValidEquationName(`eq${n}`)) n++;
      return { ...state, equations: [...state.equations, { id: state.nextId, name: `eq${n}`, formula: "" }], nextId: state.nextId + 1 };
    }
    case "updateEquation": {
      const current = state.equations.find((e) => e.id === action.id);
      if (!current) return state;
      const name = action.patch.name ?? current.name;
      const formula = action.patch.formula ?? current.formula;
      if (name === current.name && formula === current.formula) return state;
      return { ...state, equations: state.equations.map((e) => (e === current ? { ...e, name, formula } : e)) };
    }
    case "removeEquation":
      return state.equations.some((e) => e.id === action.id) ? { ...state, equations: state.equations.filter((e) => e.id !== action.id) } : state;
    case "renameEquation": {
      if (validateEquationName(state, action.id, action.name) !== null) return state;
      const current = state.equations.find((e) => e.id === action.id)!;
      if (current.name === action.name) return state;
      const from = current.name;
      const to = action.name;
      const rewrite = (text: string) => (from.trim() === "" ? text : renameVariable(text, from, to));
      return {
        ...state,
        equations: state.equations.map((e) => {
          const formula = rewrite(e.formula);
          return e === current ? { ...e, name: to, formula } : formula === e.formula ? e : { ...e, formula };
        }),
        layers: state.layers.map((l) => {
          let changed = false;
          const formulas: Record<string, string> = {};
          for (const [prop, text] of Object.entries(l.formulas)) {
            formulas[prop] = rewrite(text);
            if (formulas[prop] !== text) changed = true;
          }
          return changed ? { ...l, formulas } : l;
        }),
      };
    }
    case "addPolygon": {
      if (state.polygons.length >= PRESET_LIMITS.polygons) return state;
      const names = new Set(state.polygons.map((p) => p.name));
      let n = 1;
      while (names.has(`Polygon ${n}`)) n++;
      const polygon: PolygonState = { id: state.nextId, name: `Polygon ${n}`, points: [[0, -1], [0.866, 0.5], [-0.866, 0.5]], fillRule: "nonzero" };
      return { ...state, polygons: [...state.polygons, polygon], nextId: state.nextId + 1 };
    }
    case "updatePolygon": {
      const current = state.polygons.find((p) => p.id === action.id);
      if (!current) return state;
      const name = action.patch.name ?? current.name;
      const fillRule = action.patch.fillRule ?? current.fillRule;
      if (name === current.name && fillRule === current.fillRule) return state;
      return { ...state, polygons: state.polygons.map((p) => (p === current ? { ...p, name, fillRule } : p)) };
    }
    case "setPolygonPoints": {
      const current = state.polygons.find((p) => p.id === action.id);
      if (!current || !validPoints(action.points)) return state;
      const points = action.points.map(([x, y]): [number, number] => [x, y]);
      if (current.path === undefined && points.length === current.points.length && points.every(([x, y], i) => x === current.points[i][0] && y === current.points[i][1])) return state;
      const { path: _dropped, ...rest } = current;
      void _dropped;
      return { ...state, polygons: state.polygons.map((p) => (p === current ? { ...rest, points } : p)) };
    }
    case "setPolygonPath": {
      const current = state.polygons.find((p) => p.id === action.id);
      if (!current || current.path === action.path) return state;
      const flat = pathToPoints(action.path, PRESET_LIMITS.polygonPoints);
      if (!flat.ok) return state;
      return { ...state, polygons: state.polygons.map((p) => (p === current ? { ...p, path: action.path, points: flat.points } : p)) };
    }
    case "removePolygon":
      return state.polygons.some((p) => p.id === action.id) ? { ...state, polygons: state.polygons.filter((p) => p.id !== action.id) } : state;
    case "renamePolygon": {
      if (validatePolygonName(state, action.id, action.name) !== null) return state;
      const current = state.polygons.find((p) => p.id === action.id)!;
      const to = action.name.trim();
      if (current.name === to) return state;
      const from = current.name;
      return {
        ...state,
        polygons: state.polygons.map((p) => (p === current ? { ...p, name: to } : p)),
        layers: state.layers.map((l) => (l.polygon === from ? { ...l, polygon: to } : l)),
      };
    }
    case "setLayerPolygon": {
      const current = state.layers[action.index];
      if (!current || (current.shape === "custom" && current.polygon === action.polygon)) return state;
      return updateLayer(state, action.index, (l) => ({ ...l, shape: "custom", polygon: action.polygon }));
    }
    case "addGuide": {
      if (state.guides.length >= PRESET_LIMITS.guides) return state;
      const used = new Set([...state.guides.map((g) => g.name), ...state.sliders.map((x) => x.name), ...state.equations.map((e) => e.name)]);
      let n = 1;
      while (used.has(`guide${n}`)) n++;
      return { ...state, guides: [...state.guides, { id: state.nextId, name: `guide${n}`, path: "M0 0 L1 1" }], nextId: state.nextId + 1 };
    }
    case "setGuidePath": {
      const current = state.guides.find((g) => g.id === action.id);
      if (!current || current.path === action.path || !parseGuidePath(action.path).ok) return state;
      return { ...state, guides: state.guides.map((g) => (g === current ? { ...g, path: action.path } : g)) };
    }
    case "removeGuide":
      return state.guides.some((g) => g.id === action.id) ? { ...state, guides: state.guides.filter((g) => g.id !== action.id) } : state;
    case "renameGuide": {
      if (validateGuideName(state, action.id, action.name) !== null) return state;
      const current = state.guides.find((g) => g.id === action.id)!;
      if (current.name === action.name) return state;
      const from = guideVariableNames(current.name);
      const to = guideVariableNames(action.name);
      const rewrite = (text: string) => (current.name.trim() === "" ? text : from.reduce((t, v, i) => renameVariable(t, v, to[i]), text));
      return {
        ...state,
        guides: state.guides.map((g) => (g === current ? { ...g, name: action.name } : g)),
        equations: state.equations.map((e) => {
          const formula = rewrite(e.formula);
          return formula === e.formula ? e : { ...e, formula };
        }),
        layers: state.layers.map((l) => {
          let changed = false;
          const formulas: Record<string, string> = {};
          for (const [prop, text] of Object.entries(l.formulas)) {
            formulas[prop] = rewrite(text);
            if (formulas[prop] !== text) changed = true;
          }
          return changed ? { ...l, formulas } : l;
        }),
      };
    }
    case "loadScene": {
      const s = action.scene;
      const layers = layersFrom(s, state.nextId);
      const equations: EquationState[] = (s.equations ?? []).map((e, i) => ({ id: state.nextId + layers.length + i, name: e.name, formula: e.formula }));
      const polygons: PolygonState[] = (s.polygons ?? []).map((p, i) => ({ id: state.nextId + layers.length + equations.length + i, ...polygonFromSpec(p) }));
      const guides: GuideState[] = (s.guides ?? []).map((g, i) => ({ id: state.nextId + layers.length + equations.length + polygons.length + i, name: g.name, path: g.path }));
      return {
        ...state,
        gridKind: s.gridKind ?? state.gridKind,
        colsText: s.cols !== undefined ? String(s.cols) : state.colsText,
        rowsText: s.rows !== undefined ? String(s.rows) : state.rowsText,
        background: { ...s.background },
        layers,
        selected: 0,
        equations,
        polygons,
        guides,
        spotlight: [],
        nextId: state.nextId + layers.length + equations.length + polygons.length + guides.length,
        loadCount: state.loadCount + 1,
      };
    }
    case "loadPreset": {
      const p = presetToLoad(action.preset);
      const layers: LayerState[] = p.layers.map((l, i) => ({ id: state.nextId + i, shape: l.shape, ...(l.polygon !== undefined ? { polygon: l.polygon } : {}), ...(l.name !== undefined ? { name: l.name } : {}), ...(l.hidden === true ? { hidden: true } : {}), formulas: l.formulas }));
      const sliders: SliderState[] = p.sliders.map((s, i) => ({ id: state.nextId + layers.length + i, ...s }));
      const equations: EquationState[] = p.equations.map((e, i) => ({ id: state.nextId + layers.length + sliders.length + i, ...e }));
      const polygons: PolygonState[] = p.polygons.map((q, i) => ({ id: state.nextId + layers.length + sliders.length + equations.length + i, ...q }));
      const guides: GuideState[] = p.guides.map((g, i) => ({ id: state.nextId + layers.length + sliders.length + equations.length + polygons.length + i, ...g }));
      return {
        ...state,
        gridKind: p.gridKind,
        colsText: p.colsText,
        rowsText: p.rowsText,
        seed: p.seed,
        background: p.background,
        layers,
        selected: 0,
        sliders,
        equations,
        polygons,
        guides,
        spotlight: [],
        nextId: state.nextId + layers.length + sliders.length + equations.length + polygons.length + guides.length,
        loadCount: state.loadCount + 1,
      };
    }
  }
}

/** Apply a slider patch: a range with min >= max or a step <= 0 is ignored, and the value is kept inside [min, max]. */
function applySliderPatch(s: SliderState, patch: Partial<Omit<SliderState, "id">>): SliderState {
  const next = { ...s, ...patch };
  if (!(next.min < next.max) || !Number.isFinite(next.min) || !Number.isFinite(next.max)) {
    next.min = s.min;
    next.max = s.max;
  }
  if (!(next.step > 0) || !Number.isFinite(next.step)) next.step = s.step;
  if (Number.isFinite(next.value)) next.value = Math.min(next.max, Math.max(next.min, next.value));
  else next.value = s.value;
  return next;
}

/** The spotlighted ids that still name a layer (a spotlight never holds a layer that is gone). */
function keepExisting(spotlight: number[], layers: LayerState[]): number[] {
  const kept = spotlight.filter((id) => layers.some((l) => l.id === id));
  return kept.length === spotlight.length ? spotlight : kept;
}

/**
 * The layer indexes the canvas should draw while a spotlight is active (ascending, from the spotlighted ids to the
 * layers' current positions), or undefined when no layer is spotlighted (draw every layer that is not hidden).
 */
export function spotlightIndexes(state: Pick<EditorState, "layers" | "spotlight">): number[] | undefined {
  if (state.spotlight.length === 0) return undefined;
  const out: number[] = [];
  state.layers.forEach((l, i) => {
    if (state.spotlight.includes(l.id)) out.push(i);
  });
  return out.length > 0 ? out : undefined;
}

function updateLayer(state: EditorState, index: number, change: (l: LayerState) => LayerState): EditorState {
  if (!state.layers[index]) return state;
  return { ...state, layers: state.layers.map((l, i) => (i === index ? change(l) : l)) };
}

function isValidEquationName(name: string): boolean {
  try {
    checkEquationName(name);
    return true;
  } catch {
    return false;
  }
}

/**
 * Why `name` cannot be the name of equation `id` (core's name rules, then uniqueness among the other equations and the
 * sliders), or null when it can, including when it is the equation's current name. Shown by the Equations panel.
 */
export function validateEquationName(state: Pick<EditorState, "equations" | "sliders"> & { guides?: GuideState[] }, id: number, name: string): string | null {
  const current = state.equations.find((e) => e.id === id);
  if (!current) return "There is no such equation";
  if (name === current.name) return null;
  if (name === "") return "The name cannot be empty";
  try {
    checkEquationName(name);
  } catch (err) {
    if (err instanceof PipelineError) return err.message;
    throw err;
  }
  if (state.equations.some((e) => e.id !== id && e.name === name)) return `Another equation is already named '${name}'`;
  if (state.sliders.some((x) => x.name === name)) return `A slider is already named '${name}'`;
  const maker = (state.guides ?? []).find((g) => guideVariableNames(g.name).includes(name));
  if (maker) return `Guide '${maker.name}' already supplies a variable named '${name}'`;
  return null;
}

/** Why `name` cannot be the name of slider `id` (it is a variable a guide supplies), or null when it can. Shown by the Sliders panel. */
export function validateSliderName(state: Pick<EditorState, "sliders" | "guides">, id: number, name: string): string | null {
  const maker = state.guides.find((g) => guideVariableNames(g.name).includes(name));
  if (maker && state.sliders.find((s) => s.id === id)?.name !== name) return `Guide '${maker.name}' already supplies a variable named '${name}'`;
  return null;
}

/**
 * Why `name` cannot be the name of guide `id` (core's name rules, then uniqueness among the other guides, the sliders and
 * the equations, and no slider or equation named like one of the guide's three variables), or null when it can, including
 * when it is the guide's current name. Shown by the Guides panel.
 */
export function validateGuideName(state: Pick<EditorState, "guides" | "sliders" | "equations">, id: number, name: string): string | null {
  const current = state.guides.find((g) => g.id === id);
  if (!current) return "There is no such guide";
  if (name === current.name) return null;
  if (name === "") return "The name cannot be empty";
  try {
    checkGuideName(name);
  } catch (err) {
    if (err instanceof PipelineError) return err.message;
    throw err;
  }
  if (state.guides.some((g) => g.id !== id && g.name === name)) return `Another guide is already named '${name}'`;
  if (state.sliders.some((x) => x.name === name)) return `A slider is already named '${name}'`;
  if (state.equations.some((e) => e.name === name)) return `An equation is already named '${name}'`;
  const vars = guideVariableNames(name);
  const slider = state.sliders.find((x) => vars.includes(x.name));
  if (slider) return `A slider is already named '${slider.name}', a variable this guide would supply`;
  const equation = state.equations.find((e) => vars.includes(e.name));
  if (equation) return `An equation is already named '${equation.name}', a variable this guide would supply`;
  return null;
}

/** Whether `points` is 3..256 [x, y] pairs of finite numbers within [-4, 4]. */
function validPoints(points: unknown): points is [number, number][] {
  const lim = PRESET_LIMITS.polygonCoordinate;
  return (
    Array.isArray(points) &&
    points.length >= 3 &&
    points.length <= PRESET_LIMITS.polygonPoints &&
    points.every((q) => Array.isArray(q) && q.length === 2 && q.every((c) => typeof c === "number" && Number.isFinite(c) && Math.abs(c) <= lim))
  );
}

/** Why `name` cannot be the name of polygon `id` (trimmed, 1 to 40 characters, unique), or null when it can, including its current name. Shown by the Polygons panel. */
export function validatePolygonName(state: Pick<EditorState, "polygons">, id: number, name: string): string | null {
  const current = state.polygons.find((p) => p.id === id);
  if (!current) return "There is no such polygon";
  const trimmed = name.trim();
  if (trimmed === current.name) return null;
  if (trimmed === "") return "The name cannot be empty";
  if (trimmed.length > PRESET_LIMITS.polygonNameLength) return `The name is too long (the limit is ${PRESET_LIMITS.polygonNameLength} characters)`;
  if (state.polygons.some((p) => p.id !== id && p.name === trimmed)) return `Another polygon is already named '${trimmed}'`;
  return null;
}

/** The scene as core's SceneSpec: blank formulas are omitted, everything is copied. Equations with a blank name or formula are skipped; an empty list is left out. */
export function toSceneSpec(state: Pick<EditorState, "background" | "layers"> & { equations?: EquationState[]; polygons?: PolygonState[]; guides?: GuideState[] }): SceneSpec {
  const equations = (state.equations ?? []).filter((e) => e.name.trim() !== "" && e.formula.trim() !== "").map((e) => ({ name: e.name, formula: e.formula }));
  const polygons = (state.polygons ?? []).filter((p) => p.name.trim() !== "").map((p) => ({ name: p.name, ...(p.path !== undefined ? { path: p.path } : { points: p.points.map(([x, y]): [number, number] => [x, y]) }), fillRule: p.fillRule }));
  const guides = (state.guides ?? []).filter((g) => g.name.trim() !== "").map((g) => ({ name: g.name, path: g.path }));
  return {
    background: { ...state.background },
    layers: state.layers.map((l) => ({
      shape: l.shape,
      ...(l.shape === "custom" && l.polygon !== undefined ? { polygon: l.polygon } : {}),
      ...(l.name !== undefined && l.name.trim() !== "" ? { name: l.name.trim() } : {}),
      ...(l.hidden === true ? { hidden: true } : {}),
      formulas: Object.fromEntries(Object.entries(l.formulas).filter(([, text]) => text.trim() !== "")),
    })),
    ...(equations.length > 0 ? { equations } : {}),
    ...(polygons.length > 0 ? { polygons } : {}),
    ...(guides.length > 0 ? { guides } : {}),
  };
}

/** Slider name to value for core's `sliders` option. Blank names are skipped; a later duplicate wins. */
export function toSliderValues(sliders: SliderState[]): Record<string, number> {
  // No prototype, so a slider named "__proto__" is a real entry and reaches core's reserved-name check.
  const out: Record<string, number> = Object.create(null);
  for (const s of sliders) if (s.name.trim() !== "") out[s.name] = s.value;
  return out;
}

export type ParseResult = { ok: true; scene: SceneLoad } | { ok: false; error: string };

/** Parse pasted scene JSON (`{ background?, layers }`). Light shape checks only; core validates the rest. */
export function parseSceneJson(text: string): ParseResult {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (err) {
    return { ok: false, error: `Not valid JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  if (data === null || typeof data !== "object" || Array.isArray(data)) {
    return { ok: false, error: "Scene must be an object with a 'layers' array" };
  }
  const obj = data as { background?: unknown; layers?: unknown; equations?: unknown; polygons?: unknown; guides?: unknown };
  if (!Array.isArray(obj.layers)) return { ok: false, error: "Scene must have a 'layers' array" };

  let background: Background = { ...DEFAULT_BACKGROUND };
  if (obj.background !== undefined) {
    const b = obj.background as Partial<Background> | null;
    const ok =
      b !== null && typeof b === "object" &&
      [b.hue, b.saturation, b.lightness].every((n) => typeof n === "number" && Number.isFinite(n));
    if (!ok) return { ok: false, error: "Background needs numeric hue, saturation and lightness" };
    background = { hue: b!.hue!, saturation: b!.saturation!, lightness: b!.lightness! };
  }

  const layers: SceneLoad["layers"] = [];
  for (let i = 0; i < obj.layers.length; i++) {
    const layer = obj.layers[i] as { shape?: unknown; polygon?: unknown; name?: unknown; hidden?: unknown; formulas?: unknown } | null;
    if (layer === null || typeof layer !== "object" || Array.isArray(layer)) {
      return { ok: false, error: `Layer ${i + 1} must be an object` };
    }
    if (typeof layer.shape !== "string") return { ok: false, error: `Layer ${i + 1}: shape must be text` };
    if (layer.name !== undefined && typeof layer.name !== "string") return { ok: false, error: `Layer ${i + 1}: name must be text` };
    if (layer.polygon !== undefined && typeof layer.polygon !== "string") return { ok: false, error: `Layer ${i + 1}: polygon must be text` };
    if (layer.hidden !== undefined && typeof layer.hidden !== "boolean") return { ok: false, error: `Layer ${i + 1}: hidden must be true or false` };
    // No prototype, so a "__proto__" key is a real entry that core can reject, not a silently ignored assignment.
    const formulas: Record<string, string> = Object.create(null);
    if (layer.formulas !== undefined) {
      if (layer.formulas === null || typeof layer.formulas !== "object" || Array.isArray(layer.formulas)) {
        return { ok: false, error: `Layer ${i + 1}: formulas must be an object of property name to text` };
      }
      for (const [name, value] of Object.entries(layer.formulas)) {
        if (typeof value !== "string") return { ok: false, error: `Layer ${i + 1}: the formula for ${name} must be text` };
        formulas[name] = value;
      }
    }
    layers.push({ shape: layer.shape, ...(layer.polygon !== undefined ? { polygon: layer.polygon } : {}), ...(layer.name !== undefined ? { name: layer.name } : {}), ...(layer.hidden === true ? { hidden: true } : {}), formulas });
  }

  let equations: { name: string; formula: string }[] | undefined;
  if (obj.equations !== undefined) {
    if (!Array.isArray(obj.equations)) return { ok: false, error: "Scene 'equations' must be a list of { name, formula }" };
    equations = [];
    for (let i = 0; i < obj.equations.length; i++) {
      const eq = obj.equations[i] as { name?: unknown; formula?: unknown } | null;
      if (eq === null || typeof eq !== "object" || Array.isArray(eq)) return { ok: false, error: `Equation ${i + 1} must be an object` };
      if (typeof eq.name !== "string") return { ok: false, error: `Equation ${i + 1}: name must be text` };
      if (typeof eq.formula !== "string") return { ok: false, error: `Equation ${i + 1}: formula must be text` };
      equations.push({ name: eq.name, formula: eq.formula });
    }
  }
  let polygons: NonNullable<SceneLoad["polygons"]> | undefined;
  if (obj.polygons !== undefined) {
    if (!Array.isArray(obj.polygons)) return { ok: false, error: "Scene 'polygons' must be a list of { name, points }" };
    polygons = [];
    for (let i = 0; i < obj.polygons.length; i++) {
      const poly = obj.polygons[i] as { name?: unknown; points?: unknown; path?: unknown; fillRule?: unknown } | null;
      if (poly === null || typeof poly !== "object" || Array.isArray(poly)) return { ok: false, error: `Polygon ${i + 1} must be an object` };
      if (typeof poly.name !== "string") return { ok: false, error: `Polygon ${i + 1}: name must be text` };
      if (poly.path !== undefined && poly.points !== undefined) return { ok: false, error: `Polygon ${i + 1}: give either points or a path, not both` };
      if (poly.path !== undefined) {
        if (typeof poly.path !== "string") return { ok: false, error: `Polygon ${i + 1}: path must be text` };
        const flat = pathToPoints(poly.path, PRESET_LIMITS.polygonPoints);
        if (!flat.ok) return { ok: false, error: `Polygon ${i + 1}: path: ${flat.message}` };
      } else if (!Array.isArray(poly.points)) return { ok: false, error: `Polygon ${i + 1}: points must be a list of [x, y] pairs` };
      const points: [number, number][] = [];
      for (let j = 0; j < (Array.isArray(poly.points) ? poly.points.length : 0); j++) {
        const q = (poly.points as unknown[])[j];
        if (!Array.isArray(q) || q.length !== 2 || typeof q[0] !== "number" || typeof q[1] !== "number") {
          return { ok: false, error: `Polygon ${i + 1}: point ${j + 1} must be a pair of numbers [x, y]` };
        }
        points.push([q[0], q[1]]);
      }
      if (poly.fillRule !== undefined && poly.fillRule !== "nonzero" && poly.fillRule !== "evenodd") {
        return { ok: false, error: `Polygon ${i + 1}: fillRule must be "nonzero" or "evenodd"` };
      }
      polygons.push({ name: poly.name, ...(poly.path !== undefined ? { path: poly.path as string } : { points }), ...(poly.fillRule !== undefined ? { fillRule: poly.fillRule } : {}) });
    }
  }
  let guides: { name: string; path: string }[] | undefined;
  if (obj.guides !== undefined) {
    if (!Array.isArray(obj.guides)) return { ok: false, error: "Scene 'guides' must be a list of { name, path }" };
    guides = [];
    for (let i = 0; i < obj.guides.length; i++) {
      const g = obj.guides[i] as { name?: unknown; path?: unknown } | null;
      if (g === null || typeof g !== "object" || Array.isArray(g)) return { ok: false, error: `Guide ${i + 1} must be an object` };
      if (typeof g.name !== "string") return { ok: false, error: `Guide ${i + 1}: name must be text` };
      if (typeof g.path !== "string") return { ok: false, error: `Guide ${i + 1}: path must be text` };
      const flat = parseGuidePath(g.path);
      if (!flat.ok) return { ok: false, error: `Guide ${i + 1}: path: ${flat.message}` };
      guides.push({ name: g.name, path: g.path });
    }
  }
  return { ok: true, scene: { background, layers, ...(equations ? { equations } : {}), ...(polygons ? { polygons } : {}), ...(guides ? { guides } : {}) } };
}
