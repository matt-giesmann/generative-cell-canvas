import { describe, it, expect } from "vitest";
import { reducer, initialState, toSceneSpec, toSliderValues, parseSceneJson, type EditorState } from "./editorState";
import { PRESET_LIMITS, SHIPPED_PRESETS, type Preset } from "@gcc/core";
import { computeFrame } from "../evaluate";
import { toPreset } from "./toPreset";
import type { Edit } from "@gcc/bridge";

const start = (): EditorState => initialState();

describe("initialState", () => {
  it("is the first preset on a 20x20 square grid", () => {
    const s = start();
    expect(s.gridKind).toBe("square");
    expect(s.colsText).toBe("20");
    expect(s.rowsText).toBe("20");
    expect(s.seed).toBe(1);
    expect(s.layers).toHaveLength(2);
    expect(s.layers.every((l) => l.shape === "polygon")).toBe(true);
    expect(s.selected).toBe(0);
    expect(s.sliders).toEqual([]);
    expect(new Set(s.layers.map((l) => l.id)).size).toBe(2);
  });
});

describe("shipped presets as the starting scene", () => {
  it("has the four shipped presets", () => {
    expect(SHIPPED_PRESETS.map((p) => p.name)).toEqual([
      "Hexagon rings (square grid)",
      "Honeycomb (flat-top hex grid)",
      "Honeycomb (pointy-top hex grid)",
      "Noise field (with sliders)",
    ]);
    expect(SHIPPED_PRESETS[1].layers.map((l) => l.shape)).toEqual(["polygon", "circle"]);
    expect(SHIPPED_PRESETS[2].layers[0].formulas.rotation).toBe("pi / 6");
  });

  it("initialState layers and background equal the first shipped preset", () => {
    const s = start();
    expect(s.layers.map(({ shape, formulas }) => ({ shape, formulas }))).toEqual(SHIPPED_PRESETS[0].layers);
    expect(s.background).toEqual(SHIPPED_PRESETS[0].background);
  });
});

describe("editor limits (defence in depth)", () => {
  it("ignores addLayer at the preset layer limit", () => {
    let s = start();
    for (let i = 0; i < PRESET_LIMITS.layers + 5; i++) s = reducer(s, { type: "addLayer" });
    expect(s.layers).toHaveLength(PRESET_LIMITS.layers);
    expect(reducer(s, { type: "addLayer" })).toBe(s);
  });

  it("ignores addSlider at the preset slider limit", () => {
    let s = start();
    for (let i = 0; i < PRESET_LIMITS.sliders + 5; i++) s = reducer(s, { type: "addSlider" });
    expect(s.sliders).toHaveLength(PRESET_LIMITS.sliders);
    expect(reducer(s, { type: "addSlider" })).toBe(s);
  });

  it("loadPreset writes the clamped grid size, so screen, draft and export agree", () => {
    const wide: Preset = { ...SHIPPED_PRESETS[0], grid: { kind: "square", cols: 300, rows: 150 } };
    const s = reducer(start(), { type: "loadPreset", preset: wide });
    expect([s.colsText, s.rowsText]).toEqual(["100", "100"]);
  });
});

describe("loadPreset", () => {
  const preset: Preset = {
    version: 1,
    name: "P",
    grid: { kind: "hex-pointy", cols: 7, rows: 9 },
    seed: 42,
    background: { hue: 1, saturation: 0.2, lightness: 0.3 },
    layers: [{ shape: "circle", formulas: { size: "k1" } }, { shape: "polygon", formulas: {} }],
    sliders: [{ name: "k1", value: 0.25, min: 0, max: 2, step: 0.25 }],
  };

  it("replaces grid, seed, background, layers and sliders, and resets the selection", () => {
    let s = reducer(start(), { type: "selectLayer", index: 1 });
    s = reducer(s, { type: "loadPreset", preset });
    expect([s.gridKind, s.colsText, s.rowsText, s.seed]).toEqual(["hex-pointy", "7", "9", 42]);
    expect(s.background).toEqual(preset.background);
    expect(s.layers.map(({ shape, formulas }) => ({ shape, formulas }))).toEqual(preset.layers);
    expect(s.sliders.map(({ id: _id, ...rest }) => rest)).toEqual(preset.sliders);
    expect(s.selected).toBe(0);
  });

  it("gives every layer and slider a fresh unique id and advances nextId", () => {
    const before = start();
    const s = reducer(before, { type: "loadPreset", preset });
    const ids = [...s.layers.map((l) => l.id), ...s.sliders.map((x) => x.id), ...s.equations.map((x) => x.id)];
    expect(new Set(ids).size).toBe(3);
    expect(Math.min(...ids)).toBeGreaterThanOrEqual(before.nextId);
    expect(s.nextId).toBe(Math.max(...ids) + 1);
  });

  it("copies the preset, so later edits never touch it", () => {
    const before = JSON.stringify(preset);
    let s = reducer(start(), { type: "loadPreset", preset });
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "0.1" });
    s = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { value: 1 } });
    s = reducer(s, { type: "setBackground", patch: { hue: 99 } });
    expect(JSON.stringify(preset)).toBe(before);
  });

  it("restores the exact shipped presets (state to preset round trip)", () => {
    for (const p of SHIPPED_PRESETS) {
      const s = reducer(start(), { type: "loadPreset", preset: p });
      const back = toPreset(s, p.name);
      expect(back).toEqual({ ok: true, preset: p });
    }
  });
});

describe("grid, seed and background actions", () => {
  it("sets the grid kind, columns, rows and seed", () => {
    let s = reducer(start(), { type: "setGridKind", kind: "hex-pointy" });
    s = reducer(s, { type: "setCols", text: "7" });
    s = reducer(s, { type: "setRows", text: "9" });
    s = reducer(s, { type: "setSeed", seed: 42 });
    expect([s.gridKind, s.colsText, s.rowsText, s.seed]).toEqual(["hex-pointy", "7", "9", 42]);
  });

  it("patches the background without losing the other channels", () => {
    const s = reducer(start(), { type: "setBackground", patch: { hue: 10 } });
    expect(s.background).toEqual({ ...start().background, hue: 10 });
  });
});

describe("layer actions", () => {
  it("adds a polygon layer with no formulas and selects it", () => {
    const s = reducer(start(), { type: "addLayer" });
    expect(s.layers).toHaveLength(3);
    expect(s.layers[2]).toMatchObject({ shape: "polygon", formulas: {} });
    expect(s.selected).toBe(2);
    expect(new Set(s.layers.map((l) => l.id)).size).toBe(3);
  });

  it("removes the selected layer and keeps a valid selection", () => {
    let s = reducer(start(), { type: "addLayer" }); // 3 layers, selected 2
    s = reducer(s, { type: "removeLayer", index: 2 });
    expect(s.layers).toHaveLength(2);
    expect(s.selected).toBe(1);
  });

  it("shifts the selection when an earlier layer is removed", () => {
    let s = reducer(start(), { type: "addLayer" }); // selected 2
    const keptId = s.layers[2].id;
    s = reducer(s, { type: "removeLayer", index: 0 });
    expect(s.selected).toBe(1);
    expect(s.layers[s.selected].id).toBe(keptId);
  });

  it("leaves the selection alone when a later layer is removed", () => {
    let s = reducer(start(), { type: "addLayer" });
    s = reducer(s, { type: "selectLayer", index: 0 });
    s = reducer(s, { type: "removeLayer", index: 2 });
    expect(s.selected).toBe(0);
  });

  it("allows removing every layer", () => {
    let s = reducer(start(), { type: "removeLayer", index: 0 });
    s = reducer(s, { type: "removeLayer", index: 0 });
    expect(s.layers).toEqual([]);
    expect(s.selected).toBe(0);
  });

  it("ignores an invalid removal or selection", () => {
    const s = start();
    expect(reducer(s, { type: "removeLayer", index: 9 })).toBe(s);
    expect(reducer(s, { type: "selectLayer", index: -1 })).toBe(s);
    expect(reducer(s, { type: "selectLayer", index: 2 })).toBe(s);
  });

  it("moves a layer and the selection follows it", () => {
    let s = start();
    const [a, b] = s.layers.map((l) => l.id);
    s = reducer(s, { type: "moveLayer", index: 0, delta: 1 });
    expect(s.layers.map((l) => l.id)).toEqual([b, a]);
    expect(s.selected).toBe(1); // the moved layer was selected
    s = reducer(s, { type: "selectLayer", index: 0 });
    s = reducer(s, { type: "moveLayer", index: 1, delta: -1 }); // swaps back; selection (0) was the other layer
    expect(s.layers.map((l) => l.id)).toEqual([a, b]);
    expect(s.selected).toBe(1);
  });

  it("ignores a move past either end", () => {
    const s = start();
    expect(reducer(s, { type: "moveLayer", index: 0, delta: -1 })).toBe(s);
    expect(reducer(s, { type: "moveLayer", index: 1, delta: 1 })).toBe(s);
  });

  it("sets a layer's shape and formulas without mutating the old state", () => {
    const before = start();
    const snapshot = JSON.stringify(before);
    let s = reducer(before, { type: "setShape", index: 1, shape: "circle" });
    s = reducer(s, { type: "setFormula", index: 1, property: "size", text: "0.5" });
    expect(s.layers[1].shape).toBe("circle");
    expect(s.layers[1].formulas.size).toBe("0.5");
    expect(JSON.stringify(before)).toBe(snapshot);
  });
});

describe("slider actions", () => {
  it("adds sliders with unique names, and reuses a freed name", () => {
    let s = reducer(start(), { type: "addSlider" });
    s = reducer(s, { type: "addSlider" });
    expect(s.sliders.map((x) => x.name)).toEqual(["k1", "k2"]);
    s = reducer(s, { type: "removeSlider", id: s.sliders[0].id });
    s = reducer(s, { type: "addSlider" });
    expect(s.sliders.map((x) => x.name).sort()).toEqual(["k1", "k2"]);
  });

  it("starts a slider at 0.5 in 0..1 with step 0.01", () => {
    const s = reducer(start(), { type: "addSlider" });
    expect(s.sliders[0]).toMatchObject({ value: 0.5, min: 0, max: 1, step: 0.01 });
  });

  it("updates a slider by id", () => {
    let s = reducer(start(), { type: "addSlider" });
    const id = s.sliders[0].id;
    s = reducer(s, { type: "updateSlider", id, patch: { name: "wave", value: 0.9 } });
    expect(s.sliders[0]).toMatchObject({ name: "wave", value: 0.9, min: 0 });
  });
});

describe("updateSlider range rules", () => {
  const slider = () => {
    const s = reducer(start(), { type: "addSlider" }); // 0.5 in 0..1, step 0.01
    return { s, id: s.sliders[0].id };
  };
  const upd = (st: EditorState, id: number, patch: object) => reducer(st, { type: "updateSlider", id, patch }).sliders[0];

  it("clamps the value when max shrinks below it", () => {
    const { s, id } = slider();
    expect(upd(s, id, { max: 0.2 })).toMatchObject({ max: 0.2, value: 0.2 });
  });
  it("clamps the value when min rises above it", () => {
    const { s, id } = slider();
    expect(upd(s, id, { min: 0.7 })).toMatchObject({ min: 0.7, value: 0.7 });
  });
  it("ignores a range with min >= max", () => {
    const { s, id } = slider();
    expect(upd(s, id, { min: 1 })).toMatchObject({ min: 0, max: 1, value: 0.5 });
    expect(upd(s, id, { max: 0 })).toMatchObject({ min: 0, max: 1 });
    expect(upd(s, id, { min: 3, max: 2 })).toMatchObject({ min: 0, max: 1 });
  });
  it("accepts a new range given in one patch", () => {
    const { s, id } = slider();
    expect(upd(s, id, { min: 2, max: 4 })).toMatchObject({ min: 2, max: 4, value: 2 });
  });
  it("ignores a step <= 0", () => {
    const { s, id } = slider();
    expect(upd(s, id, { step: 0 }).step).toBe(0.01);
    expect(upd(s, id, { step: -1 }).step).toBe(0.01);
    expect(upd(s, id, { step: 0.5 }).step).toBe(0.5);
  });
  it("leaves name and in-range value patches alone", () => {
    const { s, id } = slider();
    expect(upd(s, id, { name: "wave", value: 0.9 })).toMatchObject({ name: "wave", value: 0.9, min: 0, max: 1, step: 0.01 });
  });
  it("clamps a value patch that is outside the range", () => {
    const { s, id } = slider();
    expect(upd(s, id, { value: 5 }).value).toBe(1);
    expect(upd(s, id, { value: -5 }).value).toBe(0);
  });
});

describe("loadScene", () => {
  it("replaces layers and background, resets the selection, keeps the seed and sliders", () => {
    let s = reducer(start(), { type: "setSeed", seed: 9 });
    s = reducer(s, { type: "addSlider" });
    s = reducer(s, { type: "selectLayer", index: 1 });
    const oldIds = s.layers.map((l) => l.id);
    s = reducer(s, {
      type: "loadScene",
      scene: { background: { hue: 1, saturation: 0.2, lightness: 0.3 }, layers: [{ shape: "circle", formulas: { size: "0.4" } }] },
    });
    expect(s.layers).toHaveLength(1);
    expect(s.layers[0]).toMatchObject({ shape: "circle", formulas: { size: "0.4" } });
    expect(oldIds).not.toContain(s.layers[0].id);
    expect(s.background).toEqual({ hue: 1, saturation: 0.2, lightness: 0.3 });
    expect(s.selected).toBe(0);
    expect(s.seed).toBe(9);
    expect(s.sliders).toHaveLength(1);
  });

  it("changes the grid only when the scene carries one", () => {
    const plain = reducer(start(), { type: "loadScene", scene: { background: { hue: 0, saturation: 0, lightness: 0 }, layers: [] } });
    expect([plain.gridKind, plain.colsText, plain.rowsText]).toEqual(["square", "20", "20"]);
    const withGrid = reducer(start(), {
      type: "loadScene",
      scene: { gridKind: "hex-flat", cols: 16, rows: 14, background: { hue: 0, saturation: 0, lightness: 0 }, layers: [] },
    });
    expect([withGrid.gridKind, withGrid.colsText, withGrid.rowsText]).toEqual(["hex-flat", "16", "14"]);
  });

  it("copies formulas so later edits never touch the preset", () => {
    const preset = SHIPPED_PRESETS[0];
    const before = JSON.stringify(preset);
    let s = reducer(start(), { type: "loadScene", scene: preset });
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "0.1" });
    expect(JSON.stringify(preset)).toBe(before);
  });
});

describe("toSceneSpec and toSliderValues", () => {
  it("omits blank formulas and returns copies", () => {
    let s = reducer(start(), { type: "addLayer" });
    s = reducer(s, { type: "setFormula", index: 2, property: "size", text: "0.5" });
    s = reducer(s, { type: "setFormula", index: 2, property: "fillHue", text: "   " });
    const spec = toSceneSpec(s);
    expect(spec.layers[2]).toEqual({ shape: "polygon", formulas: { size: "0.5" } });
    spec.layers[2].formulas!.size = "changed";
    spec.background!.hue = 999;
    expect(s.layers[2].formulas.size).toBe("0.5");
    expect(s.background.hue).not.toBe(999);
  });

  it("maps slider names to values, skipping blank names; the last duplicate wins", () => {
    let s = reducer(start(), { type: "addSlider" });
    s = reducer(s, { type: "addSlider" });
    s = reducer(s, { type: "addSlider" });
    const [a, b, c] = s.sliders.map((x) => x.id);
    s = reducer(s, { type: "updateSlider", id: a, patch: { name: "k", value: 0.1 } });
    s = reducer(s, { type: "updateSlider", id: b, patch: { name: "k", value: 0.7 } });
    s = reducer(s, { type: "updateSlider", id: c, patch: { name: "  ", value: 5 } });
    expect(toSliderValues(s.sliders)).toEqual({ k: 0.7 });
  });

  it("keeps a slider named __proto__ as an own key without touching Object.prototype", () => {
    let s = reducer(start(), { type: "addSlider" });
    s = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { name: "__proto__", value: 0.3 } });
    const values = toSliderValues(s.sliders);
    expect(Object.keys(values)).toEqual(["__proto__"]);
    expect(Object.hasOwn(values, "__proto__")).toBe(true);
    expect(Object.getPrototypeOf(values)).toBeNull();
    expect(({} as Record<string, unknown>).value).toBeUndefined();
    expect(Object.getPrototypeOf({})).toBe(Object.prototype);
    expect(Object.keys(Object.prototype)).toEqual([]);
  });
});

describe("parseSceneJson", () => {
  it("round-trips toSceneSpec", () => {
    const s = start();
    const parsed = parseSceneJson(JSON.stringify(toSceneSpec(s)));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.scene.layers).toEqual(toSceneSpec(s).layers);
      expect(parsed.scene.background).toEqual(s.background);
    }
  });

  it("uses the default background when none is given", () => {
    const parsed = parseSceneJson('{"layers": []}');
    expect(parsed).toMatchObject({ ok: true, scene: { background: { hue: 0, saturation: 0, lightness: 0.07 } } });
  });

  it.each([
    ["not json {", /^Not valid JSON/],
    ["5", /must be an object/i],
    ["[]", /must be an object/i],
    ["{}", /layers/i],
    ['{"layers": {}}', /layers/i],
    ['{"layers": [5]}', /layer 1/i],
    ['{"layers": [{"shape": 3}]}', /layer 1.*shape/i],
    ['{"layers": [{"shape": "polygon", "formulas": 4}]}', /layer 1.*formulas/i],
    ['{"layers": [{"shape": "polygon", "formulas": {"size": 4}}]}', /layer 1.*size.*text/i],
    ['{"background": {"hue": "a"}, "layers": []}', /background/i],
    ['{"background": 5, "layers": []}', /background/i],
  ])("rejects %s", (text, message) => {
    const parsed = parseSceneJson(text);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) expect(parsed.error).toMatch(message);
  });
});

describe("parseSceneJson with a __proto__ formula key", () => {
  const text = '{"layers":[{"shape":"circle","formulas":{"__proto__":"1","size":"0.5"}}]}';

  it("keeps the key as a real entry instead of silently dropping it", () => {
    const r = parseSceneJson(text);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const formulas = r.scene.layers[0].formulas!;
      expect(Object.keys(formulas)).toEqual(["__proto__", "size"]);
      expect(Object.getPrototypeOf(formulas)).toBeNull();
    }
  });

  it("reaches core, which rejects it as an unknown property", () => {
    const r = parseSceneJson(text);
    if (!r.ok) throw new Error("should parse");
    const frame = computeFrame(reducer(start(), { type: "loadScene", scene: r.scene }));
    expect(frame.ok).toBe(false);
    expect(!frame.ok && frame.error).toMatch(/Unknown property '__proto__'/);
  });
});

const CONTENT_KEYS = ["gridKind", "colsText", "rowsText", "seed", "background", "layers", "sliders", "equations", "polygons", "guides"] as const;
const content = (s: EditorState) => Object.fromEntries(CONTENT_KEYS.map((k) => [k, s[k]]));
const deepFreeze = <T,>(o: T): T => {
  if (o && typeof o === "object") {
    Object.freeze(o);
    for (const v of Object.values(o)) deepFreeze(v);
  }
  return o;
};
const withSlider = (): EditorState => reducer(start(), { type: "addSlider" });
const pushPreset = (state: EditorState, preset: Preset, requestId = "r1", baseRevision?: number) =>
  reducer(state, { type: "applyAgentPreset", requestId, preset, ...(baseRevision !== undefined ? { baseRevision } : {}) });

describe("revision counter", () => {
  it("starts at 0, with no agent undo and no outcome", () => {
    const s = start();
    expect(s.revision).toBe(0);
    expect(s.agentUndo).toBeNull();
    expect(s.agentOutcome).toBeNull();
  });

  it("bumps by exactly 1 for a changed seed, a formula, an added layer and a loaded preset", () => {
    let s = start();
    s = reducer(s, { type: "setSeed", seed: 5 });
    expect(s.revision).toBe(1);
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "0.4" });
    expect(s.revision).toBe(2);
    s = reducer(s, { type: "addLayer" });
    expect(s.revision).toBe(3);
    s = reducer(s, { type: "loadPreset", preset: SHIPPED_PRESETS[1] });
    expect(s.revision).toBe(4);
  });

  it("does not change for selectLayer, the same seed, or an ignored action", () => {
    const s = start();
    expect(reducer(s, { type: "selectLayer", index: 1 }).revision).toBe(0);
    expect(reducer(s, { type: "setSeed", seed: s.seed }).revision).toBe(0);
    expect(reducer(s, { type: "removeLayer", index: 99 }).revision).toBe(0);
  });

  it("counts a slider patch that updateSlider ignores as a change (the sliders array is rebuilt; documented)", () => {
    const s = withSlider();
    const bad = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { min: 5, max: 1 } });
    expect(bad.sliders[0]).toEqual(s.sliders[0]);
    expect(bad.revision).toBe(s.revision + 1);
  });
});

describe("applyAgentPreset", () => {
  it("has the effect of loadPreset, plus an outcome, an undo record and one revision", () => {
    const s0 = withSlider();
    const preset = SHIPPED_PRESETS[3];
    const loaded = reducer(s0, { type: "loadPreset", preset });
    const s = pushPreset(s0, preset, "req-7");
    expect(content(s)).toEqual(content(loaded));
    expect(s.selected).toBe(0);
    expect(s.nextId).toBe(loaded.nextId);
    expect(s.loadCount).toBe(s0.loadCount); // an agent load must not remount the Scene panel
    expect(s.layers[0].id).toBe(s0.nextId); // ids continue from nextId
    expect(s.revision).toBe(s0.revision + 1);
    expect(s.agentOutcome).toEqual({ requestId: "req-7", ok: true, applied: 1, warnings: [] });
    expect(s.agentUndo).toEqual({ before: content(s0), afterRevision: s.revision });
  });

  it("clamps a grid over 100 x 100 like an import and says so", () => {
    const wide: Preset = { ...SHIPPED_PRESETS[0], grid: { kind: "square", cols: 150, rows: 20 } };
    const s = pushPreset(start(), wide);
    expect(s.colsText).toBe("100");
    expect(s.agentOutcome).toMatchObject({
      ok: true,
      warnings: ["The editor shows grids up to 100 x 100, so the grid is drawn at that size."],
    });
  });

  it("with a stale baseRevision changes nothing but the outcome", () => {
    const s0 = reducer(start(), { type: "setSeed", seed: 9 });
    const s = pushPreset(s0, SHIPPED_PRESETS[1], "r2", s0.revision - 1);
    expect(s.layers).toBe(s0.layers);
    expect(s.sliders).toBe(s0.sliders);
    expect(s.background).toBe(s0.background);
    expect(s.revision).toBe(s0.revision);
    expect(s.agentUndo).toBe(s0.agentUndo);
    expect(s.agentOutcome).toMatchObject({ requestId: "r2", ok: false, code: "stale_revision", currentRevision: s0.revision });
    expect((s.agentOutcome as { errors: unknown[] }).errors).toHaveLength(1);
  });

  it("applies with a matching baseRevision and with none", () => {
    const s0 = reducer(start(), { type: "setSeed", seed: 9 });
    expect(pushPreset(s0, SHIPPED_PRESETS[1], "a", s0.revision).agentOutcome).toMatchObject({ ok: true });
    expect(pushPreset(s0, SHIPPED_PRESETS[1], "b").agentOutcome).toMatchObject({ ok: true });
  });

  it("is pure: the same input twice gives equal results and a frozen input is not mutated", () => {
    const s0 = deepFreeze(withSlider());
    const preset = deepFreeze(structuredClone(SHIPPED_PRESETS[3]));
    expect(pushPreset(s0, preset)).toEqual(pushPreset(s0, preset));
    expect(() => reducer(pushPreset(s0, preset), { type: "undoAgent" })).not.toThrow();
  });
});

describe("agent undo", () => {
  it("restores the content before the push, clears the record, bumps revision (not loadCount), keeps nextId", () => {
    const s0 = withSlider();
    const s1 = pushPreset(s0, SHIPPED_PRESETS[1]);
    const u = reducer(s1, { type: "undoAgent" });
    expect(content(u)).toEqual(content(s0));
    expect(u.sliders[0].id).toBe(s0.sliders[0].id);
    expect(u.agentUndo).toBeNull();
    expect(u.revision).toBe(s1.revision + 1);
    expect(u.loadCount).toBe(s1.loadCount);
    expect(u.nextId).toBe(s1.nextId);
  });

  it("keeps a valid selected layer and clamps one that no longer exists", () => {
    const s0 = start(); // 2 layers
    const picked = reducer(pushPreset(s0, SHIPPED_PRESETS[1]), { type: "selectLayer", index: 1 });
    const u = reducer(picked, { type: "undoAgent" }); // selecting does not change the revision, so undo is still available
    expect(u.layers).toBe(s0.layers);
    expect(u.selected).toBe(1);
    const one = pushPreset({ ...s0, layers: s0.layers.slice(0, 1) }, SHIPPED_PRESETS[1]);
    expect(reducer({ ...one, selected: 5 }, { type: "undoAgent" }).selected).toBe(0);
  });

  it("coalesces consecutive agent pushes: one undo goes back to before the first", () => {
    const s0 = reducer(start(), { type: "setSeed", seed: 3 });
    const a = pushPreset(s0, SHIPPED_PRESETS[1], "a");
    const b = pushPreset(a, SHIPPED_PRESETS[2], "b");
    expect(b.agentUndo!.before).toEqual(content(s0));
    expect(b.agentUndo!.afterRevision).toBe(b.revision);
    expect(content(reducer(b, { type: "undoAgent" }))).toEqual(content(s0));
  });

  it("does not coalesce across a user edit: the snapshot is the post-user state", () => {
    const a = pushPreset(start(), SHIPPED_PRESETS[1], "a");
    const edited = reducer(a, { type: "setSeed", seed: 77 });
    const b = pushPreset(edited, SHIPPED_PRESETS[2], "b");
    expect(b.agentUndo!.before).toEqual(content(edited));
    expect(content(reducer(b, { type: "undoAgent" }))).toEqual(content(edited));
  });

  it("is a no-op once the user has edited after the push", () => {
    const a = pushPreset(start(), SHIPPED_PRESETS[1]);
    const edited = reducer(a, { type: "setFormula", index: 0, property: "size", text: "0.1" });
    expect(reducer(edited, { type: "undoAgent" })).toBe(edited);
  });

  it("is a no-op with nothing to undo", () => {
    const s = start();
    expect(reducer(s, { type: "undoAgent" })).toBe(s);
  });

  it("invariant: after an agent action that changed content, agentUndo.afterRevision equals revision", () => {
    let s = withSlider();
    for (const p of SHIPPED_PRESETS) {
      s = pushPreset(s, p);
      expect(s.agentUndo!.afterRevision).toBe(s.revision);
    }
  });
});

describe("applyAgentEdits", () => {
  const edit = (state: EditorState, edits: Edit[], requestId = "e1", baseRevision?: number) =>
    reducer(state, { type: "applyAgentEdits", requestId, edits, ...(baseRevision !== undefined ? { baseRevision } : {}) });
  const seedTo = (n: number): Edit => ({ op: "setSeed", seed: n });

  it("applies the batch with one revision bump, an outcome with the count, and an undo record", () => {
    const s0 = reducer(start(), { type: "selectLayer", index: 1 });
    const s = edit(s0, [seedTo(5), { op: "setFormula", layer: 0, property: "size", formula: "0.2" }, { op: "addLayer" }], "req-3");
    expect(s.seed).toBe(5);
    expect(s.layers).toHaveLength(3);
    expect(s.revision).toBe(s0.revision + 1);
    expect(s.agentOutcome).toEqual({ requestId: "req-3", ok: true, applied: 3, warnings: [] });
    expect(s.agentUndo).toEqual({ before: content(s0), afterRevision: s.revision });
    expect(s.selected).toBe(1); // the user's tab does not move
    expect(s.loadCount).toBe(s0.loadCount);
  });

  it("with a stale baseRevision changes nothing but the outcome", () => {
    const s0 = reducer(start(), { type: "setSeed", seed: 9 });
    const s = edit(s0, [seedTo(5)], "r2", s0.revision - 1);
    expect(s.layers).toBe(s0.layers);
    expect(s.seed).toBe(9);
    expect(s.revision).toBe(s0.revision);
    expect(s.agentUndo).toBe(s0.agentUndo);
    expect(s.agentOutcome).toMatchObject({ requestId: "r2", ok: false, code: "stale_revision", currentRevision: s0.revision });
    expect(edit(s0, [seedTo(5)], "r3", s0.revision).agentOutcome).toMatchObject({ ok: true });
  });

  it("an invalid batch is rejected whole: layers identical by reference, invalid_edit with the index", () => {
    const s0 = withSlider();
    const s = edit(s0, [seedTo(5), { op: "addLayer" }, { op: "setGrid", cols: 101 }], "r4");
    expect(s.layers).toBe(s0.layers);
    expect(s.sliders).toBe(s0.sliders);
    expect(s.seed).toBe(s0.seed);
    expect(s.revision).toBe(s0.revision);
    expect(s.agentUndo).toBe(s0.agentUndo);
    expect(s.agentOutcome).toMatchObject({ requestId: "r4", ok: false, code: "invalid_edit", currentRevision: s0.revision });
    const errors = (s.agentOutcome as { errors: { index?: number; message: string }[] }).errors;
    expect(errors).toHaveLength(1);
    expect(errors[0].index).toBe(2);
  });

  it("a batch that changes nothing makes no revision and no undo, and reports the applied count with a warning", () => {
    const s0 = pushPreset(start(), SHIPPED_PRESETS[1]); // has an undo record
    const s = edit(s0, [seedTo(s0.seed)], "r5");
    expect(s.revision).toBe(s0.revision);
    expect(s.layers).toBe(s0.layers);
    expect(s.agentUndo).toBe(s0.agentUndo);
    expect(s.agentOutcome).toEqual({ requestId: "r5", ok: true, applied: 1, warnings: ["The edits changed nothing: the scene already had these values."] });
  });

  it("coalesces with an agent preset: preset, then edits, then one undo restores the scene before the preset", () => {
    const s0 = reducer(start(), { type: "setSeed", seed: 3 });
    const a = pushPreset(s0, SHIPPED_PRESETS[1], "a");
    const b = edit(a, [seedTo(8)], "b");
    expect(b.agentUndo).toEqual({ before: content(s0), afterRevision: b.revision });
    expect(b.revision).toBe(a.revision + 1);
    const u = reducer(b, { type: "undoAgent" });
    expect(content(u)).toEqual(content(s0));
    expect(u.agentUndo).toBeNull();
  });

  it("does not coalesce across a user edit, and a user edit after the agent removes the undo", () => {
    const a = edit(start(), [seedTo(8)], "a");
    const typed = reducer(a, { type: "setSeed", seed: 77 });
    expect(reducer(typed, { type: "undoAgent" })).toBe(typed);
    const b = edit(typed, [seedTo(9)], "b");
    expect(b.agentUndo!.before).toEqual(content(typed));
  });

  it("two edit batches in a row undo together; ids and nextId stay monotonic", () => {
    const s0 = start();
    const a = edit(s0, [{ op: "addLayer" }], "a");
    const b = edit(a, [{ op: "addSlider", name: "k" }, { op: "addLayer" }], "b");
    const ids = [...b.layers.map((l) => l.id), ...b.sliders.map((x) => x.id)];
    expect(new Set(ids).size).toBe(ids.length);
    expect(b.nextId).toBe(s0.nextId + 3);
    const u = reducer(b, { type: "undoAgent" });
    expect(content(u)).toEqual(content(s0));
    expect(u.nextId).toBe(b.nextId);
  });

  it("is pure: a frozen input is not mutated and the same input gives equal results", () => {
    const s0 = deepFreeze(withSlider());
    const edits = deepFreeze<Edit[]>([seedTo(5), { op: "setSlider", name: s0.sliders[0].name, value: 0.9 }]);
    expect(edit(s0, edits)).toEqual(edit(s0, edits));
  });

  it("invariant: after a changing batch, agentUndo.afterRevision equals revision", () => {
    let s = start();
    for (let i = 0; i < 4; i++) {
      s = edit(s, [seedTo(100 + i)], `r${i}`);
      expect(s.agentUndo!.afterRevision).toBe(s.revision);
    }
  });
});

describe("lastSource", () => {
  it("starts as load", () => {
    expect(start().lastSource).toBe("load");
  });

  it("is user for the editor's own actions that change the content", () => {
    const s = start();
    expect(reducer(s, { type: "setSeed", seed: 5 }).lastSource).toBe("user");
    expect(reducer(s, { type: "setFormula", index: 0, property: "size", text: "0.4" }).lastSource).toBe("user");
    expect(reducer(s, { type: "addLayer" }).lastSource).toBe("user");
    expect(reducer(withSlider(), { type: "setGridKind", kind: "hex-flat" }).lastSource).toBe("user");
  });

  it("is load for loadPreset and loadScene", () => {
    const user = reducer(start(), { type: "setSeed", seed: 5 });
    expect(reducer(user, { type: "loadPreset", preset: SHIPPED_PRESETS[1] }).lastSource).toBe("load");
    expect(reducer(user, { type: "loadScene", scene: { background: { hue: 1, saturation: 2, lightness: 3 }, layers: [{ shape: "polygon" }] } }).lastSource).toBe("load");
  });

  it("is agent for applyAgentPreset and applyAgentEdits, and undo for undoAgent", () => {
    const s0 = start();
    const edited = reducer(s0, { type: "applyAgentEdits", requestId: "a", edits: [{ op: "setSeed", seed: 77 }] });
    expect(edited.lastSource).toBe("agent");
    expect(reducer(edited, { type: "undoAgent" }).lastSource).toBe("undo");
    expect(reducer(start(), { type: "applyAgentPreset", requestId: "b", preset: SHIPPED_PRESETS[2] }).lastSource).toBe("agent");
  });

  it("is kept by a no-op, a selection, a stale agent request and a failed agent edit", () => {
    const user = reducer(start(), { type: "setSeed", seed: 5 });
    expect(reducer(user, { type: "setSeed", seed: 5 }).lastSource).toBe("user");
    const agent = reducer(user, { type: "applyAgentEdits", requestId: "a", edits: [{ op: "setSeed", seed: 6 }] });
    expect(reducer(agent, { type: "selectLayer", index: 1 }).lastSource).toBe("agent");
    expect(reducer(agent, { type: "applyAgentEdits", requestId: "s", edits: [{ op: "setSeed", seed: 9 }], baseRevision: 0 }).lastSource).toBe("agent");
    expect(reducer(agent, { type: "applyAgentEdits", requestId: "n", edits: [{ op: "setSeed", seed: 6 }] }).lastSource).toBe("agent");
    expect(reducer(agent, { type: "undoAgent" }).lastSource).toBe("undo");
    expect(reducer(user, { type: "undoAgent" }).lastSource).toBe("user"); // nothing to undo
  });
});

describe("layer names", () => {
  const preset = (): Preset => ({
    ...structuredClone(SHIPPED_PRESETS[0]),
    layers: [{ shape: "polygon", name: "Eyes", formulas: {} }, { shape: "circle", formulas: {} }],
  });

  it("setLayerName stores the text as typed and bumps the revision", () => {
    const s = reducer(start(), { type: "setLayerName", index: 1, name: "  Mouth " });
    expect(s.layers[1].name).toBe("  Mouth ");
    expect(s.revision).toBe(start().revision + 1);
    expect(s.lastSource).toBe("user");
  });

  it("ignores a missing layer and an unchanged name", () => {
    const named = reducer(start(), { type: "setLayerName", index: 0, name: "A" });
    expect(reducer(named, { type: "setLayerName", index: 5, name: "x" })).toBe(named);
    expect(reducer(named, { type: "setLayerName", index: 0, name: "A" })).toBe(named);
  });

  it("loadPreset and loadScene keep names", () => {
    const loaded = reducer(start(), { type: "loadPreset", preset: preset() });
    expect(loaded.layers.map((l) => l.name)).toEqual(["Eyes", undefined]);
    const scene = reducer(start(), {
      type: "loadScene",
      scene: { background: { hue: 0, saturation: 0, lightness: 0 }, layers: [{ shape: "circle", name: "Dots" }, { shape: "polygon" }] },
    });
    expect(scene.layers.map((l) => l.name)).toEqual(["Dots", undefined]);
  });

  it("toSceneSpec and parseSceneJson carry a non-blank name", () => {
    let s = reducer(start(), { type: "setLayerName", index: 0, name: "Eyes" });
    s = reducer(s, { type: "setLayerName", index: 1, name: "   " });
    const spec = toSceneSpec(s);
    expect(spec.layers[0]).toMatchObject({ name: "Eyes" });
    expect("name" in spec.layers[1]).toBe(false);
    const parsed = parseSceneJson(JSON.stringify(spec));
    expect(parsed.ok && parsed.scene.layers[0].name).toBe("Eyes");
    expect(parseSceneJson('{"layers":[{"shape":"circle","name":5}]}')).toEqual({ ok: false, error: "Layer 1: name must be text" });
  });

  it("a new layer is unnamed", () => {
    expect("name" in reducer(start(), { type: "addLayer" }).layers[2]).toBe(false);
  });
});
