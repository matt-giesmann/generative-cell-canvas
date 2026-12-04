import { describe, it, expect } from "vitest";
import { reducer, initialState, toSceneSpec, toSliderValues, parseSceneJson, type EditorState } from "./editorState";
import { PRESET_LIMITS, SHIPPED_PRESETS, type Preset } from "@gcc/core";
import { computeFrame } from "../evaluate";
import { toPreset } from "./toPreset";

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
    const ids = [...s.layers.map((l) => l.id), ...s.sliders.map((x) => x.id)];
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
