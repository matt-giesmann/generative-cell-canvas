import { listProperties, listShapes, parseGuidePath, PRESET_LIMITS, type FillRule } from "@gcc/core";
import { BRIDGE_LIMITS, type Edit } from "@gcc/bridge";
import { pathToPoints } from "@gcc/core";
import { validateEquationName, validateGuideName, validatePolygonName, type EditorState, type EquationState, type GuideState, type LayerState, type PolygonState, type SliderState, type StepAction } from "./editorState";
import { toPreset } from "./toPreset";
import { cellLayerRefusal, parseDim } from "../evaluate";

/**
 * Applying an agent's batch of edit operations to the editor state (Phase 5c-2). Pure, atomic and stricter
 * than the UI: where the UI clamps or silently ignores (a grid side over 10,000, an invalid slider range, a 33rd layer),
 * the agent is refused with a message, because a silent fix would make what the agent sees disagree with what it
 * asked for. Operations are validated in order against the working state, the first invalid one stops the batch
 * (one error per batch, with its 0-based index), and the result must still pass `toPreset` (core's `parsePreset`),
 * so autosave and export can never reject what an agent produced. Formula text that does not compile is NOT
 * refused (like the user typing): the evaluator reports it.
 *
 * `step` is the editor's own reducer step, passed in so that this module needs only types from editorState.ts
 * (no import cycle) and the agent runs the same reducer code as the UI for the fields it shares.
 */
export type ApplyEditsResult =
  | { ok: true; state: EditorState; warnings: string[]; applied: number }
  | { ok: false; errors: { index: number; message: string }[] };

type Step = (state: EditorState, action: StepAction) => EditorState;

class Refusal extends Error {}
const refuse = (message: string): never => {
  throw new Refusal(message);
};

const propertyNames = () => listProperties().map((p) => p.name);
const shapeNames = () => listShapes().map((s) => s.name);
const count = (n: number, what: string) => (n === 0 ? `no ${what}s` : `${n} ${what}${n === 1 ? "" : "s"}`);

function checkLayer(s: EditorState, layer: number): void {
  if (!s.layers[layer]) {
    refuse(`layer ${layer} does not exist; the scene has ${count(s.layers.length, "layer")}${s.layers.length ? ` (0 to ${s.layers.length - 1})` : ""}`);
  }
}
function checkProperty(name: string): void {
  if (!propertyNames().includes(name)) refuse(`unknown property '${name}'; the properties are: ${propertyNames().join(", ")}`);
}
function checkShape(name: string): void {
  if (!shapeNames().includes(name)) refuse(`unknown shape '${name}'; the shapes are: ${shapeNames().join(", ")}`);
}
function checkFormula(text: string): void {
  if (text.length > PRESET_LIMITS.formulaLength) refuse(`the formula is longer than ${PRESET_LIMITS.formulaLength} characters`);
}
/** The name as stored: trimmed. Over the limit is refused (the UI's field caps it; the agent gets told). */
function checkedLayerName(name: string): string {
  const trimmed = name.trim();
  if (trimmed.length > PRESET_LIMITS.layerNameLength) refuse(`the layer name is longer than ${PRESET_LIMITS.layerNameLength} characters`);
  return trimmed;
}
function checkSide(label: "cols" | "rows", n: number): void {
  const max = BRIDGE_LIMITS.maxGridSide;
  if (!Number.isInteger(n) || n < 1 || n > max) refuse(`${label} must be a whole number from 1 to ${max}, not ${n}`);
}
function findSlider(s: EditorState, name: string): SliderState {
  const found = s.sliders.find((x) => x.name === name);
  if (!found) refuse(`no slider named '${name}'; ${s.sliders.length ? `the sliders are: ${s.sliders.map((x) => x.name).join(", ")}` : "the scene has no sliders"}`);
  return found as SliderState;
}
function checkSliderFields(name: string, f: { value: number; min: number; max: number; step: number }): void {
  if (!(f.min < f.max)) refuse(`slider '${name}': min (${f.min}) must be less than max (${f.max})`);
  if (!(f.step > 0)) refuse(`slider '${name}': step (${f.step}) must be greater than 0`);
  if (f.value < f.min || f.value > f.max) refuse(`slider '${name}': value (${f.value}) must be between min (${f.min}) and max (${f.max})`);
}

function findEquation(s: EditorState, name: string): EquationState {
  const found = s.equations.find((x) => x.name === name);
  if (!found) refuse(`no equation named '${name}'; ${s.equations.length ? `the equations are: ${s.equations.map((x) => x.name).join(", ")}` : "the scene has no equations"}`);
  return found as EquationState;
}
/** The reasons come from the web's own rule (`validateEquationName`), so the agent and the panel never disagree. */
function checkEquationName(s: EditorState, id: number, name: string): void {
  const why = validateEquationName(s, id, name);
  if (why !== null) refuse(why);
}

function findPolygon(s: EditorState, name: string): PolygonState {
  const found = s.polygons.find((x) => x.name === name);
  if (!found) refuse(`no polygon named '${name}'; ${s.polygons.length ? `the polygons are: ${s.polygons.map((x) => x.name).join(", ")}` : "the scene has no polygons"}`);
  return found as PolygonState;
}
/** The reasons come from the web's own rule (`validatePolygonName`), so the agent and the panel never disagree. */
function checkPolygonName(s: EditorState, id: number, name: string): void {
  const why = validatePolygonName(s, id, name);
  if (why !== null) refuse(why);
}
/** The schema checks that these are pairs of numbers and how many; this repeats the count and checks the range, naming the point (1-based, as a person counts). */
function checkPoints(points: readonly (readonly number[])[]): [number, number][] {
  const max = PRESET_LIMITS.polygonPoints;
  if (points.length < 3 || points.length > max) refuse(`a polygon needs 3 to ${max} points, not ${points.length}`);
  const lim = PRESET_LIMITS.polygonCoordinate;
  points.forEach((q, i) => {
    if (q.length !== 2 || !q.every((c) => typeof c === "number" && Number.isFinite(c))) refuse(`point ${i + 1} is not a pair of finite numbers`);
    if (q.some((c) => Math.abs(c) > lim)) refuse(`point ${i + 1} is outside the allowed range: [${q.join(", ")}] (each coordinate must be within -${lim} to ${lim})`);
  });
  return points.map(([x, y]): [number, number] => [x, y]);
}
/** The path as the editor stores it, or a refusal that says what is wrong and where. */
function checkPath(path: string): string {
  const r = pathToPoints(path, PRESET_LIMITS.polygonPoints);
  if (!r.ok) refuse(`bad path: ${r.message}`);
  return path;
}
function findGuide(s: EditorState, name: string): GuideState {
  const found = s.guides.find((x) => x.name === name);
  if (!found) refuse(`no guide named '${name}'; ${s.guides.length ? `the guides are: ${s.guides.map((x) => x.name).join(", ")}` : "the scene has no guides"}`);
  return found as GuideState;
}
/** The reasons come from the web's own rule (`validateGuideName`), so the agent and the panel never disagree. */
function checkGuideName(s: EditorState, id: number, name: string): void {
  const why = validateGuideName(s, id, name);
  if (why !== null) refuse(why);
}
/** The path as the editor stores it, or a refusal that says what is wrong and where. */
function checkGuidePath(path: string): string {
  const r = parseGuidePath(path);
  if (!r.ok) refuse(`bad path: ${r.message}`);
  return path;
}
const polygonList = (s: EditorState) => (s.polygons.length ? `the polygons are: ${s.polygons.map((x) => x.name).join(", ")}` : "the scene has no polygons");
const layerList = (indices: number[]) => (indices.length === 1 ? `layer ${indices[0]}` : `layers ${indices.slice(0, -1).join(", ")} and ${indices[indices.length - 1]}`);

const sameLayers = (a: LayerState[], b: LayerState[]) =>
  a.length === b.length &&
  a.every((l, i) => {
    const m = b[i];
    // Blank formulas count as absent, as in toSceneSpec.
    const live = (f: Record<string, string>) => Object.keys(f).filter((k) => f[k].trim() !== "");
    const ka = live(l.formulas);
    return l.id === m.id && l.shape === m.shape && l.polygon === m.polygon && (l.hidden === true) === (m.hidden === true) && (l.name ?? "").trim() === (m.name ?? "").trim() && ka.length === live(m.formulas).length && ka.every((k) => l.formulas[k] === m.formulas[k]);
  });
const sameSliders = (a: SliderState[], b: SliderState[]) =>
  a.length === b.length && a.every((x, i) => (Object.keys(x) as (keyof SliderState)[]).every((k) => x[k] === b[i][k]));
const sameEquations = (a: EquationState[], b: EquationState[]) =>
  a.length === b.length && a.every((x, i) => x.id === b[i].id && x.name === b[i].name && x.formula === b[i].formula);
const sameGuides = (a: GuideState[], b: GuideState[]) => a.length === b.length && a.every((x, i) => x.id === b[i].id && x.name === b[i].name && x.path === b[i].path);
const sameSegment = (a: [number, number][], b: [number, number][]) => a.length === b.length && a.every((p, i) => p[0] === b[i][0] && p[1] === b[i][1]);
const samePolygons = (a: PolygonState[], b: PolygonState[]) =>
  a.length === b.length && a.every((x, i) => x.id === b[i].id && x.name === b[i].name && x.fillRule === b[i].fillRule && x.path === b[i].path && sameSegment(x.points, b[i].points));
function sameContent(a: EditorState, b: EditorState): boolean {
  return (
    a.gridKind === b.gridKind && a.colsText === b.colsText && a.rowsText === b.rowsText && a.seed === b.seed &&
    a.background.hue === b.background.hue && a.background.saturation === b.background.saturation && a.background.lightness === b.background.lightness &&
    sameLayers(a.layers, b.layers) && sameSliders(a.sliders, b.sliders) && sameEquations(a.equations, b.equations) && samePolygons(a.polygons, b.polygons) && sameGuides(a.guides, b.guides)
  );
}

/** One operation on the working state. Throws `Refusal`. Pushes warnings. */
function applyOne(s: EditorState, edit: Edit, step: Step, warnings: string[]): EditorState {
  switch (edit.op) {
    case "setFormula":
      checkLayer(s, edit.layer);
      checkProperty(edit.property);
      checkFormula(edit.formula);
      return step(s, { type: "setFormula", index: edit.layer, property: edit.property, text: edit.formula });
    case "setShape":
      checkLayer(s, edit.layer);
      checkShape(edit.shape);
      if (edit.shape === "custom") {
        if (edit.polygon === undefined) {
          return refuse(`shape custom needs a polygon: ${s.polygons.length ? `give the polygon name (${polygonList(s)})` : "add one with addPolygon first (the scene has no polygons)"}`);
        }
        findPolygon(s, edit.polygon);
        return step(s, { type: "setLayerPolygon", index: edit.layer, polygon: edit.polygon });
      }
      if (edit.polygon !== undefined) refuse(`polygon only applies to the shape custom, not ${edit.shape}`);
      return step(s, { type: "setShape", index: edit.layer, shape: edit.shape });
    case "setLayerName":
      checkLayer(s, edit.layer);
      return step(s, { type: "setLayerName", index: edit.layer, name: checkedLayerName(edit.name) });
    case "setLayerHidden":
      checkLayer(s, edit.layer);
      return step(s, { type: "setLayerHidden", index: edit.layer, hidden: edit.hidden });
    case "addLayer": {
      if (s.layers.length >= PRESET_LIMITS.layers) {
        refuse(`the scene already has the most layers allowed (at most ${PRESET_LIMITS.layers} layers)`);
      }
      const at = edit.at ?? s.layers.length;
      if (at > s.layers.length) refuse(`cannot insert at ${at}; the scene has ${count(s.layers.length, "layer")} (use 0 to ${s.layers.length})`);
      const shape = edit.shape ?? "polygon";
      checkShape(shape);
      if (shape === "custom") refuse("a custom layer needs a polygon: add the layer with another shape, then use setShape with shape custom and a polygon");
      const formulas: Record<string, string> = {};
      for (const [property, text] of Object.entries(edit.formulas ?? {})) {
        checkProperty(property);
        checkFormula(text);
        formulas[property] = text;
      }
      const layerName = checkedLayerName(edit.name ?? "");
      const layers = [...s.layers];
      layers.splice(at, 0, { id: s.nextId, shape, ...(layerName !== "" ? { name: layerName } : {}), formulas });
      // The user's tab stays on the same layer; it only shifts when the new layer goes in front of it.
      const selected = s.layers.length > 0 && at <= s.selected ? s.selected + 1 : s.selected;
      return { ...s, layers, selected, nextId: s.nextId + 1 };
    }
    case "removeLayer":
      checkLayer(s, edit.layer);
      return step(s, { type: "removeLayer", index: edit.layer });
    case "moveLayer": {
      checkLayer(s, edit.layer);
      if (edit.to >= s.layers.length) refuse(`cannot move to ${edit.to}; the scene has ${count(s.layers.length, "layer")} (0 to ${s.layers.length - 1})`);
      let next = s;
      let at = edit.layer;
      // Adjacent swaps through the UI's own action, so the selected layer follows its layer as it does for the user.
      while (at !== edit.to) {
        const delta = edit.to > at ? 1 : -1;
        next = step(next, { type: "moveLayer", index: at, delta });
        at += delta;
      }
      return next;
    }
    case "addSlider": {
      if (s.sliders.length >= PRESET_LIMITS.sliders) {
        refuse(`the scene already has the most sliders allowed (at most ${PRESET_LIMITS.sliders} sliders)`);
      }
      if (s.sliders.some((x) => x.name === edit.name)) refuse(`a slider named '${edit.name}' already exists`);
      const min = edit.min ?? 0;
      const max = edit.max ?? 1;
      const step_ = edit.step ?? 0.01;
      let value = edit.value ?? 0.5;
      if (edit.value === undefined && min < max && (value < min || value > max)) {
        const moved = Math.min(max, Math.max(min, value));
        warnings.push(`slider '${edit.name}': the value ${value} is outside ${min} to ${max}, so it starts at ${moved}`);
        value = moved;
      }
      checkSliderFields(edit.name, { value, min, max, step: step_ });
      return { ...s, sliders: [...s.sliders, { id: s.nextId, name: edit.name, value, min, max, step: step_ }], nextId: s.nextId + 1 };
    }
    case "setSlider": {
      const old = findSlider(s, edit.name);
      const name = edit.newName ?? old.name;
      if (name !== old.name && s.sliders.some((x) => x.name === name)) refuse(`a slider named '${name}' already exists`);
      const min = edit.min ?? old.min;
      const max = edit.max ?? old.max;
      const stepSize = edit.step ?? old.step;
      let value = edit.value ?? old.value;
      if (edit.value === undefined && min < max && (value < min || value > max)) {
        const moved = Math.min(max, Math.max(min, value));
        warnings.push(`slider '${old.name}': the value ${value} is outside ${min} to ${max}, so it was moved to ${moved}`);
        value = moved;
      }
      checkSliderFields(old.name, { value, min, max, step: stepSize });
      return step(s, { type: "updateSlider", id: old.id, patch: { name, value, min, max, step: stepSize } });
    }
    case "removeSlider":
      return step(s, { type: "removeSlider", id: findSlider(s, edit.name).id });
    case "addEquation": {
      if (s.equations.length >= PRESET_LIMITS.equations) {
        refuse(`the scene already has the most equations allowed (at most ${PRESET_LIMITS.equations} equations)`);
      }
      checkFormula(edit.formula);
      // The name is checked as the panel would check a rename of a new, still unnamed equation.
      checkEquationName({ ...s, equations: [...s.equations, { id: s.nextId, name: "", formula: "" }] }, s.nextId, edit.name);
      const added = step(s, { type: "addEquation" });
      return step(added, { type: "updateEquation", id: s.nextId, patch: { name: edit.name, formula: edit.formula } });
    }
    case "setEquation": {
      const old = findEquation(s, edit.name);
      if (edit.formula !== undefined) checkFormula(edit.formula);
      let next = s;
      if (edit.newName !== undefined) {
        checkEquationName(s, old.id, edit.newName);
        // The web's rename: it rewrites the uses in layer formulas and in the other equations.
        next = step(next, { type: "renameEquation", id: old.id, name: edit.newName });
      }
      return edit.formula === undefined ? next : step(next, { type: "updateEquation", id: old.id, patch: { formula: edit.formula } });
    }
    case "removeEquation":
      return step(s, { type: "removeEquation", id: findEquation(s, edit.name).id });
    case "addPolygon": {
      if (s.polygons.length >= PRESET_LIMITS.polygons) {
        refuse(`the scene already has the most polygons allowed (at most ${PRESET_LIMITS.polygons} polygons)`);
      }
      // The name is checked as the panel would check a rename of a new polygon; its placeholder name starts with a space, which a trimmed name never does.
      checkPolygonName({ ...s, polygons: [...s.polygons, { id: s.nextId, name: " new", points: [], fillRule: "nonzero" }] }, s.nextId, edit.name);
      if (edit.points !== undefined && edit.path !== undefined) refuse("give either points or a path, not both");
      if (edit.points === undefined && edit.path === undefined) refuse("give points or a path");
      const points = edit.points !== undefined ? checkPoints(edit.points) : undefined;
      const path = edit.path !== undefined ? checkPath(edit.path) : undefined;
      let next = step(s, { type: "addPolygon" });
      next = step(next, { type: "updatePolygon", id: s.nextId, patch: { name: edit.name.trim(), ...(edit.fillRule !== undefined ? { fillRule: edit.fillRule as FillRule } : {}) } });
      return path !== undefined ? step(next, { type: "setPolygonPath", id: s.nextId, path }) : step(next, { type: "setPolygonPoints", id: s.nextId, points: points! });
    }
    case "setPolygon": {
      const old = findPolygon(s, edit.name);
      if (edit.points !== undefined && edit.path !== undefined) refuse("give either points or a path, not both");
      const points = edit.points !== undefined ? checkPoints(edit.points) : undefined;
      const path = edit.path !== undefined ? checkPath(edit.path) : undefined;
      let next = s;
      if (edit.newName !== undefined) {
        checkPolygonName(s, old.id, edit.newName);
        // The web's rename: it rewrites the layers that draw the polygon.
        next = step(next, { type: "renamePolygon", id: old.id, name: edit.newName });
      }
      if (points !== undefined) next = step(next, { type: "setPolygonPoints", id: old.id, points });
      if (path !== undefined) next = step(next, { type: "setPolygonPath", id: old.id, path });
      if (edit.fillRule !== undefined) next = step(next, { type: "updatePolygon", id: old.id, patch: { fillRule: edit.fillRule as FillRule } });
      return next;
    }
    case "removePolygon": {
      const old = findPolygon(s, edit.name);
      const users = s.layers.flatMap((l, i) => (l.shape === "custom" && l.polygon === old.name ? [i] : []));
      if (users.length > 0) refuse(`polygon '${old.name}' is used by ${layerList(users)}; change ${users.length === 1 ? "its" : "their"} shape first`);
      return step(s, { type: "removePolygon", id: old.id });
    }
    case "addGuide": {
      if (s.guides.length >= PRESET_LIMITS.guides) {
        refuse(`the scene already has the most guides allowed (at most ${PRESET_LIMITS.guides} guides)`);
      }
      // The name is checked as the panel would check a rename of a new, still unnamed guide.
      checkGuideName({ ...s, guides: [...s.guides, { id: s.nextId, name: "", path: "" }] }, s.nextId, edit.name);
      const path = checkGuidePath(edit.path);
      // Added directly: the panel's add gives the guide a default name, and renaming that would rewrite formulas that read it.
      return { ...s, guides: [...s.guides, { id: s.nextId, name: edit.name, path }], nextId: s.nextId + 1 };
    }
    case "setGuide": {
      const old = findGuide(s, edit.name);
      const path = edit.path !== undefined ? checkGuidePath(edit.path) : undefined;
      let next = s;
      if (edit.newName !== undefined) {
        checkGuideName(s, old.id, edit.newName);
        // The web's rename: it rewrites the uses of name_d, name_t and name_a in layer formulas and equations.
        next = step(next, { type: "renameGuide", id: old.id, name: edit.newName });
      }
      return path !== undefined ? step(next, { type: "setGuidePath", id: old.id, path }) : next;
    }
    case "removeGuide":
      return step(s, { type: "removeGuide", id: findGuide(s, edit.name).id });
    case "setGrid": {
      let next = s;
      if (edit.kind !== undefined) next = step(next, { type: "setGridKind", kind: edit.kind });
      if (edit.cols !== undefined) {
        checkSide("cols", edit.cols);
        next = step(next, { type: "setCols", text: String(edit.cols) });
      }
      if (edit.rows !== undefined) {
        checkSide("rows", edit.rows);
        next = step(next, { type: "setRows", text: String(edit.rows) });
      }
      return next;
    }
    case "setSeed":
      if (!Number.isInteger(edit.seed) || edit.seed < BRIDGE_LIMITS.minSeed || edit.seed > BRIDGE_LIMITS.maxSeed) {
        refuse(`seed must be a whole number from ${BRIDGE_LIMITS.minSeed} to ${BRIDGE_LIMITS.maxSeed}`);
      }
      return step(s, { type: "setSeed", seed: edit.seed });
    case "setBackground": {
      const patch: Partial<EditorState["background"]> = {};
      for (const key of ["hue", "saturation", "lightness"] as const) {
        const v = edit[key];
        if (v === undefined) continue;
        if (!Number.isFinite(v)) refuse(`${key} must be a finite number`);
        patch[key] = v;
      }
      return step(s, { type: "setBackground", patch });
    }
  }
}

export function applyEdits(state: EditorState, edits: readonly Edit[], step: Step): ApplyEditsResult {
  const warnings: string[] = [];
  let working = state;
  let lastSliderOp = -1;
  let lastEquationOp = -1;
  let lastPolygonOp = -1;
  let lastGuideOp = -1;
  for (let i = 0; i < edits.length; i++) {
    try {
      working = applyOne(working, edits[i], step, warnings);
    } catch (err) {
      if (err instanceof Refusal) return { ok: false, errors: [{ index: i, message: err.message }] };
      throw err;
    }
    if (edits[i].op.endsWith("Slider")) lastSliderOp = i;
    if (edits[i].op.endsWith("Equation")) lastEquationOp = i;
    if (edits[i].op.endsWith("Polygon")) lastPolygonOp = i;
    if (edits[i].op.endsWith("Guide")) lastGuideOp = i;
  }
  // The ceiling is checked on the finished batch, not per operation, so a batch may pass through a big intermediate
  // state (raise the grid, then remove layers). The error points at the last operation that could have caused it.
  const cols = parseDim(working.colsText);
  const rows = parseDim(working.rowsText);
  const tooMuch = cols && rows ? cellLayerRefusal(cols.value, rows.value, working.layers.length) : null;
  if (tooMuch) {
    const cause = edits.map((e) => e.op).reduce((last, op, i) => (op === "setGrid" || op === "addLayer" ? i : last), edits.length - 1);
    return { ok: false, errors: [{ index: cause, message: tooMuch }] };
  }
  // The net: whatever the pre-checks missed, the result must be a scene core accepts.
  const preset = toPreset(working);
  if (!preset.ok) {
    return { ok: false, errors: preset.errors.map((message) => ({ index: Math.max(/equation/i.test(message) ? lastEquationOp : -1, /slider/i.test(message) ? lastSliderOp : -1, /polygon/i.test(message) ? lastPolygonOp : -1, /guide/i.test(message) ? lastGuideOp : -1), message })) };
  }
  if (sameContent(state, working)) {
    return { ok: true, state, warnings: [...warnings, "The edits changed nothing: the scene already had these values."], applied: edits.length };
  }
  return { ok: true, state: working, warnings, applied: edits.length };
}
