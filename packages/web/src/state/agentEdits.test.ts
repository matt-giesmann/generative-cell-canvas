import { describe, expect, it } from "vitest";
import { PRESET_LIMITS } from "@gcc/core";
import type { Edit } from "@gcc/bridge";
import { applyEdits, type ApplyEditsResult } from "./agentEdits";
import { initialState, step, type EditorState, type StepAction } from "./editorState";
import { toPreset } from "./toPreset";
import { computeFrame } from "../evaluate";

/** 3 layers (polygon, polygon, circle), sliders "a" and "b", the second layer selected. */
function scene(): EditorState {
  let s = initialState();
  s = step(s, { type: "addLayer" });
  s = step(s, { type: "setShape", index: 2, shape: "circle" });
  s = step(s, { type: "addSlider" });
  s = step(s, { type: "addSlider" });
  s = step(s, { type: "updateSlider", id: s.sliders[0].id, patch: { name: "a" } });
  s = step(s, { type: "updateSlider", id: s.sliders[1].id, patch: { name: "b", value: 0.25 } });
  return step(s, { type: "selectLayer", index: 1 });
}

const run = (s: EditorState, edits: Edit[]): ApplyEditsResult => applyEdits(s, edits, step);
function ok(s: EditorState, edits: Edit[]) {
  const r = run(s, edits);
  if (!r.ok) throw new Error(`expected ok, got ${JSON.stringify(r.errors)}`);
  return r;
}
function fails(s: EditorState, edits: Edit[]) {
  const r = run(s, edits);
  if (r.ok) throw new Error("expected a refusal");
  return r.errors;
}

describe("setFormula", () => {
  it("equals the UI action", () => {
    const s = scene();
    const r = ok(s, [{ op: "setFormula", layer: 0, property: "size", formula: "0.5 + x" }]);
    expect(r.state).toEqual(step(s, { type: "setFormula", index: 0, property: "size", text: "0.5 + x" }));
    expect(r.applied).toBe(1);
    expect(r.warnings).toEqual([]);
  });
  it("refuses a layer that does not exist and names how many there are", () => {
    expect(fails(scene(), [{ op: "setFormula", layer: 5, property: "size", formula: "1" }])).toEqual([
      { index: 0, message: "layer 5 does not exist; the scene has 3 layers (0 to 2)" },
    ]);
  });
  it("says so when there are no layers", () => {
    const empty = { ...scene(), layers: [] };
    expect(fails(empty, [{ op: "setFormula", layer: 0, property: "size", formula: "1" }])[0].message).toBe(
      "layer 0 does not exist; the scene has no layers",
    );
  });
  it("refuses an unknown property and lists the valid ones", () => {
    const [e] = fails(scene(), [{ op: "setFormula", layer: 0, property: "colour", formula: "1" }]);
    expect(e.index).toBe(0);
    expect(e.message).toMatch(/^unknown property 'colour'; the properties are: fillHue, /);
    expect(e.message).toContain("visible");
  });
  it("refuses a formula over the limit", () => {
    const [e] = fails(scene(), [{ op: "setFormula", layer: 0, property: "size", formula: "1".repeat(PRESET_LIMITS.formulaLength + 1) }]);
    expect(e.message).toBe(`the formula is longer than ${PRESET_LIMITS.formulaLength} characters`);
  });
  it("an empty formula clears the property (key kept with empty text, like the UI)", () => {
    const s = step(scene(), { type: "setFormula", index: 0, property: "size", text: "0.3" });
    const r = ok(s, [{ op: "setFormula", layer: 0, property: "size", formula: "" }]);
    expect(r.state.layers[0].formulas.size).toBe("");
    expect(toPreset(r.state).ok).toBe(true);
    const p = toPreset(r.state);
    if (p.ok) expect(p.preset.layers[0].formulas).not.toHaveProperty("size");
  });
  it("applies formula text that does not compile (the evaluator reports it)", () => {
    const r = ok(scene(), [{ op: "setFormula", layer: 0, property: "size", formula: "nope(" }]);
    expect(r.state.layers[0].formulas.size).toBe("nope(");
    expect(computeFrame(r.state).ok).toBe(false);
  });
});

describe("setShape", () => {
  it("sets the shape like the UI", () => {
    const s = scene();
    expect(ok(s, [{ op: "setShape", layer: 0, shape: "circle" }]).state).toEqual(step(s, { type: "setShape", index: 0, shape: "circle" }));
  });
  it("accepts the new shapes and their properties", () => {
    const s = scene();
    for (const shape of ["oval", "star", "roundrect", "ring"]) {
      expect(ok(s, [{ op: "setShape", layer: 0, shape }]).state.layers[0].shape).toBe(shape);
    }
    for (const property of ["aspect", "innerRatio", "corner"]) {
      expect(ok(s, [{ op: "setFormula", layer: 0, property, formula: "0.5" }]).state.layers[0].formulas[property]).toBe("0.5");
    }
  });
  it("refuses an unknown shape and lists the valid ones", () => {
    expect(fails(scene(), [{ op: "setShape", layer: 0, shape: "heart" }])[0].message).toBe("unknown shape 'heart'; the shapes are: polygon, circle, oval, star, roundrect, ring, custom");
  });
  it("refuses a missing layer", () => {
    expect(fails(scene(), [{ op: "setShape", layer: 3, shape: "circle" }])[0].message).toContain("layer 3 does not exist");
  });
});

describe("addLayer with a name", () => {
  it("stores the trimmed name on the new layer", () => {
    const s = scene();
    const r = ok(s, [{ op: "addLayer", shape: "circle", name: "  Eyes " }]);
    expect(r.state.layers[3]).toEqual({ id: s.nextId, shape: "circle", name: "Eyes", formulas: {} });
  });
  it("a blank name leaves the layer unnamed", () => {
    expect(ok(scene(), [{ op: "addLayer", name: "   " }]).state.layers[3]).not.toHaveProperty("name");
  });
  it("refuses a name over the limit", () => {
    const long = "x".repeat(PRESET_LIMITS.layerNameLength + 1);
    expect(fails(scene(), [{ op: "addLayer", name: long }])).toEqual([
      { index: 0, message: `the layer name is longer than ${PRESET_LIMITS.layerNameLength} characters` },
    ]);
  });
  it("the name reaches the preset", () => {
    const r = ok(scene(), [{ op: "addLayer", name: "Eyes" }]);
    const p = toPreset(r.state);
    expect(p.ok && p.preset.layers[3].name).toBe("Eyes");
  });
});

describe("setLayerName", () => {
  it("sets, trims and reaches the preset; the selection does not move", () => {
    const s = scene();
    const r = ok(s, [{ op: "setLayerName", layer: 1, name: "  Eyes  " }]);
    expect(r.state.layers[1].name).toBe("Eyes");
    expect(r.state.selected).toBe(1);
    const p = toPreset(r.state);
    expect(p.ok && p.preset.layers.map((l) => l.name)).toEqual([undefined, "Eyes", undefined]);
  });
  it("accepts a name of exactly the limit", () => {
    const name = "x".repeat(PRESET_LIMITS.layerNameLength);
    expect(ok(scene(), [{ op: "setLayerName", layer: 0, name }]).state.layers[0].name).toBe(name);
  });
  it('"" clears the name and the preset omits it', () => {
    const named = ok(scene(), [{ op: "setLayerName", layer: 2, name: "Eyes" }]).state;
    const r = ok(named, [{ op: "setLayerName", layer: 2, name: "" }]);
    expect((r.state.layers[2].name ?? "").trim()).toBe("");
    const p = toPreset(r.state);
    expect(p.ok && p.preset.layers[2]).not.toHaveProperty("name");
  });
  it("refuses a name over the limit as a normal edit error (after trimming)", () => {
    const long = "x".repeat(PRESET_LIMITS.layerNameLength + 1);
    expect(fails(scene(), [{ op: "setLayerName", layer: 0, name: long }])).toEqual([
      { index: 0, message: `the layer name is longer than ${PRESET_LIMITS.layerNameLength} characters` },
    ]);
    expect(ok(scene(), [{ op: "setLayerName", layer: 0, name: ` ${"x".repeat(PRESET_LIMITS.layerNameLength)} ` }]).state.layers[0].name).toHaveLength(PRESET_LIMITS.layerNameLength);
  });
  it("validates the layer index like the other ops", () => {
    expect(fails(scene(), [{ op: "setLayerName", layer: 3, name: "a" }])[0].message).toBe("layer 3 does not exist; the scene has 3 layers (0 to 2)");
  });
  it("is atomic: a later failure discards the rename", () => {
    const errors = fails(scene(), [{ op: "setLayerName", layer: 0, name: "Eyes" }, { op: "setLayerName", layer: 9, name: "x" }]);
    expect(errors).toHaveLength(1);
    expect(errors[0].index).toBe(1);
  });
  it("a following op addresses the renamed layer by index as before", () => {
    const r = ok(scene(), [{ op: "setLayerName", layer: 0, name: "A" }, { op: "moveLayer", layer: 0, to: 2 }]);
    expect(r.state.layers.map((l) => l.name)).toEqual([undefined, undefined, "A"]);
  });
  it("the same name changes nothing (state returned as is, with the warning)", () => {
    const named = ok(scene(), [{ op: "setLayerName", layer: 0, name: "Eyes" }]).state;
    const r = ok(named, [{ op: "setLayerName", layer: 0, name: "Eyes" }]);
    expect(r.state).toBe(named);
    expect(r.warnings).toEqual(["The edits changed nothing: the scene already had these values."]);
  });
  it("clearing an unnamed layer, or the same name with other spacing, changes nothing", () => {
    const s = scene();
    expect(ok(s, [{ op: "setLayerName", layer: 0, name: "" }]).state).toBe(s);
    expect(ok(s, [{ op: "setLayerName", layer: 0, name: "   " }]).state).toBe(s);
    const named = ok(s, [{ op: "setLayerName", layer: 0, name: "Eyes" }]).state;
    expect(ok(named, [{ op: "setLayerName", layer: 0, name: " Eyes " }]).state).toBe(named);
  });
  it("a rename that is part of a bigger batch is a change (sameLayers compares names)", () => {
    const named = ok(scene(), [{ op: "setLayerName", layer: 0, name: "Eyes" }]).state;
    const r = ok(named, [{ op: "setLayerName", layer: 0, name: "Nose" }]);
    expect(r.state).not.toBe(named);
    expect(r.warnings).toEqual([]);
    // rename and back in one batch ends where it began
    const back = ok(named, [{ op: "setLayerName", layer: 0, name: "Nose" }, { op: "setLayerName", layer: 0, name: "Eyes" }]);
    expect(back.state).toBe(named);
  });
});

describe("addLayer", () => {
  it("appends and does not move the selected layer tab", () => {
    const s = scene();
    const r = ok(s, [{ op: "addLayer" }]);
    expect(r.state.layers).toHaveLength(4);
    expect(r.state.layers[3]).toEqual({ id: s.nextId, shape: "polygon", formulas: {} });
    expect(r.state.selected).toBe(1);
    expect(r.state.nextId).toBe(s.nextId + 1);
  });
  it("applies shape and formulas", () => {
    const r = ok(scene(), [{ op: "addLayer", shape: "circle", formulas: { size: "0.4", fillHue: "x * 3" } }]);
    expect(r.state.layers[3].shape).toBe("circle");
    expect(r.state.layers[3].formulas).toEqual({ size: "0.4", fillHue: "x * 3" });
  });
  it("inserts at an index and the same layer stays selected", () => {
    const s = scene();
    const r = ok(s, [{ op: "addLayer", at: 0, shape: "circle" }]);
    expect(r.state.layers.map((l) => l.id)).toEqual([s.nextId, ...s.layers.map((l) => l.id)]);
    expect(r.state.selected).toBe(2); // still the user's layer (it moved from 1 to 2)
    const r2 = ok(s, [{ op: "addLayer", at: 2 }]);
    expect(r2.state.layers[2].id).toBe(s.nextId);
    expect(r2.state.selected).toBe(1);
  });
  it("adding to an empty scene keeps selected at 0", () => {
    const r = ok({ ...scene(), layers: [], selected: 0 }, [{ op: "addLayer", at: 0 }]);
    expect(r.state.layers).toHaveLength(1);
    expect(r.state.selected).toBe(0);
  });
  it("refuses at beyond the end, an unknown shape and an unknown property", () => {
    expect(fails(scene(), [{ op: "addLayer", at: 4 }])[0].message).toBe("cannot insert at 4; the scene has 3 layers (use 0 to 3)");
    expect(fails(scene(), [{ op: "addLayer", shape: "heart" }])[0].message).toContain("unknown shape 'heart'");
    expect(fails(scene(), [{ op: "addLayer", formulas: { colour: "1" } }])[0].message).toContain("unknown property 'colour'");
  });
  it("refuses a 33rd layer (the UI ignores it silently)", () => {
    let s = scene();
    while (s.layers.length < PRESET_LIMITS.layers) s = step(s, { type: "addLayer" });
    expect(fails(s, [{ op: "addLayer" }])).toEqual([{ index: 0, message: `the scene already has the most layers allowed (at most ${PRESET_LIMITS.layers} layers)` }]);
  });
});

describe("removeLayer and moveLayer", () => {
  it("removeLayer equals the UI action, selection handled like the UI", () => {
    const s = scene();
    expect(ok(s, [{ op: "removeLayer", layer: 0 }]).state).toEqual(step(s, { type: "removeLayer", index: 0 }));
    expect(ok(s, [{ op: "removeLayer", layer: 0 }]).state.selected).toBe(0);
    expect(fails(s, [{ op: "removeLayer", layer: 3 }])[0].message).toContain("layer 3 does not exist");
  });
  it("moveLayer reorders; the same layer stays selected", () => {
    const s = scene(); // selected layer is index 1
    const ids = s.layers.map((l) => l.id);
    const r = ok(s, [{ op: "moveLayer", layer: 0, to: 2 }]);
    expect(r.state.layers.map((l) => l.id)).toEqual([ids[1], ids[2], ids[0]]);
    expect(r.state.layers[r.state.selected].id).toBe(ids[1]);
    const back = ok(s, [{ op: "moveLayer", layer: 2, to: 0 }]);
    expect(back.state.layers.map((l) => l.id)).toEqual([ids[2], ids[0], ids[1]]);
    expect(back.state.layers[back.state.selected].id).toBe(ids[1]);
    const moveSelected = ok(s, [{ op: "moveLayer", layer: 1, to: 2 }]);
    expect(moveSelected.state.layers[moveSelected.state.selected].id).toBe(ids[1]);
  });
  it("moveLayer to the same place changes nothing", () => {
    const s = scene();
    const r = ok(s, [{ op: "moveLayer", layer: 1, to: 1 }]);
    expect(r.state).toBe(s);
  });
  it("refuses a target out of range", () => {
    expect(fails(scene(), [{ op: "moveLayer", layer: 0, to: 3 }])[0].message).toBe("cannot move to 3; the scene has 3 layers (0 to 2)");
    expect(fails(scene(), [{ op: "moveLayer", layer: 3, to: 0 }])[0].message).toContain("layer 3 does not exist");
  });
});

describe("sliders", () => {
  it("addSlider with defaults like the UI", () => {
    const r = ok(scene(), [{ op: "addSlider", name: "k" }]);
    const s = r.state.sliders[2];
    expect(s).toMatchObject({ name: "k", value: 0.5, min: 0, max: 1, step: 0.01 });
    expect(s.id).toBe(scene().nextId);
  });
  it("addSlider with every field", () => {
    const r = ok(scene(), [{ op: "addSlider", name: "k", value: 5, min: 2, max: 10, step: 0.5 }]);
    expect(r.state.sliders[2]).toMatchObject({ name: "k", value: 5, min: 2, max: 10, step: 0.5 });
  });
  it("addSlider: an omitted value is kept inside a custom range, with a warning", () => {
    const r = ok(scene(), [{ op: "addSlider", name: "k", min: 10, max: 20 }]);
    expect(r.state.sliders[2].value).toBe(10);
    expect(r.warnings).toEqual(["slider 'k': the value 0.5 is outside 10 to 20, so it starts at 10"]);
  });
  it("addSlider refuses a duplicate name, a bad range, a bad step, a value outside", () => {
    expect(fails(scene(), [{ op: "addSlider", name: "a" }])[0].message).toBe("a slider named 'a' already exists");
    expect(fails(scene(), [{ op: "addSlider", name: "k", min: 1, max: 1 }])[0].message).toBe("slider 'k': min (1) must be less than max (1)");
    expect(fails(scene(), [{ op: "addSlider", name: "k", step: 0 }])[0].message).toBe("slider 'k': step (0) must be greater than 0");
    expect(fails(scene(), [{ op: "addSlider", name: "k", value: 3 }])[0].message).toBe("slider 'k': value (3) must be between min (0) and max (1)");
  });
  it("addSlider refuses a 33rd slider", () => {
    let s = scene();
    while (s.sliders.length < PRESET_LIMITS.sliders) s = step(s, { type: "addSlider" });
    expect(fails(s, [{ op: "addSlider", name: "zz" }])[0].message).toBe(`the scene already has the most sliders allowed (at most ${PRESET_LIMITS.sliders} sliders)`);
  });
  it("setSlider changes value, range, step and name", () => {
    const s = scene();
    const r = ok(s, [{ op: "setSlider", name: "b", newName: "c", value: 0.5, min: -1, max: 2, step: 0.1 }]);
    expect(r.state.sliders[1]).toEqual({ id: s.sliders[1].id, name: "c", value: 0.5, min: -1, max: 2, step: 0.1 });
    expect(r.state.sliders[0]).toBe(s.sliders[0]);
  });
  it("setSlider refuses an unknown name and lists the names", () => {
    expect(fails(scene(), [{ op: "setSlider", name: "zz", value: 1 }])[0].message).toBe("no slider named 'zz'; the sliders are: a, b");
    expect(fails({ ...scene(), sliders: [] }, [{ op: "removeSlider", name: "zz" }])[0].message).toBe("no slider named 'zz'; the scene has no sliders");
  });
  it("setSlider refuses a duplicate target name (renaming to itself is fine)", () => {
    expect(fails(scene(), [{ op: "setSlider", name: "b", newName: "a" }])[0].message).toBe("a slider named 'a' already exists");
    expect(ok(scene(), [{ op: "setSlider", name: "b", newName: "b", value: 0.3 }]).state.sliders[1].value).toBe(0.3);
  });
  it("setSlider refuses an invalid merged range and names both numbers (the UI ignores it)", () => {
    expect(fails(scene(), [{ op: "setSlider", name: "a", min: 2 }])[0].message).toBe("slider 'a': min (2) must be less than max (1)");
    expect(fails(scene(), [{ op: "setSlider", name: "a", max: 0 }])[0].message).toBe("slider 'a': min (0) must be less than max (0)");
    expect(fails(scene(), [{ op: "setSlider", name: "a", step: -1 }])[0].message).toBe("slider 'a': step (-1) must be greater than 0");
  });
  it("setSlider refuses a value outside the range", () => {
    expect(fails(scene(), [{ op: "setSlider", name: "a", value: 2 }])[0].message).toBe("slider 'a': value (2) must be between min (0) and max (1)");
    expect(fails(scene(), [{ op: "setSlider", name: "a", value: 5, max: 10, min: 6 }])[0].message).toContain("must be between min (6) and max (10)");
  });
  it("setSlider: a range-only change clamps an old value outside and warns", () => {
    const r = ok(scene(), [{ op: "setSlider", name: "b", min: 0.5, max: 2 }]); // b is 0.25
    expect(r.state.sliders[1].value).toBe(0.5);
    expect(r.warnings).toEqual(["slider 'b': the value 0.25 is outside 0.5 to 2, so it was moved to 0.5"]);
  });
  it("removeSlider", () => {
    const s = scene();
    const r = ok(s, [{ op: "removeSlider", name: "a" }]);
    expect(r.state.sliders.map((x) => x.name)).toEqual(["b"]);
    expect(r.state).toEqual(step(s, { type: "removeSlider", id: s.sliders[0].id }));
  });
});

describe("equations", () => {
  /** scene() plus equations n (layer 0 size uses it) and m = n + 1. */
  function withEq(): EditorState {
    let s = scene();
    s = step(s, { type: "addEquation" });
    s = step(s, { type: "addEquation" });
    s = step(s, { type: "updateEquation", id: s.equations[0].id, patch: { name: "n", formula: "sin(x)" } });
    s = step(s, { type: "updateEquation", id: s.equations[1].id, patch: { name: "m", formula: "n + 1" } });
    return step(s, { type: "setFormula", index: 0, property: "size", text: "n * 2" });
  }
  it("addEquation adds a named equation with its formula", () => {
    const r = ok(scene(), [{ op: "addEquation", name: "n", formula: "noise(u, v)" }]);
    expect(r.state.equations.map(({ name, formula }) => ({ name, formula }))).toEqual([{ name: "n", formula: "noise(u, v)" }]);
    expect(r.warnings).toEqual([]);
    expect(toPreset(r.state).ok).toBe(true);
  });
  it("addEquation refuses a duplicate, a slider clash, a reserved or invalid name and a 33rd, each with the op index", () => {
    const s = withEq();
    expect(fails(s, [{ op: "setSeed", seed: 1 }, { op: "addEquation", name: "n", formula: "1" }])).toEqual([{ index: 1, message: "Another equation is already named 'n'" }]);
    expect(fails(s, [{ op: "addEquation", name: "a", formula: "1" }])[0].message).toBe("A slider is already named 'a'");
    expect(fails(s, [{ op: "addEquation", name: "sin", formula: "1" }])[0].message).toMatch(/sin/);
    expect(fails(s, [{ op: "addEquation", name: "x", formula: "1" }])[0].message).toMatch(/x/);
    expect(fails(s, [{ op: "addEquation", name: "1abc", formula: "1" }])[0].message).toMatch(/1abc/);
    let full = scene();
    while (full.equations.length < PRESET_LIMITS.equations) full = step(full, { type: "addEquation" });
    expect(fails(full, [{ op: "addEquation", name: "zz", formula: "1" }])[0].message).toBe(
      `the scene already has the most equations allowed (at most ${PRESET_LIMITS.equations} equations)`,
    );
  });
  it("addEquation refuses a formula over the limit", () => {
    expect(fails(scene(), [{ op: "addEquation", name: "n", formula: "1".repeat(PRESET_LIMITS.formulaLength + 1) }])[0].message).toMatch(/longer than/);
  });
  it("a name added in the same batch can be used by a later formula, and a duplicate within the batch is refused at its index", () => {
    const r = ok(scene(), [{ op: "addEquation", name: "n", formula: "sin(x)" }, { op: "setFormula", layer: 0, property: "size", formula: "n" }]);
    expect(r.state.layers[0].formulas.size).toBe("n");
    expect(fails(scene(), [{ op: "addEquation", name: "n", formula: "1" }, { op: "addEquation", name: "n", formula: "2" }])[0].index).toBe(1);
  });
  it("setEquation changes the formula", () => {
    const s = withEq();
    const r = ok(s, [{ op: "setEquation", name: "n", formula: "cos(x)" }]);
    expect(r.state.equations[0]).toMatchObject({ name: "n", formula: "cos(x)" });
    expect(r.state.layers[0].formulas.size).toBe("n * 2");
  });
  it("setEquation with newName equals the web rename (uses rewritten in layers and equations)", () => {
    const s = withEq();
    const r = ok(s, [{ op: "setEquation", name: "n", newName: "wave" }]);
    expect(r.state).toEqual(step(s, { type: "renameEquation", id: s.equations[0].id, name: "wave" }));
    expect(r.state.layers[0].formulas.size).toBe("wave * 2");
    expect(r.state.equations[1].formula).toBe("wave + 1");
  });
  it("setEquation with newName and formula renames, then sets the formula as given", () => {
    const r = ok(withEq(), [{ op: "setEquation", name: "n", newName: "wave", formula: "n + 3" }]);
    expect(r.state.equations[0]).toMatchObject({ name: "wave", formula: "n + 3" });
    expect(r.state.layers[0].formulas.size).toBe("wave * 2");
  });
  it("setEquation refuses an unknown name (listing the names), a duplicate, slider, reserved or invalid new name", () => {
    const s = withEq();
    expect(fails(s, [{ op: "setEquation", name: "zz", formula: "1" }])[0].message).toBe("no equation named 'zz'; the equations are: n, m");
    expect(fails(scene(), [{ op: "setEquation", name: "zz", formula: "1" }])[0].message).toBe("no equation named 'zz'; the scene has no equations");
    expect(fails(s, [{ op: "setEquation", name: "n", newName: "m" }])[0].message).toBe("Another equation is already named 'm'");
    expect(fails(s, [{ op: "setEquation", name: "n", newName: "a" }])[0].message).toBe("A slider is already named 'a'");
    expect(fails(s, [{ op: "setEquation", name: "n", newName: "sin" }])[0].message).toMatch(/sin/);
    expect(fails(s, [{ op: "setEquation", name: "n", newName: "2x" }])[0].message).toMatch(/2x/);
    expect(fails(s, [{ op: "setEquation", name: "n", formula: "1".repeat(PRESET_LIMITS.formulaLength + 1) }])[0].message).toMatch(/longer than/);
  });
  it("setEquation to identical values changes nothing", () => {
    const s = withEq();
    for (const edit of [{ op: "setEquation", name: "n", formula: "sin(x)" }, { op: "setEquation", name: "n", newName: "n" }] as Edit[]) {
      const r = ok(s, [edit]);
      expect(r.state).toBe(s);
      expect(r.warnings).toEqual(["The edits changed nothing: the scene already had these values."]);
    }
  });
  it("removeEquation removes it; the broken uses are applied, not refused", () => {
    const s = withEq();
    const r = ok(s, [{ op: "removeEquation", name: "n" }]);
    expect(r.state.equations.map((e) => e.name)).toEqual(["m"]);
    expect(r.state).toEqual(step(s, { type: "removeEquation", id: s.equations[0].id }));
    expect(fails(s, [{ op: "removeEquation", name: "zz" }])[0].message).toBe("no equation named 'zz'; the equations are: n, m");
  });
  it("is atomic with the rest of the batch: a later failure applies nothing", () => {
    const r = run(withEq(), [{ op: "setEquation", name: "n", newName: "wave" }, { op: "removeEquation", name: "zz" }]);
    expect(r).toEqual({ ok: false, errors: [{ index: 1, message: "no equation named 'zz'; the equations are: wave, m" }] });
  });
  it("a batch that leaves a formula broken is applied", () => {
    const r = ok(withEq(), [{ op: "setEquation", name: "n", formula: "sin(" }]);
    expect(r.state.equations[0].formula).toBe("sin(");
    expect(computeFrame(r.state).ok).toBe(false);
  });
});

const TRI: [number, number][] = [[0, -1], [0.9, 0.7], [-0.9, 0.7]];
const SQ: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];

/** scene() plus polygons Star (TRI) and Box (SQ, evenodd); layer 0 draws Star. */
function withPoly(): EditorState {
  const r = ok(scene(), [
    { op: "addPolygon", name: "Star", points: TRI },
    { op: "addPolygon", name: "Box", points: SQ, fillRule: "evenodd" },
    { op: "setShape", layer: 0, shape: "custom", polygon: "Star" },
  ]);
  return r.state;
}

describe("polygon operations", () => {
  it("addPolygon adds a polygon with the trimmed name, the points and the default fill rule; the scene stays a valid preset", () => {
    const r = ok(scene(), [{ op: "addPolygon", name: "  Star ", points: TRI }]);
    expect(r.state.polygons).toEqual([{ id: scene().nextId, name: "Star", points: TRI, fillRule: "nonzero" }]);
    expect(ok(scene(), [{ op: "addPolygon", name: "B", points: SQ, fillRule: "evenodd" }]).state.polygons[0].fillRule).toBe("evenodd");
    expect(toPreset(r.state).ok).toBe(true);
    expect(r.warnings).toEqual([]);
  });
  it("addPolygon copies the points (the input is not shared)", () => {
    const points: [number, number][] = [[0, 0], [1, 0], [0, 1]];
    const r = ok(scene(), [{ op: "addPolygon", name: "P", points }]);
    points[0][0] = 3;
    expect(r.state.polygons[0].points[0]).toEqual([0, 0]);
  });
  it("addPolygon refuses a duplicate, an empty or too long name, each with the op index", () => {
    const s = withPoly();
    expect(fails(s, [{ op: "setSeed", seed: 1 }, { op: "addPolygon", name: "Star", points: TRI }])).toEqual([{ index: 1, message: "Another polygon is already named 'Star'" }]);
    expect(fails(s, [{ op: "addPolygon", name: " Star ", points: TRI }])[0].message).toBe("Another polygon is already named 'Star'");
    expect(fails(scene(), [{ op: "addPolygon", name: "   ", points: TRI }])[0].message).toBe("The name cannot be empty");
    expect(fails(scene(), [{ op: "addPolygon", name: "x".repeat(PRESET_LIMITS.polygonNameLength + 1), points: TRI }])[0].message).toBe(
      `The name is too long (the limit is ${PRESET_LIMITS.polygonNameLength} characters)`,
    );
  });
  it("addPolygon refuses a 17th polygon", () => {
    let full = scene();
    for (let i = 0; i < PRESET_LIMITS.polygons; i++) full = ok(full, [{ op: "addPolygon", name: `P${i}`, points: TRI }]).state;
    expect(full.polygons).toHaveLength(PRESET_LIMITS.polygons);
    expect(fails(full, [{ op: "addPolygon", name: "more", points: TRI }])[0].message).toBe(
      `the scene already has the most polygons allowed (at most ${PRESET_LIMITS.polygons} polygons)`,
    );
  });
  it("addPolygon and setPolygon refuse bad points with the point number (the schema checks the shape, this checks the range and count)", () => {
    const bad = (points: [number, number][]) => fails(scene(), [{ op: "addPolygon", name: "P", points }])[0].message;
    expect(bad([[0, 0], [5, 0], [0, 1]])).toBe(`point 2 is outside the allowed range: [5, 0] (each coordinate must be within -${PRESET_LIMITS.polygonCoordinate} to ${PRESET_LIMITS.polygonCoordinate})`);
    expect(bad([[0, 0], [1, 0], [0, -4.5]])).toContain("point 3 is outside the allowed range");
    expect(bad([[0, 0], [1, 0], [Number.NaN, 1]])).toContain("point 3 is not a pair of finite numbers");
    expect(bad([[0, 0], [1, 0]])).toBe(`a polygon needs 3 to ${PRESET_LIMITS.polygonPoints} points, not 2`);
    expect(bad(Array.from({ length: PRESET_LIMITS.polygonPoints + 1 }, () => [0, 0] as [number, number]))).toContain("not 257");
    expect(fails(withPoly(), [{ op: "setPolygon", name: "Star", points: [[0, 0], [9, 9], [1, 1]] }])[0].message).toContain("point 2 is outside");
    // the limit itself is fine
    expect(ok(scene(), [{ op: "addPolygon", name: "P", points: [[4, -4], [-4, 4], [0, 0]] }]).state.polygons).toHaveLength(1);
  });
  it("setPolygon changes the points, the fill rule, or both", () => {
    const s = withPoly();
    expect(ok(s, [{ op: "setPolygon", name: "Star", points: SQ }]).state).toEqual(step(s, { type: "setPolygonPoints", id: s.polygons[0].id, points: SQ }));
    expect(ok(s, [{ op: "setPolygon", name: "Star", fillRule: "evenodd" }]).state).toEqual(step(s, { type: "updatePolygon", id: s.polygons[0].id, patch: { fillRule: "evenodd" } }));
    const both = ok(s, [{ op: "setPolygon", name: "Box", points: TRI, fillRule: "nonzero" }]).state.polygons[1];
    expect(both).toMatchObject({ name: "Box", points: TRI, fillRule: "nonzero" });
  });
  it("setPolygon with newName equals the web rename: layers that use the polygon follow", () => {
    const s = ok(withPoly(), [{ op: "setShape", layer: 2, shape: "custom", polygon: "Star" }]).state;
    const r = ok(s, [{ op: "setPolygon", name: "Star", newName: " Big star " }]);
    expect(r.state).toEqual(step(s, { type: "renamePolygon", id: s.polygons[0].id, name: " Big star " }));
    expect(r.state.layers.map((l) => l.polygon)).toEqual(["Big star", undefined, "Big star"]);
    expect(toPreset(r.state).ok).toBe(true);
  });
  it("setPolygon renames and edits in one operation, and a later operation uses the new name", () => {
    const r = ok(withPoly(), [{ op: "setPolygon", name: "Star", newName: "Tri", points: SQ }, { op: "setShape", layer: 1, shape: "custom", polygon: "Tri" }]);
    expect(r.state.polygons[0]).toMatchObject({ name: "Tri", points: SQ });
    expect(r.state.layers[1]).toMatchObject({ shape: "custom", polygon: "Tri" });
  });
  it("setPolygon refuses an unknown name (listing the polygons, or saying there are none), a duplicate or empty new name", () => {
    const s = withPoly();
    expect(fails(s, [{ op: "setPolygon", name: "zz", fillRule: "evenodd" }])[0].message).toBe("no polygon named 'zz'; the polygons are: Star, Box");
    expect(fails(scene(), [{ op: "setPolygon", name: "zz", fillRule: "evenodd" }])[0].message).toBe("no polygon named 'zz'; the scene has no polygons");
    expect(fails(s, [{ op: "setPolygon", name: "Star", newName: "Box" }])[0].message).toBe("Another polygon is already named 'Box'");
    expect(fails(s, [{ op: "setPolygon", name: "Star", newName: " " }])[0].message).toBe("The name cannot be empty");
  });
  it("setPolygon to identical values changes nothing", () => {
    const s = withPoly();
    for (const edit of [
      { op: "setPolygon", name: "Star", points: TRI },
      { op: "setPolygon", name: "Star", fillRule: "nonzero" },
      { op: "setPolygon", name: "Star", newName: "Star" },
      { op: "setPolygon", name: "Star", newName: " Star " },
    ] as Edit[]) {
      const r = ok(s, [edit]);
      expect(r.state).toBe(s);
      expect(r.warnings).toEqual(["The edits changed nothing: the scene already had these values."]);
    }
  });
  it("removePolygon removes an unused polygon", () => {
    const s = withPoly();
    const r = ok(s, [{ op: "removePolygon", name: "Box" }]);
    expect(r.state).toEqual(step(s, { type: "removePolygon", id: s.polygons[1].id }));
    expect(r.state.polygons.map((p) => p.name)).toEqual(["Star"]);
  });
  it("removePolygon refuses an unknown name, and a polygon a layer still draws (naming the layers, 0-based)", () => {
    const s = ok(withPoly(), [{ op: "setShape", layer: 2, shape: "custom", polygon: "Star" }]).state;
    expect(fails(s, [{ op: "removePolygon", name: "zz" }])[0].message).toBe("no polygon named 'zz'; the polygons are: Star, Box");
    expect(fails(scene(), [{ op: "removePolygon", name: "zz" }])[0].message).toBe("no polygon named 'zz'; the scene has no polygons");
    expect(fails(s, [{ op: "setSeed", seed: 1 }, { op: "removePolygon", name: "Star" }])).toEqual([
      { index: 1, message: "polygon 'Star' is used by layers 0 and 2; change their shape first" },
    ]);
    expect(fails(withPoly(), [{ op: "removePolygon", name: "Star" }])[0].message).toBe("polygon 'Star' is used by layer 0; change its shape first");
  });
  it("removePolygon works once the layers that used it were moved to another shape in the same batch", () => {
    const r = ok(withPoly(), [{ op: "setShape", layer: 0, shape: "circle" }, { op: "removePolygon", name: "Star" }]);
    expect(r.state.polygons.map((p) => p.name)).toEqual(["Box"]);
    expect(toPreset(r.state).ok).toBe(true);
  });
  it("setShape custom with a polygon equals the web action setLayerPolygon", () => {
    const s = withPoly();
    const r = ok(s, [{ op: "setShape", layer: 1, shape: "custom", polygon: "Box" }]);
    expect(r.state).toEqual(step(s, { type: "setLayerPolygon", index: 1, polygon: "Box" }));
    expect(toPreset(r.state).ok).toBe(true);
  });
  it("setShape custom to the polygon the layer already draws changes nothing", () => {
    const s = withPoly();
    const r = ok(s, [{ op: "setShape", layer: 0, shape: "custom", polygon: "Star" }]);
    expect(r.state).toBe(s);
    expect(r.warnings).toEqual(["The edits changed nothing: the scene already had these values."]);
  });
  it("setShape refuses custom without a polygon, an unknown polygon, and a polygon with another shape", () => {
    const s = withPoly();
    expect(fails(s, [{ op: "setShape", layer: 1, shape: "custom" }])[0].message).toBe("shape custom needs a polygon: give the polygon name (the polygons are: Star, Box)");
    expect(fails(scene(), [{ op: "setShape", layer: 1, shape: "custom" }])[0].message).toBe("shape custom needs a polygon: add one with addPolygon first (the scene has no polygons)");
    expect(fails(s, [{ op: "setShape", layer: 1, shape: "custom", polygon: "zz" }])[0].message).toBe("no polygon named 'zz'; the polygons are: Star, Box");
    expect(fails(scene(), [{ op: "setShape", layer: 1, shape: "custom", polygon: "zz" }])[0].message).toBe("no polygon named 'zz'; the scene has no polygons");
    expect(fails(s, [{ op: "setShape", layer: 1, shape: "circle", polygon: "Star" }])[0].message).toBe("polygon only applies to the shape custom, not circle");
    expect(fails(s, [{ op: "setShape", layer: 9, shape: "custom", polygon: "Star" }])[0].message).toContain("layer 9 does not exist");
  });
  it("addLayer with the shape custom is refused with a pointer to setShape (it has no polygon field)", () => {
    expect(fails(withPoly(), [{ op: "addLayer", shape: "custom" }])[0].message).toBe("a custom layer needs a polygon: add the layer with another shape, then use setShape with shape custom and a polygon");
  });
  it("a polygon added and used in one batch works; a later failure applies nothing (atomic)", () => {
    const edits: Edit[] = [{ op: "addPolygon", name: "P", points: TRI }, { op: "addLayer" }, { op: "setShape", layer: 3, shape: "custom", polygon: "P" }];
    const r = ok(scene(), edits);
    expect(r.state.layers[3]).toMatchObject({ shape: "custom", polygon: "P" });
    expect(run(scene(), [...edits, { op: "removePolygon", name: "P" }])).toEqual({
      ok: false,
      errors: [{ index: 3, message: "polygon 'P' is used by layer 3; change its shape first" }],
    });
  });
  it("the frame of a scene edited by these operations draws", () => {
    expect(computeFrame(withPoly()).ok).toBe(true);
  });
});

describe("grid, seed, background", () => {
  it("setGrid sets kind, cols and rows as text", () => {
    const r = ok(scene(), [{ op: "setGrid", kind: "hex-pointy", cols: 7, rows: 9 }]);
    expect(r.state).toMatchObject({ gridKind: "hex-pointy", colsText: "7", rowsText: "9" });
    expect(ok(scene(), [{ op: "setGrid", cols: 100 }]).state.colsText).toBe("100");
  });
  it("setGrid over the side bound is refused, not clamped; so is a non-integer and a 0", () => {
    expect(fails(scene(), [{ op: "setGrid", cols: 10001 }])[0].message).toBe("cols must be a whole number from 1 to 10000, not 10001");
    expect(fails(scene(), [{ op: "setGrid", rows: 100000 }])[0].message).toContain("rows must be a whole number from 1 to 10000");
    expect(fails(scene(), [{ op: "setGrid", cols: 0 }])[0].message).toContain("cols must be a whole number from 1 to 10000");
    expect(fails(scene(), [{ op: "setGrid", cols: 2.5 }])[0].message).toContain("cols must be a whole number from 1 to 10000");
  });
  it("setSeed within the 32-bit range", () => {
    expect(ok(scene(), [{ op: "setSeed", seed: -5 }]).state.seed).toBe(-5);
    expect(fails(scene(), [{ op: "setSeed", seed: 2 ** 31 }])[0].message).toBe("seed must be a whole number from -2147483648 to 2147483647");
    expect(fails(scene(), [{ op: "setSeed", seed: 1.5 }])[0].message).toContain("seed must be a whole number");
  });
  it("setBackground is partial", () => {
    const s = scene();
    const r = ok(s, [{ op: "setBackground", lightness: 0.9 }]);
    expect(r.state.background).toEqual({ ...s.background, lightness: 0.9 });
  });
});

describe("batches", () => {
  it("are atomic: an invalid 3rd operation gives its index and no state", () => {
    const r = run(scene(), [
      { op: "setSeed", seed: 5 },
      { op: "setGrid", cols: 3 },
      { op: "setShape", layer: 0, shape: "heart" },
      { op: "setSeed", seed: 6 },
    ]);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errors).toHaveLength(1);
      expect(r.errors[0].index).toBe(2);
      expect("state" in r).toBe(false);
    }
  });
  it("validate sequentially against the working state", () => {
    const s = scene();
    const r = ok(s, [{ op: "addLayer" }, { op: "setFormula", layer: 3, property: "size", formula: "0.2" }]);
    expect(r.state.layers[3].formulas.size).toBe("0.2");
    expect(r.applied).toBe(2);
    // removing layer 0 makes the old layer 1 the new layer 0
    const r2 = ok(s, [{ op: "removeLayer", layer: 0 }, { op: "setFormula", layer: 0, property: "size", formula: "0.7" }]);
    expect(r2.state.layers[0].id).toBe(s.layers[1].id);
    expect(r2.state.layers[0].formulas.size).toBe("0.7");
    expect(fails(s, [{ op: "removeLayer", layer: 0 }, { op: "removeLayer", layer: 0 }, { op: "removeLayer", layer: 0 }, { op: "setShape", layer: 0, shape: "circle" }])[0].index).toBe(3);
  });
  it("a slider added earlier in the batch can be changed later", () => {
    const r = ok(scene(), [{ op: "addSlider", name: "k" }, { op: "setSlider", name: "k", value: 0.9 }]);
    expect(r.state.sliders[2]).toMatchObject({ name: "k", value: 0.9 });
  });
  it("keep the selected layer except for removals", () => {
    const s = scene();
    const r = ok(s, [
      { op: "addLayer" }, { op: "setShape", layer: 0, shape: "circle" }, { op: "moveLayer", layer: 3, to: 3 },
      { op: "setGrid", cols: 4 }, { op: "setSeed", seed: 2 }, { op: "setFormula", layer: 2, property: "size", formula: "1" },
    ]);
    expect(r.state.selected).toBe(1);
    const removed = ok(s, [{ op: "removeLayer", layer: 1 }]);
    expect(removed.state.selected).toBe(1); // clamped / handled by the existing reducer
    expect(ok({ ...s, selected: 2 }, [{ op: "removeLayer", layer: 2 }]).state.selected).toBe(1);
  });
  it("the final toPreset net refuses a result core rejects (a reserved slider name), state unchanged", () => {
    const s = scene();
    const errors = fails(s, [{ op: "setSeed", seed: 3 }, { op: "addSlider", name: "sin" }, { op: "setSeed", seed: 4 }]);
    expect(errors).toHaveLength(1);
    expect(errors[0].index).toBe(1); // the last operation that touched sliders
    expect(errors[0].message).toMatch(/sin/);
  });
  it("the net also refuses a name that is not an identifier", () => {
    expect(fails(scene(), [{ op: "addSlider", name: "1bad" }])[0].index).toBe(0);
  });
  it("the net reports -1 when the result is bad for a reason that is not a slider", () => {
    const bad = { ...scene(), colsText: "" };
    const errors = fails(bad, [{ op: "setSeed", seed: 3 }]);
    expect(errors[0].index).toBe(-1);
    expect(errors[0].message).toMatch(/Columns/);
  });
  it("an all no-op batch returns the same state with a warning", () => {
    const s = scene();
    const r = ok(s, [{ op: "setSeed", seed: s.seed }, { op: "setBackground", hue: s.background.hue }, { op: "setFormula", layer: 0, property: "size", formula: s.layers[0].formulas.size ?? "" }]);
    expect(r.state).toBe(s);
    expect(r.applied).toBe(3);
    expect(r.warnings).toEqual(["The edits changed nothing: the scene already had these values."]);
  });
  it("clearing a property the layer does not have changes nothing", () => {
    const s = scene();
    const prop = ["strokeAlign", "strokeWidth", "strokeHue", "sides", "visible", "rotation"].find((p) => !(p in s.layers[0].formulas)) ?? "__none__";
    expect(prop).not.toBe("__none__");
    const r = ok(s, [{ op: "setFormula", layer: 0, property: prop, formula: "" }]);
    expect(r.state).toBe(s);
  });
  it("does not mutate its input", () => {
    const s = scene();
    const frozen = JSON.stringify(s);
    ok(s, [{ op: "addLayer" }, { op: "setFormula", layer: 0, property: "size", formula: "9" }, { op: "removeSlider", name: "a" }]);
    fails(s, [{ op: "setSeed", seed: 1e12 }]);
    expect(JSON.stringify(s)).toBe(frozen);
  });
  it("a long valid batch of 100 operations works", () => {
    const edits: Edit[] = Array.from({ length: 100 }, (_, i) => ({ op: "setSeed", seed: i }) as Edit);
    const r = ok(scene(), edits);
    expect(r.applied).toBe(100);
    expect(r.state.seed).toBe(99);
  });
});

describe("applyEdits: hidden counts as content", () => {
  it("a result that differs only in hidden is a change, not a no-op", () => {
    const s = initialState();
    const hide = (st: EditorState, a: StepAction): EditorState => ({ ...st, layers: st.layers.map((l, i) => (i === 0 ? { ...l, hidden: true } : l)) });
    const r = applyEdits(s, [{ op: "setSeed", seed: 1 }], hide as never);
    expect(r.ok && r.state).not.toBe(s);
    expect(r.ok && r.warnings).toEqual([]);
  });
});

describe("setLayerHidden", () => {
  it("equals the web action setLayerHidden (real reducer)", () => {
    const s = scene();
    const r = ok(s, [{ op: "setLayerHidden", layer: 2, hidden: true }]);
    expect(r.state).toEqual(step(s, { type: "setLayerHidden", index: 2, hidden: true }));
    expect(r.state.layers[2].hidden).toBe(true);
    expect(r.warnings).toEqual([]);
  });
  it("showing a hidden layer changes it back", () => {
    const hidden = ok(scene(), [{ op: "setLayerHidden", layer: 0, hidden: true }]).state;
    const r = ok(hidden, [{ op: "setLayerHidden", layer: 0, hidden: false }]);
    expect(r.state.layers[0].hidden).not.toBe(true);
    const p = toPreset(r.state);
    if (p.ok) expect(p.preset.layers[0]).not.toHaveProperty("hidden");
  });
  it("hiding a hidden layer or showing a visible one changes nothing", () => {
    const s = scene();
    const same = ok(s, [{ op: "setLayerHidden", layer: 0, hidden: false }]);
    expect(same.state).toBe(s);
    expect(same.warnings).toEqual(["The edits changed nothing: the scene already had these values."]);
    const hidden = ok(s, [{ op: "setLayerHidden", layer: 0, hidden: true }]).state;
    expect(ok(hidden, [{ op: "setLayerHidden", layer: 0, hidden: true }]).state).toBe(hidden);
  });
  it("hide then show in one batch is a net no-op", () => {
    const s = scene();
    expect(ok(s, [{ op: "setLayerHidden", layer: 1, hidden: true }, { op: "setLayerHidden", layer: 1, hidden: false }]).state).toBe(s);
  });
  it("refuses a layer that does not exist, like the other layer ops", () => {
    expect(fails(scene(), [{ op: "setLayerHidden", layer: 3, hidden: true }])).toEqual([
      { index: 0, message: "layer 3 does not exist; the scene has 3 layers (0 to 2)" },
    ]);
  });
  it("is atomic: a later failure leaves the state untouched", () => {
    const s = scene();
    const errors = fails(s, [{ op: "setLayerHidden", layer: 0, hidden: true }, { op: "setLayerHidden", layer: 9, hidden: true }]);
    expect(errors[0].index).toBe(1);
    expect(s.layers[0].hidden).toBeUndefined();
  });
  it("a later op addresses layers by index after hiding (indexes do not shift)", () => {
    const r = ok(scene(), [{ op: "setLayerHidden", layer: 0, hidden: true }, { op: "setLayerName", layer: 0, name: "A" }]);
    expect(r.state.layers[0]).toMatchObject({ hidden: true, name: "A" });
  });
});

describe("path polygons", () => {
  const PATH = "M0 0 H10 V10 H0 Z";
  it("addPolygon with a path stores the path and its flattened outline", () => {
    const r = ok(scene(), [{ op: "addPolygon", name: " Box ", path: PATH }]);
    expect(r.state.polygons).toEqual([{ id: scene().nextId, name: "Box", points: SQ, path: PATH, fillRule: "nonzero" }]);
    const p = toPreset(r.state);
    expect(p.ok && p.preset.polygons).toEqual([{ name: "Box", path: PATH, fillRule: "nonzero" }]);
  });
  it("addPolygon refuses a bad path with the position, a path with several outlines, and a missing one", () => {
    expect(fails(scene(), [{ op: "addPolygon", name: "P", path: "M0 0 L1 x" }])[0].message).toBe("bad path: Expected a number, found 'x' at character 9");
    expect(fails(scene(), [{ op: "addPolygon", name: "P", path: "M0 0 L1 0 L1 1 Z M5 5 L6 5 L6 6 Z" }])[0].message).toMatch(/^bad path: Only one outline/);
    expect(fails(scene(), [{ op: "addPolygon", name: "P" } as Edit])[0].message).toBe("give points or a path");
  });
  it("setPolygon with a path makes a points polygon a path polygon, and points make it a points polygon again", () => {
    const s = withPoly();
    const r = ok(s, [{ op: "setPolygon", name: "Star", path: PATH }]);
    expect(r.state.polygons[0]).toMatchObject({ name: "Star", path: PATH, points: SQ });
    expect(r.state.polygons[0]).toEqual(step(s, { type: "setPolygonPath", id: s.polygons[0].id, path: PATH }).polygons[0]);
    const back = ok(r.state, [{ op: "setPolygon", name: "Star", points: TRI }]).state.polygons[0];
    expect(back.path).toBeUndefined();
    expect(back.points).toEqual(TRI);
    expect("path" in back).toBe(false);
  });
  it("setPolygon with a bad path is refused and the same path changes nothing", () => {
    const s = ok(withPoly(), [{ op: "setPolygon", name: "Star", path: PATH }]).state;
    expect(fails(s, [{ op: "setPolygon", name: "Star", path: "M0 0 L" }])[0].message).toMatch(/^bad path: /);
    const r = ok(s, [{ op: "setPolygon", name: "Star", path: PATH }]);
    expect(r.state).toBe(s);
    expect(r.warnings).toEqual(["The edits changed nothing: the scene already had these values."]);
  });
  it("a layer can draw a path polygon, and the frame evaluates", () => {
    const r = ok(scene(), [{ op: "addPolygon", name: "Box", path: PATH }, { op: "setShape", layer: 0, shape: "custom", polygon: "Box" }]);
    expect(computeFrame(r.state).ok).toBe(true);
  });
});

describe("the cell-layer ceiling", () => {
  // scene() has 3 layers, so 500 x 1000 x 3 is exactly the ceiling of 1,500,000
  it("allows exactly the ceiling and refuses one column over, with the numbers and what to reduce", () => {
    ok(scene(), [{ op: "setGrid", cols: 500, rows: 1000 }]);
    const errors = fails(scene(), [{ op: "setGrid", cols: 501, rows: 1000 }]);
    expect(errors).toEqual([
      { index: 0, message: "Too much work: 501 x 1,000 cells x 3 layers = 1,503,000 cell-layers; the limit is 1,500,000. Use a smaller grid or fewer layers." },
    ]);
  });

  it("refuses an addLayer that goes over, and names that operation", () => {
    const big = ok(scene(), [{ op: "setGrid", cols: 500, rows: 1000 }]);
    if (!big.ok) return;
    const errors = fails(big.state, [{ op: "setSeed", seed: 1 }, { op: "addLayer" }]);
    expect(errors[0].index).toBe(1);
    expect(errors[0].message).toContain("x 4 layers = 2,000,000 cell-layers");
  });

  it("judges the finished batch, so a big intermediate state is fine if the end is within the ceiling", () => {
    // 1000 x 1000 x 3 layers is 3M in the middle; 1000 x 1000 x 1 layer is 1M at the end
    ok(scene(), [{ op: "setGrid", cols: 1000, rows: 1000 }, { op: "removeLayer", layer: 2 }, { op: "removeLayer", layer: 1 }]);
  });

  it("is not stopped by a grid over 100 x 100", () => {
    const r = ok(scene(), [{ op: "setGrid", cols: 150, rows: 150 }]);
    expect(r.ok && r.state.colsText).toBe("150");
  });
});
