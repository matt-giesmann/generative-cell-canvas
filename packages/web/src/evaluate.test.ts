import { describe, it, expect } from "vitest";
import { computeFrame, inputSizeWarning, sizeWarning, parseDim, canvasSize, MAX_CANVAS_HEIGHT, MAX_PREVIEW_WIDTH, MIN_PREVIEW_WIDTH, SIZE } from "./evaluate";
import { BRIDGE_LIMITS } from "@gcc/bridge";
import { initialState, reducer, type EditorState } from "./state/editorState";

const base = (): EditorState => initialState();
const withFormula = (s: EditorState, index: number, property: string, text: string) =>
  reducer(s, { type: "setFormula", index, property, text });

describe("parseDim", () => {
  it("accepts integers in range", () => {
    expect(parseDim("20")).toEqual({ value: 20, clamped: false, rounded: false });
  });
  it("clamps to 1..10000 (a sanity bound) and reports it, but not at 100", () => {
    expect(parseDim("0")).toMatchObject({ value: 1, clamped: true });
    expect(parseDim("5000")).toMatchObject({ value: 5000, clamped: false });
    expect(parseDim("10000")).toMatchObject({ value: 10000, clamped: false });
    expect(parseDim("10001")).toMatchObject({ value: 10000, clamped: true });
  });
  it("rounds fractions and reports it", () => {
    expect(parseDim("20.5")).toMatchObject({ value: 21, rounded: true, clamped: false });
  });
  it("reports only the clamp, not also the rounding, when both apply", () => {
    expect(parseDim("20000.5")).toEqual({ value: 10000, clamped: true, rounded: false });
    expect(parseDim("0.4")).toEqual({ value: 1, clamped: true, rounded: false });
  });
  it("rejects empty and non-numeric text", () => {
    expect(parseDim("")).toBeNull();
    expect(parseDim("abc")).toBeNull();
    expect(parseDim("  ")).toBeNull();
  });
});

describe("canvasSize", () => {
  it("is 600 wide with the grid's aspect", () => {
    expect(canvasSize({ width: 20, height: 20 })).toEqual({ width: SIZE, height: SIZE, capped: false });
    const s = canvasSize({ width: 28.58, height: 21.5 });
    expect(s.width).toBe(600);
    expect(s.height).toBe(Math.round((600 * 21.5) / 28.58));
  });
  it("caps very tall grids and narrows the canvas to keep the aspect", () => {
    const s = canvasSize({ width: 1, height: 100 });
    expect(s).toEqual({ width: 40, height: MAX_CANVAS_HEIGHT, capped: true });
  });
  it("never returns less than 1 pixel", () => {
    const s = canvasSize({ width: 100, height: 0.001 });
    expect(s.height).toBeGreaterThanOrEqual(1);
  });
});

describe("canvasSize with a target width", () => {
  it("uses the target width instead of SIZE", () => {
    expect(canvasSize({ width: 20, height: 10 }, 1000)).toEqual({ width: 1000, height: 500, capped: false });
    expect(canvasSize({ width: 20, height: 10 }, SIZE)).toEqual(canvasSize({ width: 20, height: 10 }));
  });
  it("clamps the target to 200..2000", () => {
    expect(MIN_PREVIEW_WIDTH).toBe(200);
    expect(MAX_PREVIEW_WIDTH).toBe(2000);
    expect(canvasSize({ width: 10, height: 10 }, 50).width).toBe(200);
    expect(canvasSize({ width: 10, height: 10 }, 9000).width).toBe(2000);
  });
  it("still caps the height and narrows the width", () => {
    expect(canvasSize({ width: 1, height: 100 }, 2000)).toEqual({ width: 40, height: MAX_CANVAS_HEIGHT, capped: true });
  });
});

describe("computeFrame", () => {
  it("computes at the target width when one is given, and at SIZE otherwise", () => {
    const r = computeFrame(base(), 1000);
    const d = computeFrame(base());
    expect(r.ok && r.frame.width).toBe(1000);
    expect(d.ok && d.frame.width).toBe(SIZE);
  });
  it("keeps the height-cap warning with a target width", () => {
    const r = computeFrame({ ...base(), colsText: "1", rowsText: "100" }, 2000);
    expect(r.ok && r.frame.warnings.join()).toMatch(/canvas height limited to 4000/);
  });
  it("shows a single warning for 200.5 columns", () => {
    const r = computeFrame({ ...base(), colsText: "20000.5", rowsText: "1", layers: base().layers.slice(0, 1) });
    expect(r.ok && r.frame.warnings).toEqual(["columns limited to 10000"]);
  });
  it("evaluates the default scene on a 600x600 canvas without warnings", () => {
    const r = computeFrame(base());
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.frame.width).toBe(600);
      expect(r.frame.height).toBe(600);
      expect(r.frame.warnings).toEqual([]);
      expect(r.frame.scene.layers).toHaveLength(2);
      expect(r.frame.grid.cols).toBe(20);
    }
  });

  it("builds hex grids and sizes the canvas to their aspect", () => {
    const s = reducer(reducer(reducer(base(), { type: "setGridKind", kind: "hex-pointy" }), { type: "setCols", text: "16" }), { type: "setRows", text: "14" });
    const r = computeFrame(s);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.frame.grid.kind).toBe("hex");
      expect(r.frame.width).toBe(600);
      expect(r.frame.height).toBe(451);
    }
  });

  it("warns when columns or rows are clamped or rounded, and when the canvas is capped", () => {
    let s = reducer(base(), { type: "setCols", text: "1" });
    s = reducer(s, { type: "setRows", text: "100" });
    let r = computeFrame(s);
    expect(r.ok && r.frame.warnings.join(";")).toMatch(/canvas height limited to 4000 px; width reduced to 40 px/);
    r = computeFrame({ ...reducer(base(), { type: "setCols", text: "20000" }), rowsText: "1", layers: base().layers.slice(0, 1) });
    expect(r.ok && r.frame.warnings).toContain("columns limited to 10000");
    r = computeFrame(reducer(base(), { type: "setRows", text: "20.5" }));
    expect(r.ok && r.frame.warnings).toContain("rows rounded to 21");
  });

  it("reports bad columns and rows as errors", () => {
    const r = computeFrame(reducer(base(), { type: "setCols", text: "" }));
    expect(r).toMatchObject({ ok: false, error: "Columns must be a number from 1 to 10000" });
    expect(computeFrame(reducer(base(), { type: "setRows", text: "x" }))).toMatchObject({ ok: false, error: "Rows must be a number from 1 to 10000" });
  });

  it("locates a formula error by layer and property", () => {
    const r = computeFrame(withFormula(base(), 1, "strokeWidth", "nope"));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.layerIndex).toBe(1);
      expect(r.property).toBe("strokeWidth");
      expect(r.error).toMatch(/layer 2, strokeWidth: .*Unknown variable 'nope'/);
    }
  });

  it("locates an unknown property or shape error by layer", () => {
    let s = reducer(base(), { type: "setShape", index: 0, shape: "heart" });
    let r = computeFrame(s);
    expect(r).toMatchObject({ ok: false, error: "Layer 1: unknown shape 'heart'", layerIndex: 0 });
    s = withFormula(base(), 0, "sparkle", "1");
    r = computeFrame(s);
    expect(r).toMatchObject({ ok: false, layerIndex: 0, property: "sparkle" });
  });

  it("passes sliders to formulas and reports slider errors", () => {
    let s = reducer(base(), { type: "addSlider" }); // k1 = 0.5
    s = withFormula(s, 0, "size", "k1");
    const r = computeFrame(s);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.frame.scene.layers[0].records[0].values.size).toBe(0.5);

    const bad = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { name: "a b" } });
    expect(computeFrame(bad)).toMatchObject({ ok: false, error: "Invalid slider name 'a b'" });
  });

  it("uses the slider value that was set", () => {
    let s = reducer(base(), { type: "addSlider" });
    s = withFormula(s, 0, "size", "k1");
    const before = computeFrame(s);
    s = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { value: 0.8 } });
    const after = computeFrame(s);
    expect(before.ok && after.ok).toBe(true);
    if (before.ok && after.ok) {
      expect(before.frame.scene.layers[0].records[0].values.size).toBe(0.5);
      expect(after.frame.scene.layers[0].records[0].values.size).toBe(0.8);
    }
  });

  it("rejects a slider named __proto__ as reserved instead of dropping it", () => {
    let s = reducer(base(), { type: "addSlider" });
    s = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { name: "__proto__" } });
    const r = computeFrame(s);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/reserved/);
  });

  it("offers q and s on hex grids only", () => {
    const hex = reducer(withFormula(base(), 0, "size", "0.5 + q * 0.01"), { type: "setGridKind", kind: "hex-flat" });
    expect(computeFrame(hex).ok).toBe(true);
    const square = withFormula(base(), 0, "size", "q");
    expect(computeFrame(square)).toMatchObject({ ok: false, layerIndex: 0, property: "size" });
  });

  it("warns about non-finite results with the layer and property", () => {
    const r = computeFrame(withFormula(base(), 1, "size", "sqrt(0 - 1)"));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.frame.warnings.join(";")).toMatch(/layer 2 size: 400 of 400 cells were not finite numbers/);
  });

  it("uses the seed", () => {
    const a = computeFrame(base());
    const b = computeFrame(reducer(base(), { type: "setSeed", seed: 2 }));
    expect(a.ok && b.ok && JSON.stringify(a.frame.scene) !== JSON.stringify(b.frame.scene)).toBe(true);
  });

  it("evaluates with no layers: background only", () => {
    const s = reducer(reducer(base(), { type: "removeLayer", index: 0 }), { type: "removeLayer", index: 0 });
    const r = computeFrame(s);
    expect(r.ok && r.frame.scene.layers).toEqual([]);
  });
});

describe("computeFrame formula details", () => {
  it("returns the bare message and the character range of a formula error", () => {
    const state = reducer(initialState(), { type: "setFormula", index: 0, property: "size", text: "1 + nope" });
    const r = computeFrame(state);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.layerIndex).toBe(0);
      expect(r.property).toBe("size");
      expect(r.formula).toEqual({ message: "Unknown variable 'nope'", start: 4, end: 8 });
    }
  });

  it("reports a syntax error with a range inside the text", () => {
    const state = reducer(initialState(), { type: "setFormula", index: 0, property: "size", text: "1 +" });
    const r = computeFrame(state);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.formula?.message.length).toBeGreaterThan(0);
      expect(r.formula!.start).toBeGreaterThanOrEqual(0);
      expect(r.formula!.end).toBeGreaterThanOrEqual(r.formula!.start);
    }
  });

  it("has no formula detail for errors that are not formula errors", () => {
    const r = computeFrame({ ...initialState(), colsText: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.formula).toBeUndefined();
  });
});

describe("computeFrame: view filter", () => {
  it("passes a filter on to the scene and records it on the frame; errors in layers it leaves out are still reported", () => {
    const s = withFormula(reducer(base(), { type: "addLayer" }), 2, "size", "1 +");
    const r = computeFrame(s, 600, [0]);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.layerIndex).toBe(2);
  });
});

describe("the cell-layer ceiling", () => {
  const one = () => ({ ...base(), layers: base().layers.slice(0, 1) });
  it("draws exactly the ceiling and refuses one column over, with the numbers", () => {
    expect(BRIDGE_LIMITS.maxCellLayers).toBe(1_500_000);
    expect(computeFrame({ ...one(), colsText: "1500", rowsText: "1000" }).ok).toBe(true);
    expect(computeFrame({ ...one(), colsText: "1501", rowsText: "1000" })).toEqual({
      ok: false,
      error: "Too much work: 1,501 x 1,000 cells x 1 layer = 1,501,000 cell-layers; the limit is 1,500,000. Use a smaller grid or fewer layers.",
    });
  });
  it("accepts 150 x 150 (no 100 clamp) with no clamp warning", () => {
    const r = computeFrame({ ...one(), colsText: "150", rowsText: "150" });
    expect(r.ok && r.frame.grid.cols).toBe(150);
    expect(r.ok && r.frame.warnings).toEqual([]);
  });
});

describe("sizeWarning", () => {
  it("is silent at 10,000 cell-layers and warns one over", () => {
    expect(sizeWarning(100, 100, 1)).toBeNull();
    expect(sizeWarning(101, 100, 1)).toBe("Large scene: 10,100 cell-layers (101 x 100 cells x 1 layer); drawing may take several seconds.");
    expect(sizeWarning(50, 50, 4)).toBeNull();
    expect(sizeWarning(50, 50, 5)).not.toBeNull();
  });
  it("gives an estimate from the last measured time per cell-layer", () => {
    expect(sizeWarning(1000, 1000, 1, 0.005)).toContain("drawing will probably take about 5.0 s.");
    expect(sizeWarning(1000, 1000, 1, 0.02)).toContain("about 20 s.");
    expect(sizeWarning(150, 150, 1, 0.001)).toContain("under a second");
  });
  it("inputSizeWarning reads the size text and the layer count, and ignores unreadable text", () => {
    const s = base();
    expect(inputSizeWarning({ ...s, colsText: "150", rowsText: "150", layers: s.layers.slice(0, 1) })).toContain("22,500 cell-layers");
    expect(inputSizeWarning({ ...s, colsText: "", rowsText: "150" })).toBeNull();
  });
});
