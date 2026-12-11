import { describe, expect, it } from "vitest";
import { initialState, reducer, type EditorState } from "./editorState";
import { toPreset } from "./toPreset";

const start = (): EditorState => initialState();

describe("toPreset", () => {
  it("turns the editor state into a valid preset with the given name", () => {
    const r = toPreset(start(), "Mine");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.preset.name).toBe("Mine");
      expect(r.preset.grid).toEqual({ kind: "square", cols: 20, rows: 20 });
      expect(r.preset.seed).toBe(1);
      expect(r.preset.layers).toHaveLength(2);
      expect(r.preset.sliders).toEqual([]);
    }
  });

  it("leaves the name out when none is given", () => {
    const r = toPreset(start());
    expect(r.ok && "name" in r.preset).toBe(false);
  });

  it("drops blank formulas", () => {
    let s = reducer(start(), { type: "setFormula", index: 0, property: "size", text: "   " });
    s = reducer(s, { type: "setFormula", index: 0, property: "rotation", text: "pi / 4" });
    const r = toPreset(s);
    expect(r.ok && r.preset.layers[0].formulas.size).toBeUndefined();
    expect(r.ok && r.preset.layers[0].formulas.rotation).toBe("pi / 4");
  });

  it("saves the grid size that is shown, and refuses empty or non-numeric size text", () => {
    const big = reducer(reducer(start(), { type: "setCols", text: "500" }), { type: "setRows", text: "2" });
    const r = toPreset(big);
    expect(r.ok && r.preset.grid.cols).toBe(500);
    expect(toPreset(reducer(start(), { type: "setRows", text: "" }))).toEqual({
      ok: false,
      errors: ["Rows must be a number from 1 to 10000"],
    });
  });

  it("ignores blank slider names and lets a later duplicate win, as evaluation does", () => {
    let s = reducer(start(), { type: "addSlider" });
    s = reducer(s, { type: "addSlider" });
    s = reducer(s, { type: "addSlider" });
    s = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { name: "  " } });
    s = reducer(s, { type: "updateSlider", id: s.sliders[1].id, patch: { name: "dup", value: 0.1 } });
    s = reducer(s, { type: "updateSlider", id: s.sliders[2].id, patch: { name: "dup", value: 0.9 } });
    const r = toPreset(s);
    expect(r.ok && r.preset.sliders).toEqual([{ name: "dup", value: 0.9, min: 0, max: 1, step: 0.01 }]);
  });

  it("refuses a state that cannot be a valid preset and says why", () => {
    let s = reducer(start(), { type: "addSlider" });
    s = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { name: "sin" } });
    const r = toPreset(s);
    expect(r).toEqual({ ok: false, errors: ["sliders[0].name: Slider name 'sin' is reserved"] });
  });
});

describe("toPreset layer names", () => {
  it("emits a trimmed name and omits a blank one", () => {
    let s = reducer(start(), { type: "setLayerName", index: 0, name: "  Eyes  " });
    s = reducer(s, { type: "setLayerName", index: 1, name: "   " });
    const r = toPreset(s);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.preset.layers[0].name).toBe("Eyes");
      expect("name" in r.preset.layers[1]).toBe(false);
    }
  });

  it("reports a name that is too long", () => {
    const s = reducer(start(), { type: "setLayerName", index: 0, name: "x".repeat(41) });
    expect(toPreset(s)).toEqual({ ok: false, errors: ["layers[0].name: is too long (the limit is 40 characters)"] });
  });
});
