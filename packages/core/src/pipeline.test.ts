import { describe, it, expect } from "vitest";
import { evaluateGrid } from "./pipeline";
import { createSquareGrid } from "./grid/square";

const grid = createSquareGrid(2, 2);

describe("evaluateGrid", () => {
  it("evaluates a formula per cell, row by row", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "x * 90 + y * 10" }, seed: 1 });
    expect(records.map((r) => r.values.hue)).toEqual([0, 90, 10, 100]);
  });

  it("provides normalized u, v from the cell center", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "u * 100" }, seed: 1 });
    expect(records.map((r) => r.values.hue)).toEqual([25, 75, 25, 75]);
    const vs = evaluateGrid(grid, { formulas: { hue: "v * 100" }, seed: 1 });
    expect(vs.map((r) => r.values.hue)).toEqual([25, 25, 75, 75]);
  });

  it("provides polar r and theta around the center", () => {
    const records = evaluateGrid(createSquareGrid(1, 1), { formulas: { hue: "r" }, seed: 1 });
    expect(records[0].values.hue).toBeCloseTo(0);
  });

  it("gives r and theta distinct values on an off-center grid", () => {
    const rs = evaluateGrid(grid, { formulas: { hue: "r" }, seed: 1 });
    for (const rec of rs) expect(rec.values.hue).toBeCloseTo(Math.hypot(0.25, 0.25));
    const thetas = evaluateGrid(grid, { formulas: { hue: "theta" }, seed: 1 });
    const expected = [-3 * Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, Math.PI / 4];
    thetas.forEach((rec, i) => expect(rec.values.hue).toBeCloseTo(expected[i]));
  });

  it("holds t at 0", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "t + 5" }, seed: 1 });
    expect(records.every((r) => r.values.hue === 5)).toBe(true);
  });

  it("exposes sliders as variables", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "k * 2" }, seed: 1, sliders: { k: 10 } });
    expect(records.every((r) => r.values.hue === 20)).toBe(true);
  });

  it("rejects invalid or reserved slider names", () => {
    // Slider names are user input and go straight into the variable list.
    for (const name of ["a b", "1a", 'a"b', "pi", "e", "x", "t", "constructor", "__proto__", "prototype"]) {
      expect(() => evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { [name]: 1 } })).toThrow(/slider name/i);
    }
  });

  it("uses the default when a formula is missing or blank", () => {
    expect(evaluateGrid(grid, { formulas: {}, seed: 1 })[0].values.hue).toBe(0);
    expect(evaluateGrid(grid, { formulas: { hue: "  " }, seed: 1 })[0].values.hue).toBe(0);
  });

  it("falls back to the default for non-finite results", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "1 / 0" }, seed: 1 });
    expect(records.every((r) => r.values.hue === 0)).toBe(true);
  });

  it("falls back to the default for NaN results", () => {
    const records = evaluateGrid(grid, { formulas: { hue: "sqrt(-1)" }, seed: 1 });
    expect(records.every((r) => r.values.hue === 0)).toBe(true);
  });

  it("rejects unknown properties", () => {
    expect(() => evaluateGrid(grid, { formulas: { sparkle: "1" }, seed: 1 })).toThrow(/unknown property/i);
  });

  it("propagates FormulaError", () => {
    expect(() => evaluateGrid(grid, { formulas: { hue: "nope" }, seed: 1 })).toThrow(/unknown variable/i);
  });

  it("reports formula errors even on a 1x1 grid, and for undefined sliders", () => {
    const one = createSquareGrid(1, 1);
    expect(() => evaluateGrid(one, { formulas: { hue: "1 +" }, seed: 1 })).toThrow();
    expect(() => evaluateGrid(one, { formulas: { hue: "k * 2" }, seed: 1 })).toThrow(/unknown variable/i);
  });

  it("depends on the seed", () => {
    const big = createSquareGrid(8, 8);
    const hues = (seed: number) =>
      evaluateGrid(big, { formulas: { hue: "noise(u * 5, v * 5) * 360" }, seed }).map((r) => r.values.hue);
    expect(hues(1)).not.toEqual(hues(2));
    expect(hues(1)).toEqual(hues(1));
  });

  it("does not mutate its inputs", () => {
    const formulas = { hue: "k * 2" };
    const sliders = { k: 10 };
    evaluateGrid(grid, { formulas, seed: 1, sliders });
    expect(formulas).toEqual({ hue: "k * 2" });
    expect(sliders).toEqual({ k: 10 });
  });
});
