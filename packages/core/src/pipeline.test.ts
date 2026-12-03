import { describe, it, expect } from "vitest";
import { evaluateGrid, PipelineError, PROPERTY_DEFAULTS } from "./pipeline";
import { FormulaError } from "./formula/compile";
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
  it("reports non-finite fallbacks through onNonFinite", () => {
    const calls: unknown[][] = [];
    const onNonFinite = (...args: unknown[]) => calls.push(args);
    evaluateGrid(grid, { formulas: { hue: "sqrt(-1)" }, seed: 1, onNonFinite });
    expect(calls).toEqual([["hue", 4, 4]]);
    calls.length = 0;
    evaluateGrid(grid, { formulas: { hue: "1 / (x - 1)" }, seed: 1, onNonFinite });
    expect(calls).toEqual([["hue", 2, 4]]);
  });

  it("does not call onNonFinite for finite results, blank formulas, or when omitted", () => {
    let calls = 0;
    const onNonFinite = () => { calls++; };
    evaluateGrid(grid, { formulas: { hue: "x + y" }, seed: 1, onNonFinite });
    evaluateGrid(grid, { formulas: {}, seed: 1, onNonFinite });
    expect(calls).toBe(0);
    expect(() => evaluateGrid(grid, { formulas: { hue: "1 / 0" }, seed: 1 })).not.toThrow();
  });

  it("throws PipelineError with kind and name for bad slider names", () => {
    for (const name of ["a b", "pi", "sin", "noise", "mix"]) {
      try {
        evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { [name]: 1 } });
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(PipelineError);
        expect((err as PipelineError).kind).toBe("slider");
        expect((err as PipelineError).name).toBe("PipelineError");
        expect((err as PipelineError).propertyName).toBe(name);
      }
    }
  });

  it("reserves function names, with the reserved message", () => {
    for (const name of ["sin", "noise", "mix"]) {
      expect(() => evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { [name]: 1 } })).toThrow(/reserved/i);
    }
  });

  it("reserves names that mathjs parses as literals or keywords, with kind slider", () => {
    for (const name of ["true", "false", "null", "undefined", "NaN", "Infinity", "not"]) {
      try {
        evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { [name]: 1 } });
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(PipelineError);
        expect((err as PipelineError).kind).toBe("slider");
        expect((err as PipelineError).message).toMatch(/reserved/i);
      }
    }
  });

  it("accepts names mathjs parses as plain symbols", () => {
    for (const name of ["k", "tau", "E", "i", "version"]) {
      const records = evaluateGrid(grid, { formulas: { hue: name + " * 2" }, seed: 1, sliders: { [name]: 5 } });
      expect(records[0].values.hue).toBe(10);
    }
  });

  it("throws PipelineError kind property for unknown properties", () => {
    try {
      evaluateGrid(grid, { formulas: { sparkle: "1" }, seed: 1 });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(PipelineError);
      expect((err as PipelineError).kind).toBe("property");
      expect((err as PipelineError).propertyName).toBe("sparkle");
    }
  });

  it("does not wrap FormulaError in PipelineError", () => {
    try {
      evaluateGrid(grid, { formulas: { hue: "nope" }, seed: 1 });
      expect.unreachable();
    } catch (err) {
      expect(err).toBeInstanceOf(FormulaError);
      expect(err).not.toBeInstanceOf(PipelineError);
    }
  });

  it("validates slider values", () => {
    for (const bad of [NaN, Infinity, "5", null, undefined]) {
      try {
        evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { k: bad as unknown as number } });
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(PipelineError);
        expect((err as PipelineError).kind).toBe("slider");
        expect((err as PipelineError).propertyName).toBe("k");
        expect((err as Error).message).toMatch(/Slider .k. must be a finite number/);
      }
    }
  });

  it("treats missing formulas, and null or undefined formula values, as blank", () => {
    const none = { seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, none)[0].values.hue).toBe(0);
    const nul = { formulas: null, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, nul)[0].values.hue).toBe(0);
    const vals = { formulas: { hue: undefined }, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, vals)[0].values.hue).toBe(0);
    const nv = { formulas: { hue: null }, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, nv)[0].values.hue).toBe(0);
  });

  it("rejects non-text formula values and non-object formulas", () => {
    for (const formulas of [{ hue: 5 }, { hue: {} }, { hue: ["1"] }, "hue", [], 5]) {
      try {
        evaluateGrid(grid, { formulas, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1]);
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(PipelineError);
        expect((err as PipelineError).kind).toBe("formulas");
      }
    }
    expect(() => evaluateGrid(grid, { formulas: { hue: 5 } as unknown as Record<string, string>, seed: 1 })).toThrow(
      /Formula for .hue. must be text/,
    );
  });

  it("freezes PROPERTY_DEFAULTS", () => {
    expect(Object.isFrozen(PROPERTY_DEFAULTS)).toBe(true);
    expect(() => {
      (PROPERTY_DEFAULTS as Record<string, number>).hue = 5;
    }).toThrow();
  });

  it("computes exact u, v, r, theta on a non-square grid", () => {
    const g = createSquareGrid(3, 2);
    const u = evaluateGrid(g, { formulas: { hue: "u" }, seed: 1 }).map((r) => r.values.hue);
    const v = evaluateGrid(g, { formulas: { hue: "v" }, seed: 1 }).map((r) => r.values.hue);
    const us = [1 / 6, 3 / 6, 5 / 6];
    const vs = [1 / 4, 3 / 4];
    expect(u).toEqual([...us, ...us]);
    expect(v).toEqual([vs[0], vs[0], vs[0], vs[1], vs[1], vs[1]]);
    const r = evaluateGrid(g, { formulas: { hue: "r" }, seed: 1 }).map((c) => c.values.hue);
    const th = evaluateGrid(g, { formulas: { hue: "theta" }, seed: 1 }).map((c) => c.values.hue);
    // cell (col 2, row 1): u = 5/6, v = 3/4
    expect(r[5]).toBeCloseTo(Math.hypot(5 / 6 - 0.5, 0.25));
    expect(th[5]).toBeCloseTo(Math.atan2(0.25, 5 / 6 - 0.5));
    // cell (col 1, row 0): u = 1/2, v = 1/4, straight above center
    expect(r[1]).toBeCloseTo(0.25);
    expect(th[1]).toBeCloseTo(-Math.PI / 2);
  });
});
