import { describe, expect, it } from "vitest";
import { PRESET_LIMITS, type Preset } from "@gcc/core";
import { initialState, parseSceneJson, reducer, toSceneSpec, validateEquationName, type EditorState } from "./editorState";
import { toPreset } from "./toPreset";
import { computeFrame } from "../evaluate";
import { applyEdits } from "./agentEdits";
import { step } from "./editorState";

const start = (): EditorState => initialState();
const withEq = (s: EditorState, name: string, formula: string): EditorState => {
  const a = reducer(s, { type: "addEquation" });
  const id = a.equations[a.equations.length - 1].id;
  return reducer(a, { type: "updateEquation", id, patch: { name, formula } });
};

describe("equation actions", () => {
  it("starts with none", () => expect(start().equations).toEqual([]));

  it("addEquation adds a row with a unique default name and counts a revision", () => {
    let s = reducer(start(), { type: "addEquation" });
    expect(s.equations).toEqual([{ id: expect.any(Number), name: "eq1", formula: "" }]);
    expect(s.revision).toBe(start().revision + 1);
    expect(s.lastSource).toBe("user");
    s = reducer(s, { type: "addEquation" });
    expect(s.equations.map((e) => e.name)).toEqual(["eq1", "eq2"]);
    expect(new Set(s.equations.map((e) => e.id)).size).toBe(2);
  });

  it("the default name avoids sliders and existing equations", () => {
    let s = reducer(start(), { type: "addSlider" });
    s = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { name: "eq1" } });
    s = reducer(s, { type: "addEquation" });
    expect(s.equations[0].name).toBe("eq2");
  });

  it("addEquation does nothing at the limit", () => {
    let s = start();
    for (let i = 0; i < PRESET_LIMITS.equations; i++) s = reducer(s, { type: "addEquation" });
    expect(s.equations).toHaveLength(PRESET_LIMITS.equations);
    expect(reducer(s, { type: "addEquation" })).toBe(s);
  });

  it("updateEquation edits name and formula without rewriting uses; no change returns the same state", () => {
    let s = withEq(start(), "n", "u");
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "n" });
    const id = s.equations[0].id;
    const t = reducer(s, { type: "updateEquation", id, patch: { name: "m" } });
    expect(t.equations[0].name).toBe("m");
    expect(t.layers[0].formulas.size).toBe("n");
    expect(reducer(s, { type: "updateEquation", id, patch: { name: "n", formula: "u" } })).toBe(s);
    expect(reducer(s, { type: "updateEquation", id: 9999, patch: { name: "x" } })).toBe(s);
  });

  it("removeEquation removes by id", () => {
    const s = withEq(start(), "n", "u");
    const t = reducer(s, { type: "removeEquation", id: s.equations[0].id });
    expect(t.equations).toEqual([]);
    expect(t.revision).toBe(s.revision + 1);
    expect(reducer(t, { type: "removeEquation", id: 1234 })).toBe(t);
  });
});

describe("renameEquation", () => {
  const scene = () => {
    let s = withEq(start(), "n", "noise(u, v)");
    s = withEq(s, "m", "n * 2 + sin(n)");
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "n + 1e5" });
    s = reducer(s, { type: "setFormula", index: 1, property: "rotation", text: "m * n" });
    return s;
  };

  it("renames and rewrites uses in layer formulas and other equations in one action", () => {
    const s = scene();
    const t = reducer(s, { type: "renameEquation", id: s.equations[0].id, name: "wave" });
    expect(t.equations.map((e) => e.name)).toEqual(["wave", "m"]);
    expect(t.equations[1].formula).toBe("wave * 2 + sin(wave)");
    expect(t.layers[0].formulas.size).toBe("wave + 1e5");
    expect(t.layers[1].formulas.rotation).toBe("m * wave");
    expect(t.revision).toBe(s.revision + 1);
    expect(t.lastSource).toBe("user");
  });

  it("leaves untouched layers and formulas as the same objects", () => {
    const s = scene();
    const t = reducer(s, { type: "renameEquation", id: s.equations[0].id, name: "wave" });
    expect(t.layers[2]).toBe(s.layers[2]);
  });

  it("the picture is unchanged by a rename", () => {
    const s = scene();
    const t = reducer(s, { type: "renameEquation", id: s.equations[0].id, name: "wave" });
    const a = computeFrame(s);
    const b = computeFrame(t);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(b.frame.scene).toEqual(a.frame.scene);
  });

  it("returns the same state when invalid or unchanged", () => {
    let s = scene();
    s = reducer(s, { type: "addSlider" });
    const sliderName = s.sliders[0].name;
    const id = s.equations[0].id;
    for (const name of ["", "a b", "1x", "sin", "t", "m", sliderName, "n"]) {
      expect(reducer(s, { type: "renameEquation", id, name })).toBe(s);
    }
    expect(reducer(s, { type: "renameEquation", id: 9999, name: "zz" })).toBe(s);
  });
});

describe("validateEquationName", () => {
  it("returns null for a valid, new or unchanged name and a message otherwise", () => {
    let s = withEq(start(), "n", "u");
    s = withEq(s, "m", "v");
    s = reducer(s, { type: "addSlider" });
    const id = s.equations[0].id;
    expect(validateEquationName(s, id, "wave")).toBeNull();
    expect(validateEquationName(s, id, "n")).toBeNull();
    expect(validateEquationName(s, id, "m")).toMatch(/already/i);
    expect(validateEquationName(s, id, s.sliders[0].name)).toMatch(/slider/i);
    expect(validateEquationName(s, id, "a b")).toMatch(/invalid/i);
    expect(validateEquationName(s, id, "sin")).toMatch(/reserved/i);
    expect(validateEquationName(s, id, "")).toMatch(/name/i);
    expect(validateEquationName(s, 9999, "zz")).not.toBeNull();
  });
});

describe("equations in the scene, preset and frame", () => {
  it("toSceneSpec skips blank-named and blank-formula equations and omits an empty list", () => {
    let s = reducer(start(), { type: "addEquation" });
    expect(toSceneSpec(s).equations).toBeUndefined();
    s = withEq(s, "n", "u * 2");
    s = withEq(s, "", "v");
    expect(toSceneSpec(s).equations).toEqual([{ name: "n", formula: "u * 2" }]);
  });

  it("toPreset carries equations and omits the empty list", () => {
    const plain = toPreset(start());
    expect(plain.ok && "equations" in plain.preset).toBe(false);
    const s = withEq(start(), "n", "u");
    const r = toPreset(s);
    expect(r.ok && r.preset.equations).toEqual([{ name: "n", formula: "u" }]);
  });

  it("loadPreset takes equations, new ids, and the empty case clears them", () => {
    const base = toPreset(withEq(start(), "n", "u"));
    if (!base.ok) throw new Error("preset");
    const s = reducer(start(), { type: "loadPreset", preset: base.preset });
    expect(s.equations).toEqual([{ id: expect.any(Number), name: "n", formula: "u" }]);
    const ids = [...s.layers.map((l) => l.id), ...s.sliders.map((x) => x.id), s.equations[0].id];
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((i) => i < s.nextId)).toBe(true);
    const cleared = reducer(s, { type: "loadPreset", preset: { ...base.preset, equations: undefined } as Preset });
    expect(cleared.equations).toEqual([]);
  });

  it("loadScene takes the scene's equations", () => {
    const s0 = withEq(start(), "old", "1");
    const parsed = parseSceneJson(JSON.stringify({ layers: [{ shape: "polygon" }], equations: [{ name: "n", formula: "u" }] }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const s = reducer(s0, { type: "loadScene", scene: parsed.scene });
    expect(s.equations.map(({ name, formula }) => ({ name, formula }))).toEqual([{ name: "n", formula: "u" }]);
    expect(s.equations[0].id).toBeLessThan(s.nextId);
    const none = reducer(s, { type: "loadScene", scene: { background: s.background, layers: [] } });
    expect(none.equations).toEqual([]);
  });

  it("an equation changes the frame and an unused blank row is not an error", () => {
    let s = reducer(start(), { type: "addEquation" });
    expect(computeFrame(s).ok).toBe(true);
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "eq1" });
    const r = computeFrame(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/eq1/);
  });

  it("an equation reaches the picture and reports its own error", () => {
    let s = withEq(start(), "n", "0.9");
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "n" });
    const ok = computeFrame(s);
    expect(ok.ok).toBe(true);
    const bad = computeFrame(reducer(s, { type: "updateEquation", id: s.equations[0].id, patch: { formula: "u +" } }));
    expect(bad.ok).toBe(false);
    if (!bad.ok) {
      expect(bad.equation).toBe("n");
      expect(bad.layerIndex).toBeUndefined();
      expect(bad.error).toMatch(/^equation n: /);
      expect(bad.formula).toMatchObject({ equation: "n" });
      expect(typeof bad.formula?.start).toBe("number");
    }
  });

  it("cycles and duplicate names carry the equation name", () => {
    let s = withEq(start(), "a", "b");
    s = withEq(s, "b", "a");
    const cyc = computeFrame(s);
    expect(!cyc.ok && cyc.equation).toBeDefined();
    const dup = computeFrame(reducer(s, { type: "updateEquation", id: s.equations[1].id, patch: { name: "a" } }));
    expect(!dup.ok && dup.equation).toBe("a");
    expect(!dup.ok && dup.layerIndex).toBeUndefined();
  });

  it("warns when an equation is not finite for some cells", () => {
    let s = withEq(start(), "n", "1 / 0");
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "n" });
    const r = computeFrame(s);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.frame.warnings.some((w) => /^equation n: 400 of 400 cells were not finite numbers/.test(w))).toBe(true);
  });
});

describe("parseSceneJson equations", () => {
  it("accepts a list of name and formula", () => {
    const r = parseSceneJson(JSON.stringify({ layers: [], equations: [{ name: "n", formula: "u" }] }));
    expect(r.ok && r.scene.equations).toEqual([{ name: "n", formula: "u" }]);
  });
  it("rejects bad shapes with a clear message", () => {
    const bad = (equations: unknown) => parseSceneJson(JSON.stringify({ layers: [], equations }));
    expect(bad("x")).toEqual({ ok: false, error: "Scene 'equations' must be a list of { name, formula }" });
    expect(bad([5])).toEqual({ ok: false, error: "Equation 1 must be an object" });
    expect(bad([{ name: 1, formula: "u" }])).toEqual({ ok: false, error: "Equation 1: name must be text" });
    expect(bad([{ name: "n" }])).toEqual({ ok: false, error: "Equation 1: formula must be text" });
  });
  it("round-trips through toSceneSpec", () => {
    const s = withEq(start(), "n", "u");
    const r = parseSceneJson(JSON.stringify(toSceneSpec(s)));
    expect(r.ok && r.scene.equations).toEqual([{ name: "n", formula: "u" }]);
  });
});

describe("agent undo and no-op detection", () => {
  it("undo restores equations", () => {
    const s = withEq(start(), "n", "u");
    const preset = toPreset(start());
    if (!preset.ok) throw new Error("p");
    const a = reducer(s, { type: "applyAgentPreset", requestId: "r", preset: preset.preset });
    expect(a.equations).toEqual([]);
    const u = reducer(a, { type: "undoAgent" });
    expect(u.equations).toEqual(s.equations);
  });

  it("applyEdits sees an equation difference as a change", () => {
    const s = withEq(start(), "n", "u");
    const changed = (working: EditorState) => applyEdits(s, [{ op: "setSeed", seed: 1 } as never], (st, a) => (a.type === "setSeed" ? working : step(st, a)));
    const r = changed({ ...s, equations: s.equations.map((e) => ({ ...e, formula: "v" })) });
    expect(r.ok && r.state !== s).toBe(true);
    const same = changed({ ...s, equations: s.equations.map((e) => ({ ...e })) });
    expect(same.ok && same.state === s).toBe(true);
  });
});
