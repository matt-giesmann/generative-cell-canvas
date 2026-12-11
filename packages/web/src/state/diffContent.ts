import type { Content, EquationState, GuideState, LayerState, PolygonState, SliderState } from "./editorState";

/** One line of the change log: a field and its before/after as display text (both empty for add, remove and move). */
export interface Change {
  label: string;
  before: string;
  after: string;
}

const MAX_CHANGES = 8;
const note = (label: string): Change => ({ label, before: "", after: "" });
const shown = (text: string) => (text.trim() === "" ? "(none)" : text);

const hasName = (l: LayerState) => (l.name ?? "").trim() !== "";
/** `Layer 2` or, when the layer has a name, `Layer 2 "Eyes"`. */
const layerLabel = (l: LayerState, i: number) => (hasName(l) ? `Layer ${i + 1} "${l.name!.trim()}"` : `Layer ${i + 1}`);

function layerChanges(prev: LayerState[], next: LayerState[], replaced: boolean, renames: Map<string, string>): Change[] {
  if (replaced) return [];
  const out: Change[] = [];
  const prevIds = new Set(prev.map((l) => l.id));
  const nextIds = new Set(next.map((l) => l.id));
  prev.forEach((l, i) => {
    if (!nextIds.has(l.id)) out.push(note(`Layer ${i + 1} removed`));
  });
  next.forEach((l, i) => {
    if (!prevIds.has(l.id)) out.push(note(`Layer ${i + 1} added`));
  });
  const commonPrev = prev.filter((l) => nextIds.has(l.id)).map((l) => l.id);
  const commonNext = next.filter((l) => prevIds.has(l.id)).map((l) => l.id);
  if (commonPrev.some((id, i) => id !== commonNext[i])) out.push(note("Layers reordered"));
  const before = new Map(prev.map((l) => [l.id, l]));
  next.forEach((l, i) => {
    const old = before.get(l.id);
    if (!old || old === l) return;
    const label = layerLabel(l, i);
    if ((old.name ?? "").trim() !== (l.name ?? "").trim()) {
      out.push({ label: `Layer ${i + 1} name`, before: shown(old.name ?? ""), after: shown(l.name ?? "") });
    }
    if ((old.hidden === true) !== (l.hidden === true)) out.push({ label: `${label} · hidden`, before: old.hidden === true ? "yes" : "no", after: l.hidden === true ? "yes" : "no" });
    if (old.shape !== l.shape) out.push({ label: `${label} · shape`, before: old.shape, after: l.shape });
    if (old.polygon !== l.polygon && (old.shape === "custom" || l.shape === "custom") && !(old.polygon !== undefined && renames.get(old.polygon) === l.polygon)) {
      out.push({ label: `${label} · polygon`, before: old.polygon ?? "(none)", after: l.polygon ?? "(none)" });
    }
    for (const prop of new Set([...Object.keys(old.formulas), ...Object.keys(l.formulas)])) {
      const a = old.formulas[prop] ?? "";
      const b = l.formulas[prop] ?? "";
      if (a === b || (a.trim() === "" && b.trim() === "")) continue;
      out.push({ label: `${label} · ${prop}`, before: shown(a), after: shown(b) });
    }
  });
  return out;
}

function sliderChanges(prev: SliderState[], next: SliderState[]): Change[] {
  const out: Change[] = [];
  // Pair by id first (so a rename is a rename), then by name (a preset reload gives every slider a new id).
  const pairs: [SliderState, SliderState][] = [];
  const usedPrev = new Set<SliderState>();
  const unmatchedNext: SliderState[] = [];
  for (const n of next) {
    const p = prev.find((s) => s.id === n.id);
    if (p) {
      pairs.push([p, n]);
      usedPrev.add(p);
    } else unmatchedNext.push(n);
  }
  const added: SliderState[] = [];
  for (const n of unmatchedNext) {
    const p = prev.find((s) => !usedPrev.has(s) && s.name === n.name);
    if (p) {
      pairs.push([p, n]);
      usedPrev.add(p);
    } else added.push(n);
  }
  for (const p of prev) if (!usedPrev.has(p)) out.push(note(`Slider ${p.name} removed`));
  for (const n of added) out.push(note(`Slider ${n.name} added`));
  for (const [p, n] of pairs) {
    if (p === n) continue;
    if (p.name !== n.name) out.push({ label: `Slider ${p.name} -> ${n.name}`, before: p.name, after: n.name });
    const label = `Slider ${n.name}`;
    if (p.value !== n.value) out.push({ label, before: String(p.value), after: String(n.value) });
    for (const k of ["min", "max", "step"] as const) {
      if (p[k] !== n[k]) out.push({ label: `${label} ${k}`, before: String(p[k]), after: String(n[k]) });
    }
  }
  return out;
}

function equationChanges(prev: EquationState[], next: EquationState[]): Change[] {
  const out: Change[] = [];
  const shownName = (e: EquationState) => (e.name.trim() === "" ? "(unnamed)" : e.name);
  // Pair by id first (so a rename is a rename), then by name (a preset reload gives every equation a new id).
  const pairs: [EquationState, EquationState][] = [];
  const usedPrev = new Set<EquationState>();
  const added: EquationState[] = [];
  const unmatched: EquationState[] = [];
  for (const n of next) {
    const p = prev.find((e) => e.id === n.id);
    if (p) {
      pairs.push([p, n]);
      usedPrev.add(p);
    } else unmatched.push(n);
  }
  for (const n of unmatched) {
    const p = prev.find((e) => !usedPrev.has(e) && e.name === n.name);
    if (p) {
      pairs.push([p, n]);
      usedPrev.add(p);
    } else added.push(n);
  }
  for (const p of prev) if (!usedPrev.has(p)) out.push(note(`Equation ${shownName(p)} removed`));
  for (const n of added) out.push(note(`Equation ${shownName(n)} added`));
  for (const [p, n] of pairs) {
    if (p === n) continue;
    if (p.name !== n.name) out.push({ label: `Equation ${shownName(p)} -> ${shownName(n)}`, before: p.name, after: n.name });
    if (p.formula !== n.formula && !(p.formula.trim() === "" && n.formula.trim() === "")) {
      out.push({ label: `Equation ${shownName(n)}`, before: shown(p.formula), after: shown(n.formula) });
    }
  }
  return out;
}

/** Pairs polygons by id first (so a rename is a rename), then by name (a preset reload gives every polygon a new id). */
function pairPolygons(prev: PolygonState[], next: PolygonState[]) {
  const pairs: [PolygonState, PolygonState][] = [];
  const usedPrev = new Set<PolygonState>();
  const added: PolygonState[] = [];
  const unmatched: PolygonState[] = [];
  for (const n of next) {
    const p = prev.find((e) => e.id === n.id);
    if (p) {
      pairs.push([p, n]);
      usedPrev.add(p);
    } else unmatched.push(n);
  }
  for (const n of unmatched) {
    const p = prev.find((e) => !usedPrev.has(e) && e.name === n.name);
    if (p) {
      pairs.push([p, n]);
      usedPrev.add(p);
    } else added.push(n);
  }
  return { pairs, added, removed: prev.filter((p) => !usedPrev.has(p)) };
}

function polygonChanges(paired: ReturnType<typeof pairPolygons>): Change[] {
  const out: Change[] = [];
  const shownName = (p: PolygonState) => (p.name.trim() === "" ? "(unnamed)" : p.name);
  for (const p of paired.removed) out.push(note(`Polygon ${shownName(p)} removed`));
  for (const n of paired.added) out.push(note(`Polygon ${shownName(n)} added`));
  for (const [p, n] of paired.pairs) {
    if (p === n) continue;
    if (p.name !== n.name) out.push({ label: `Polygon ${shownName(p)} -> ${shownName(n)}`, before: p.name, after: n.name });
    const label = `Polygon ${shownName(n)}`;
    if (p.path !== n.path) {
      if (p.path === undefined) out.push(note(`${label}: now a path`));
      else if (n.path === undefined) out.push(note(`${label}: now points`));
      else out.push(note(`${label}: path changed`));
    } else if (p.path === undefined && p.points.length !== n.points.length) out.push(note(`${label}: points changed (${p.points.length} -> ${n.points.length})`));
    else if (p.path === undefined && p.points.some(([x, y], i) => x !== n.points[i][0] || y !== n.points[i][1])) out.push(note(`${label}: points edited`));
    if (p.fillRule !== n.fillRule) out.push(note(`${label}: fill rule ${p.fillRule} -> ${n.fillRule}`));
  }
  return out;
}

/** Pairs guides by id first (so a rename is a rename), then by name (a preset reload gives every guide a new id). */
function guideChanges(prev: GuideState[], next: GuideState[]): Change[] {
  const out: Change[] = [];
  const pairs: [GuideState, GuideState][] = [];
  const usedPrev = new Set<GuideState>();
  const added: GuideState[] = [];
  const unmatched: GuideState[] = [];
  for (const n of next) {
    const p = prev.find((e) => e.id === n.id);
    if (p) {
      pairs.push([p, n]);
      usedPrev.add(p);
    } else unmatched.push(n);
  }
  for (const n of unmatched) {
    const p = prev.find((e) => !usedPrev.has(e) && e.name === n.name);
    if (p) {
      pairs.push([p, n]);
      usedPrev.add(p);
    } else added.push(n);
  }
  const shownName = (g: GuideState) => (g.name.trim() === "" ? "(unnamed)" : g.name);
  for (const p of prev) if (!usedPrev.has(p)) out.push(note(`Guide ${shownName(p)} removed`));
  for (const n of added) out.push(note(`Guide ${shownName(n)} added`));
  for (const [p, n] of pairs) {
    if (p === n) continue;
    if (p.name !== n.name) out.push({ label: `Guide ${shownName(p)} -> ${shownName(n)}`, before: p.name, after: n.name });
    if (p.path !== n.path) out.push(note(`Guide ${shownName(n)}: path changed`));
  }
  return out;
}

/** What changed between two scenes, as display strings. Layers are matched by id, sliders, equations, polygons and guides by id then name. */
export function diffContent(prev: Content, next: Content): Change[] {
  const out: Change[] = [];
  const nextIds = new Set(next.layers.map((l) => l.id));
  const replaced = prev.layers.length > 0 && next.layers.length > 0 && !prev.layers.some((l) => nextIds.has(l.id));
  if (replaced) out.push(note("Scene replaced"));
  if (prev.gridKind !== next.gridKind) out.push({ label: "Grid", before: prev.gridKind, after: next.gridKind });
  if (prev.colsText !== next.colsText) out.push({ label: "Columns", before: prev.colsText, after: next.colsText });
  if (prev.rowsText !== next.rowsText) out.push({ label: "Rows", before: prev.rowsText, after: next.rowsText });
  if (prev.seed !== next.seed) out.push({ label: "Seed", before: String(prev.seed), after: String(next.seed) });
  for (const k of ["hue", "saturation", "lightness"] as const) {
    if (prev.background[k] !== next.background[k]) {
      out.push({ label: `Background ${k}`, before: String(prev.background[k]), after: String(next.background[k]) });
    }
  }
  const polygons = pairPolygons(prev.polygons, next.polygons);
  // Layers that follow a polygon rename are part of that one change, not a change of their own.
  const renames = new Map(polygons.pairs.filter(([p, n]) => p.name !== n.name).map(([p, n]) => [p.name, n.name]));
  out.push(
    ...layerChanges(prev.layers, next.layers, replaced, renames),
    ...sliderChanges(prev.sliders, next.sliders),
    ...equationChanges(prev.equations, next.equations),
    ...polygonChanges(polygons),
    ...guideChanges(prev.guides, next.guides)
  );
  if (out.length <= MAX_CHANGES) return out;
  return [...out.slice(0, MAX_CHANGES), note(`...and ${out.length - MAX_CHANGES} more`)];
}
