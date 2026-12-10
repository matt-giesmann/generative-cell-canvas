import { describe, it, expect } from "vitest";
import { evaluateScene, DEFAULT_BACKGROUND, type SceneSpec } from "./scene";
import { createSquareGrid } from "./grid/square";
import { createHexGrid } from "./grid/hex";
import { FormulaError } from "./formula/compile";
import { PipelineError, PROPERTY_DEFAULTS } from "./pipeline";

const grid = createSquareGrid(2, 2);
const run = (scene: unknown, extra: object = {}) => evaluateScene(grid, scene as SceneSpec, { seed: 1, ...extra });

describe("evaluateScene", () => {
  it("evaluates each layer on the same cells, in layer order", () => {
    const out = run({
      layers: [
        { shape: "polygon", formulas: { size: "0.5" } },
        { shape: "circle", formulas: { size: "0.25 + x * 0.25" } },
      ],
    });
    expect(out.layers.map((l) => l.shape)).toEqual(["polygon", "circle"]);
    expect(out.layers[0].records.map((r) => r.values.size)).toEqual([0.5, 0.5, 0.5, 0.5]);
    expect(out.layers[1].records.map((r) => r.values.size)).toEqual([0.25, 0.5, 0.25, 0.5]);
    expect(out.layers[0].records.map((r) => r.cell)).toEqual(out.layers[1].records.map((r) => r.cell));
  });

  it("keeps layers independent: one layer's formulas do not leak into another", () => {
    const out = run({ layers: [{ shape: "polygon", formulas: { fillHue: "10" } }, { shape: "polygon" }] });
    expect(out.layers[0].records[0].values.fillHue).toBe(10);
    expect(out.layers[1].records[0].values.fillHue).toBe(PROPERTY_DEFAULTS.fillHue);
  });

  it("uses the default background when none is given, and a copy of it", () => {
    const out = run({ layers: [] });
    expect(out.background).toEqual(DEFAULT_BACKGROUND);
    expect(out.background).not.toBe(DEFAULT_BACKGROUND);
    expect(out.layers).toEqual([]);
  });

  it("passes a given background through", () => {
    const out = run({ background: { hue: 220, saturation: 0.3, lightness: 0.08 }, layers: [] });
    expect(out.background).toEqual({ hue: 220, saturation: 0.3, lightness: 0.08 });
  });

  it("shares sliders across layers", () => {
    const out = run({ layers: [{ shape: "polygon", formulas: { size: "k" } }, { shape: "circle", formulas: { size: "k * 2" } }] }, { sliders: { k: 0.25 } });
    expect(out.layers[0].records[0].values.size).toBe(0.25);
    expect(out.layers[1].records[0].values.size).toBe(0.5);
  });

  it("validates sliders even when there are no layers", () => {
    expect(() => run({ layers: [] }, { sliders: { "a b": 1 } })).toThrow(/slider name/i);
  });

  it("rejects a scene that is not an object with a layers array", () => {
    for (const bad of [null, undefined, 5, "x", [], {}, { layers: "no" }, { layers: {} }]) {
      expect(() => run(bad)).toThrow(PipelineError);
    }
    try {
      run({});
    } catch (err) {
      expect((err as PipelineError).kind).toBe("scene");
    }
  });

  it("rejects unknown shapes and non-object layers, naming the layer", () => {
    try {
      run({ layers: [{ shape: "polygon" }, { shape: "heart" }] });
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(PipelineError);
      const pe = err as PipelineError;
      expect(pe.kind).toBe("scene");
      expect(pe.layerIndex).toBe(1);
      expect(pe.message).toBe("Layer 2: unknown shape 'heart'");
    }
    expect(() => run({ layers: [null] })).toThrow(/layer 1 must be an object/i);
    expect(() => run({ layers: [{}] })).toThrow(/unknown shape/i);
    expect(() => run({ layers: [{ shape: "constructor" }] })).toThrow(/unknown shape/i);
  });

  it("leaves the properties of other shapes out of a layer's records, but keeps the ones its shape uses", () => {
    const out = run({
      layers: [{ shape: "polygon" }, { shape: "circle" }, { shape: "oval" }, { shape: "star" }, { shape: "roundrect" }, { shape: "ring" }],
    });
    const own = (i: number) => ["aspect", "innerRatio", "corner"].filter((k) => k in out.layers[i].records[0].values);
    expect(out.layers.map((_, i) => own(i))).toEqual([[], [], ["aspect"], ["innerRatio"], ["aspect", "corner"], ["innerRatio"]]);
    expect(out.layers[0].records[0].values.sides).toBe(6); // sides stays in every record, as before
    expect(out.layers[4].records[0].values.corner).toBe(0.25);
  });

  it("still checks formulas for a property the shape does not use", () => {
    expect(() => run({ layers: [{ shape: "polygon", formulas: { aspect: "1 +" } }] })).toThrow(FormulaError);
    const out = run({ layers: [{ shape: "oval", formulas: { aspect: "2" } }] });
    expect(out.layers[0].records[0].values.aspect).toBe(2);
  });

  it("rejects a sparse layers array", () => {
    try {
      // eslint-disable-next-line no-sparse-arrays
      run({ layers: [, { shape: "polygon" }] });
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(PipelineError);
      expect((err as PipelineError).kind).toBe("scene");
      expect((err as PipelineError).layerIndex).toBe(0);
      expect((err as PipelineError).message).toMatch(/layer 1 must be an object/i);
    }
  });

  it("rejects an invalid background", () => {
    expect(() => run({ background: { hue: 1, saturation: "a", lightness: 0 }, layers: [] })).toThrow(/background/i);
    expect(() => run({ background: { hue: NaN, saturation: 0, lightness: 0 }, layers: [] })).toThrow(/background/i);
    expect(() => run({ background: 5, layers: [] })).toThrow(/background/i);
  });

  it("tags formula errors with the layer and the property", () => {
    try {
      run({ layers: [{ shape: "polygon" }, { shape: "circle", formulas: { size: "1", strokeWidth: "nope" } }] });
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(FormulaError);
      const fe = err as FormulaError;
      expect(fe.layerIndex).toBe(1);
      expect(fe.property).toBe("strokeWidth");
    }
  });

  it("tags unknown-property errors with the layer", () => {
    try {
      run({ layers: [{ shape: "polygon", formulas: { sparkle: "1" } }] });
      throw new Error("expected throw");
    } catch (err) {
      const pe = err as PipelineError;
      expect(pe.kind).toBe("property");
      expect(pe.layerIndex).toBe(0);
    }
  });

  it("does not tag slider errors with a layer (sliders belong to the scene)", () => {
    try {
      run({ layers: [{ shape: "polygon" }] }, { sliders: { pi: 1 } });
      throw new Error("expected throw");
    } catch (err) {
      expect((err as PipelineError).kind).toBe("slider");
      expect((err as PipelineError).layerIndex).toBeUndefined();
    }
  });

  it("reports non-finite fallbacks with the layer index", () => {
    const calls: unknown[][] = [];
    run(
      { layers: [{ shape: "polygon" }, { shape: "circle", formulas: { size: "sqrt(0 - 1)" } }] },
      { onNonFinite: (...args: unknown[]) => calls.push(args) }
    );
    expect(calls).toEqual([[1, "size", 4, 4]]);
  });

  it("evaluates scenes on hex grids, with q and s available in every layer", () => {
    const hex = createHexGrid(2, 2);
    const out = evaluateScene(hex, { layers: [{ shape: "polygon", formulas: { size: "q + 1" } }, { shape: "circle", formulas: { size: "s + 3" } }] }, { seed: 1 });
    expect(out.layers[0].records.map((r) => r.values.size)).toEqual([1, 2, 1, 2]);
    expect(out.layers[1].records.map((r) => r.values.size)).toEqual([3, 2, 2, 1]);
  });
});
