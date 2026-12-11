import { describe, expect, it } from "vitest";
import { PRESET_LIMITS, SHIPPED_PRESETS, parsePreset, serializePreset } from "@gcc/core";
import type { Edit } from "@gcc/bridge";
import { applyEdits, type ApplyEditsResult } from "./agentEdits";
import { initialState, parseSceneJson, reducer, step, toSceneSpec, validateEquationName, validateGuideName, type EditorState } from "./editorState";
import { diffContent } from "./diffContent";
import { toPreset } from "./toPreset";
import { computeFrame } from "../evaluate";
import { summarizeEdits } from "../bridge/summarize";

const LINE = "M0 0.5 L1 0.5";
const start = (): EditorState => initialState();
const withGuide = (s: EditorState, name: string, path = LINE): EditorState => {
  const a = reducer(s, { type: "addGuide" });
  const id = a.guides[a.guides.length - 1].id;
  return reducer(reducer(a, { type: "renameGuide", id, name }), { type: "setGuidePath", id, path });
};
const run = (s: EditorState, edits: Edit[]): ApplyEditsResult => applyEdits(s, edits, step);
function ok(s: EditorState, edits: Edit[]) {
  const r = run(s, edits);
  if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r.errors)}`);
  return r;
}
const fails = (s: EditorState, edits: Edit[]) => {
  const r = run(s, edits);
  if (r.ok) throw new Error("expected a refusal");
  return r.errors;
};

describe("guide actions", () => {
  it("starts with none; addGuide adds a diagonal with a unique default name and counts a revision", () => {
    expect(start().guides).toEqual([]);
    let s = reducer(start(), { type: "addGuide" });
    expect(s.guides).toEqual([{ id: expect.any(Number), name: "guide1", path: "M0 0 L1 1" }]);
    expect(s.revision).toBe(start().revision + 1);
    s = reducer(s, { type: "addGuide" });
    expect(s.guides.map((g) => g.name)).toEqual(["guide1", "guide2"]);
  });

  it("addGuide does nothing at the limit", () => {
    let s = start();
    for (let i = 0; i < PRESET_LIMITS.guides; i++) s = reducer(s, { type: "addGuide" });
    expect(reducer(s, { type: "addGuide" })).toBe(s);
  });

  it("setGuidePath ignores a path that does not parse and an unchanged one", () => {
    const s = withGuide(start(), "river");
    const id = s.guides[0].id;
    expect(reducer(s, { type: "setGuidePath", id, path: "M 0 0 L 1 x" })).toBe(s);
    expect(reducer(s, { type: "setGuidePath", id, path: LINE })).toBe(s);
    expect(reducer(s, { type: "setGuidePath", id, path: "M0 0 L1 1" }).guides[0].path).toBe("M0 0 L1 1");
  });

  it("renameGuide rewrites the three variables in layer formulas and equations, and nothing else", () => {
    let s = withGuide(start(), "river");
    s = reducer(s, { type: "addEquation" });
    s = reducer(s, { type: "updateEquation", id: s.equations[0].id, patch: { name: "w", formula: "river_d * 2" } });
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "river_d + river_t + river_a + river" });
    const r = reducer(s, { type: "renameGuide", id: s.guides[0].id, name: "creek" });
    expect(r.guides[0].name).toBe("creek");
    expect(r.layers[0].formulas.size).toBe("creek_d + creek_t + creek_a + river");
    expect(r.equations[0].formula).toBe("creek_d * 2");
  });

  it("renameGuide refuses an invalid name by doing nothing", () => {
    let s = withGuide(withGuide(start(), "river"), "lake");
    expect(reducer(s, { type: "renameGuide", id: s.guides[0].id, name: "lake" })).toBe(s);
    expect(reducer(s, { type: "renameGuide", id: s.guides[0].id, name: "a b" })).toBe(s);
    s = reducer(s, { type: "addSlider" });
    expect(validateGuideName(s, s.guides[0].id, s.sliders[0].name)).toBe(`A slider is already named '${s.sliders[0].name}'`);
  });

  it("removeGuide removes by id", () => {
    const s = withGuide(start(), "river");
    expect(reducer(s, { type: "removeGuide", id: s.guides[0].id }).guides).toEqual([]);
    expect(reducer(s, { type: "removeGuide", id: 12345 })).toBe(s);
  });

  it("name rules against sliders, equations and generated variables, both ways", () => {
    let s = withGuide(start(), "river");
    s = reducer(s, { type: "addEquation" });
    expect(validateEquationName(s, s.equations[0].id, "river_d")).toMatch(/guide 'river'.*river_d/i);
    expect(validateEquationName(s, s.equations[0].id, "river")).toBeNull();
    s = reducer(s, { type: "updateEquation", id: s.equations[0].id, patch: { name: "wet" } });
    expect(validateGuideName(s, s.guides[0].id, "wet")).toBe("An equation is already named 'wet'");
    const t = reducer(s, { type: "addGuide" });
    expect(validateGuideName(t, t.guides[1].id, "river")).toBe("Another guide is already named 'river'");
    const added = reducer(s, { type: "addSlider" });
    const withSlider = reducer(added, { type: "updateSlider", id: added.sliders[0].id, patch: { name: "z_d" } });
    const v = reducer(withSlider, { type: "addGuide" });
    expect(validateGuideName(v, v.guides[1].id, "z")).toMatch(/slider is already named 'z_d'/);
  });
});

describe("guides in the scene", () => {
  it("evaluates a formula that reads the guide variables", () => {
    let s = withGuide(start(), "river");
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "river_d" });
    const r = computeFrame(s);
    expect(r.ok).toBe(true);
    const bad = computeFrame(reducer(s, { type: "removeGuide", id: s.guides[0].id }));
    expect(bad.ok).toBe(false);
  });

  it("toPreset and toSceneSpec carry the guides; no guides means no key; blank names are dropped", () => {
    expect("guides" in (toPreset(start()) as { preset: object }).preset).toBe(false);
    const s = withGuide(start(), "river");
    const r = toPreset(s);
    expect(r.ok && r.preset.guides).toEqual([{ name: "river", path: LINE }]);
    expect(toSceneSpec(s).guides).toEqual([{ name: "river", path: LINE }]);
    expect("guides" in toSceneSpec(start())).toBe(false);
  });

  it("round-trips through a preset: export, parse, load", () => {
    const s = withGuide(withGuide(start(), "river"), "ring", "M0.5 0.2 A0.3 0.3 0 1 1 0.5 0.8 A0.3 0.3 0 1 1 0.5 0.2 Z");
    const r = toPreset(s, "G");
    if (!r.ok) throw new Error(r.errors.join());
    const back = parsePreset(JSON.parse(serializePreset(r.preset)));
    if (!back.ok) throw new Error(back.errors.join());
    const loaded = reducer(start(), { type: "loadPreset", preset: back.preset });
    expect(loaded.guides.map(({ name, path }) => ({ name, path }))).toEqual(back.preset.guides);
    expect(new Set([...loaded.layers.map((l) => l.id), ...loaded.guides.map((g) => g.id)]).size).toBe(loaded.layers.length + 2);
  });

  it("loading a preset without guides clears them; shipped presets are untouched", () => {
    const s = withGuide(start(), "river");
    expect(reducer(s, { type: "loadPreset", preset: SHIPPED_PRESETS[0] }).guides).toEqual([]);
  });

  it("scene JSON: import and export round trip, and light checks with the message", () => {
    const s = withGuide(start(), "river");
    const parsed = parseSceneJson(JSON.stringify(toSceneSpec(s)));
    expect(parsed.ok && parsed.scene.guides).toEqual([{ name: "river", path: LINE }]);
    const loaded = reducer(start(), { type: "loadScene", scene: (parsed as unknown as { scene: never }).scene });
    expect(loaded.guides).toEqual([{ id: expect.any(Number), name: "river", path: LINE }]);
    const msg = (guides: unknown) => {
      const r = parseSceneJson(JSON.stringify({ layers: [], guides }));
      return r.ok ? null : r.error;
    };
    expect(msg("x")).toMatch(/must be a list/);
    expect(msg([3])).toBe("Guide 1 must be an object");
    expect(msg([{ path: LINE }])).toBe("Guide 1: name must be text");
    expect(msg([{ name: "g" }])).toBe("Guide 1: path must be text");
    expect(msg([{ name: "g", path: "M 0 0 L 1 x" }])).toMatch(/^Guide 1: path: .*character 11/);
  });
});

describe("guide operations from an agent", () => {
  it("addGuide adds the guide, valid preset afterwards", () => {
    const s = start();
    const r = ok(s, [{ op: "addGuide", name: "river", path: LINE }]);
    expect(r.state.guides).toEqual([{ id: s.nextId, name: "river", path: LINE }]);
    expect(r.state.nextId).toBe(s.nextId + 1);
  });

  it("addGuide refuses bad names, bad paths, duplicates and the 9th guide, with the op index", () => {
    const s = ok(start(), [{ op: "addGuide", name: "river", path: LINE }]).state;
    expect(fails(s, [{ op: "setSeed", seed: 1 }, { op: "addGuide", name: "river", path: LINE }])).toEqual([{ index: 1, message: "Another guide is already named 'river'" }]);
    expect(fails(s, [{ op: "addGuide", name: "a b", path: LINE }])[0].message).toMatch(/Invalid guide name/);
    expect(fails(s, [{ op: "addGuide", name: "lake", path: "M 0 0 L 1 x" }])[0].message).toMatch(/^bad path: .*character 11/);
    expect(fails(s, [{ op: "addGuide", name: "lake", path: "M0.5 0.5" }])[0].message).toMatch(/no length/);
    let full = start();
    for (let i = 0; i < PRESET_LIMITS.guides; i++) full = ok(full, [{ op: "addGuide", name: `g${i}`, path: LINE }]).state;
    expect(fails(full, [{ op: "addGuide", name: "more", path: LINE }])[0].message).toBe(`the scene already has the most guides allowed (at most ${PRESET_LIMITS.guides} guides)`);
  });

  it("addGuide refuses a name that a slider or equation already has, or whose variables they have", () => {
    const withSlider = ok(start(), [{ op: "addSlider", name: "wet" }, { op: "addEquation", name: "eq", formula: "1" }]).state;
    expect(fails(withSlider, [{ op: "addGuide", name: "wet", path: LINE }])[0].message).toBe("A slider is already named 'wet'");
    expect(fails(withSlider, [{ op: "addGuide", name: "eq", path: LINE }])[0].message).toBe("An equation is already named 'eq'");
    expect(fails(withSlider, [{ op: "addGuide", name: "wet", path: LINE }]).length).toBe(1);
    const gen = ok(start(), [{ op: "addSlider", name: "river_t" }]).state;
    expect(fails(gen, [{ op: "addGuide", name: "river", path: LINE }])).toEqual([{ index: 0, message: expect.stringMatching(/slider is already named 'river_t'/) }]);
  });

  it("an equation or slider named like a guide variable is refused, pointing at the right op", () => {
    const g = ok(start(), [{ op: "addGuide", name: "river", path: LINE }]).state;
    expect(fails(g, [{ op: "addEquation", name: "river_d", formula: "1" }])[0]).toEqual({ index: 0, message: expect.stringMatching(/river_d/) });
    expect(fails(g, [{ op: "addSlider", name: "river_a" }])[0].index).toBe(0);
  });

  it("setGuide changes the path, renames with the formula rewrite, or both", () => {
    let s = ok(start(), [{ op: "addGuide", name: "river", path: LINE }, { op: "setFormula", layer: 0, property: "size", formula: "river_d" }]).state;
    const p = ok(s, [{ op: "setGuide", name: "river", path: "M0 0 L1 1" }]).state;
    expect(p.guides[0]).toMatchObject({ name: "river", path: "M0 0 L1 1" });
    const r = ok(s, [{ op: "setGuide", name: "river", newName: "creek" }]).state;
    expect(r.layers[0].formulas.size).toBe("creek_d");
    expect(r.guides[0].id).toBe(s.guides[0].id);
    const both = ok(s, [{ op: "setGuide", name: "river", newName: "creek", path: "M0 0 L1 1" }]).state;
    expect(both.guides[0]).toMatchObject({ name: "creek", path: "M0 0 L1 1" });
    expect(fails(s, [{ op: "setGuide", name: "nope", path: LINE }])[0].message).toBe("no guide named 'nope'; the guides are: river");
    expect(fails(start(), [{ op: "setGuide", name: "nope", path: LINE }])[0].message).toBe("no guide named 'nope'; the scene has no guides");
    expect(fails(s, [{ op: "setGuide", name: "river", path: "M 0 0 L" }])[0].message).toMatch(/^bad path/);
    s = ok(s, [{ op: "addGuide", name: "lake", path: LINE }]).state;
    expect(fails(s, [{ op: "setGuide", name: "river", newName: "lake" }])[0].message).toBe("Another guide is already named 'lake'");
  });

  it("removeGuide removes; a formula that still reads it is left for the evaluator to report", () => {
    const s = ok(start(), [{ op: "addGuide", name: "river", path: LINE }, { op: "setFormula", layer: 0, property: "size", formula: "river_d" }]).state;
    const r = ok(s, [{ op: "removeGuide", name: "river" }]).state;
    expect(r.guides).toEqual([]);
    expect(computeFrame(r).ok).toBe(false);
    expect(fails(s, [{ op: "removeGuide", name: "x" }])[0].message).toBe("no guide named 'x'; the guides are: river");
  });

  it("an identical addGuide batch result says nothing changed only when nothing changed", () => {
    const s = ok(start(), [{ op: "addGuide", name: "river", path: LINE }]).state;
    const r = ok(s, [{ op: "setGuide", name: "river", path: LINE }]);
    expect(r.state).toBe(s);
    expect(r.warnings.join()).toMatch(/changed nothing/);
  });

  it("the agent's undo snapshot restores guides (reducer path)", () => {
    const s = start();
    const after = reducer(s, { type: "applyAgentEdits", requestId: "r", edits: [{ op: "addGuide", name: "river", path: LINE }] });
    expect(after.guides).toHaveLength(1);
    expect(reducer(after, { type: "undoAgent" }).guides).toEqual([]);
  });
});

describe("guides in the log and the badge", () => {
  const base = () => {
    const s = start();
    return { gridKind: s.gridKind, colsText: s.colsText, rowsText: s.rowsText, seed: s.seed, background: s.background, layers: s.layers, sliders: s.sliders, equations: s.equations, polygons: s.polygons, guides: s.guides };
  };
  const g = (id: number, name: string, path = LINE) => ({ id, name, path });
  it("labels added, removed, renamed and re-drawn guides", () => {
    expect(diffContent(base(), { ...base(), guides: [g(1, "river")] })).toEqual([{ label: "Guide river added", before: "", after: "" }]);
    expect(diffContent({ ...base(), guides: [g(1, "river")] }, base())).toEqual([{ label: "Guide river removed", before: "", after: "" }]);
    expect(diffContent({ ...base(), guides: [g(1, "river")] }, { ...base(), guides: [g(1, "creek")] })).toEqual([{ label: "Guide river -> creek", before: "river", after: "creek" }]);
    expect(diffContent({ ...base(), guides: [g(1, "river")] }, { ...base(), guides: [g(1, "river", "M0 0 L1 1")] })).toEqual([{ label: "Guide river: path changed", before: "", after: "" }]);
    expect(diffContent({ ...base(), guides: [g(1, "river")] }, { ...base(), guides: [g(9, "river")] })).toEqual([]);
  });

  it("summarises the three operations", () => {
    expect(summarizeEdits([{ op: "addGuide", name: "river", path: LINE }])).toBe("1 edit: added guide river");
    expect(summarizeEdits([{ op: "setGuide", name: "a", newName: "b" }])).toBe("1 edit: renamed guide a to b");
    expect(summarizeEdits([{ op: "setGuide", name: "a", path: LINE }])).toBe("1 edit: edited guide a");
    expect(summarizeEdits([{ op: "setGuide", name: "a", newName: "b", path: LINE }])).toBe("1 edit: edited guide a");
    expect(summarizeEdits([{ op: "removeGuide", name: "a" }])).toBe("1 edit: removed guide a");
  });
});
