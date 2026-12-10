import { describe, it, expect } from "vitest";
import { evaluateGrid, PipelineError, PROPERTY_DEFAULTS } from "./pipeline";
import { FormulaError } from "./formula/compile";
import { createSquareGrid } from "./grid/square";
import { createHexGrid } from "./grid/hex";
import { listProperties } from "./registry/properties";

const grid = createSquareGrid(2, 2);

describe("evaluateGrid", () => {
  it("leaves the properties named in `omit` out of the records but still compiles their formulas", () => {
    const records = evaluateGrid(grid, { formulas: { aspect: "3", fillHue: "5" }, seed: 1, omit: ["aspect", "corner"] });
    expect(records[0].values.fillHue).toBe(5);
    expect("aspect" in records[0].values).toBe(false);
    expect("corner" in records[0].values).toBe(false);
    expect("innerRatio" in records[0].values).toBe(true);
    expect(() => evaluateGrid(grid, { formulas: { aspect: "1 +" }, seed: 1, omit: ["aspect"] })).toThrow(FormulaError);
  });

  it("evaluates a formula per cell, row by row", () => {
    const records = evaluateGrid(grid, { formulas: { fillHue: "x * 90 + y * 10" }, seed: 1 });
    expect(records.map((r) => r.values.fillHue)).toEqual([0, 90, 10, 100]);
  });

  it("provides normalized u, v from the cell center", () => {
    const records = evaluateGrid(grid, { formulas: { fillHue: "u * 100" }, seed: 1 });
    expect(records.map((r) => r.values.fillHue)).toEqual([25, 75, 25, 75]);
    const vs = evaluateGrid(grid, { formulas: { fillHue: "v * 100" }, seed: 1 });
    expect(vs.map((r) => r.values.fillHue)).toEqual([25, 25, 75, 75]);
  });

  it("provides polar r and theta around the center", () => {
    const records = evaluateGrid(createSquareGrid(1, 1), { formulas: { fillHue: "r" }, seed: 1 });
    expect(records[0].values.fillHue).toBeCloseTo(0);
  });

  it("gives r and theta distinct values on an off-center grid", () => {
    const rs = evaluateGrid(grid, { formulas: { fillHue: "r" }, seed: 1 });
    for (const rec of rs) expect(rec.values.fillHue).toBeCloseTo(Math.SQRT1_2); // 2x2: center (1,1), half side 1, dx = dy = 0.5
    const thetas = evaluateGrid(grid, { formulas: { fillHue: "theta" }, seed: 1 });
    const expected = [-3 * Math.PI / 4, -Math.PI / 4, 3 * Math.PI / 4, Math.PI / 4];
    thetas.forEach((rec, i) => expect(rec.values.fillHue).toBeCloseTo(expected[i]));
  });

  it("holds t at 0", () => {
    const records = evaluateGrid(grid, { formulas: { fillHue: "t + 5" }, seed: 1 });
    expect(records.every((r) => r.values.fillHue === 5)).toBe(true);
  });

  it("exposes sliders as variables", () => {
    const records = evaluateGrid(grid, { formulas: { fillHue: "k * 2" }, seed: 1, sliders: { k: 10 } });
    expect(records.every((r) => r.values.fillHue === 20)).toBe(true);
  });

  it("rejects invalid or reserved slider names", () => {
    // Slider names are user input and go straight into the variable list.
    for (const name of ["a b", "1a", 'a"b', "pi", "e", "x", "t", "constructor", "__proto__", "prototype"]) {
      expect(() => evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { [name]: 1 } })).toThrow(/slider name/i);
    }
  });

  it("uses the default when a formula is missing or blank", () => {
    expect(evaluateGrid(grid, { formulas: {}, seed: 1 })[0].values.fillHue).toBe(PROPERTY_DEFAULTS.fillHue);
    expect(evaluateGrid(grid, { formulas: { fillHue: "  " }, seed: 1 })[0].values.fillHue).toBe(PROPERTY_DEFAULTS.fillHue);
  });

  it("falls back to the default for non-finite results", () => {
    const records = evaluateGrid(grid, { formulas: { fillHue: "1 / 0" }, seed: 1 });
    expect(records.every((r) => r.values.fillHue === PROPERTY_DEFAULTS.fillHue)).toBe(true);
  });

  it("falls back to the default for NaN results", () => {
    const records = evaluateGrid(grid, { formulas: { fillHue: "sqrt(-1)" }, seed: 1 });
    expect(records.every((r) => r.values.fillHue === PROPERTY_DEFAULTS.fillHue)).toBe(true);
  });

  it("rejects unknown properties", () => {
    expect(() => evaluateGrid(grid, { formulas: { sparkle: "1" }, seed: 1 })).toThrow(/unknown property/i);
  });

  it("propagates FormulaError", () => {
    expect(() => evaluateGrid(grid, { formulas: { fillHue: "nope" }, seed: 1 })).toThrow(/unknown variable/i);
  });

  it("reports formula errors even on a 1x1 grid, and for undefined sliders", () => {
    const one = createSquareGrid(1, 1);
    expect(() => evaluateGrid(one, { formulas: { fillHue: "1 +" }, seed: 1 })).toThrow();
    expect(() => evaluateGrid(one, { formulas: { fillHue: "k * 2" }, seed: 1 })).toThrow(/unknown variable/i);
  });

  it("depends on the seed", () => {
    const big = createSquareGrid(8, 8);
    const hues = (seed: number) =>
      evaluateGrid(big, { formulas: { fillHue: "noise(u * 5, v * 5) * 360" }, seed }).map((r) => r.values.fillHue);
    expect(hues(1)).not.toEqual(hues(2));
    expect(hues(1)).toEqual(hues(1));
  });

  it("does not mutate its inputs", () => {
    const formulas = { fillHue: "k * 2" };
    const sliders = { k: 10 };
    evaluateGrid(grid, { formulas, seed: 1, sliders });
    expect(formulas).toEqual({ fillHue: "k * 2" });
    expect(sliders).toEqual({ k: 10 });
  });
  it("reports non-finite fallbacks through onNonFinite", () => {
    const calls: unknown[][] = [];
    const onNonFinite = (...args: unknown[]) => calls.push(args);
    evaluateGrid(grid, { formulas: { fillHue: "sqrt(-1)" }, seed: 1, onNonFinite });
    expect(calls).toEqual([["fillHue", 4, 4]]);
    calls.length = 0;
    evaluateGrid(grid, { formulas: { fillHue: "1 / (x - 1)" }, seed: 1, onNonFinite });
    expect(calls).toEqual([["fillHue", 2, 4]]);
  });

  it("does not call onNonFinite for finite results, blank formulas, or when omitted", () => {
    let calls = 0;
    const onNonFinite = () => { calls++; };
    evaluateGrid(grid, { formulas: { fillHue: "x + y" }, seed: 1, onNonFinite });
    evaluateGrid(grid, { formulas: {}, seed: 1, onNonFinite });
    expect(calls).toBe(0);
    expect(() => evaluateGrid(grid, { formulas: { fillHue: "1 / 0" }, seed: 1 })).not.toThrow();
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
      const records = evaluateGrid(grid, { formulas: { fillHue: name + " * 2" }, seed: 1, sliders: { [name]: 5 } });
      expect(records[0].values.fillHue).toBe(10);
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
      evaluateGrid(grid, { formulas: { fillHue: "nope" }, seed: 1 });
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
    expect(evaluateGrid(grid, none)[0].values.fillHue).toBe(PROPERTY_DEFAULTS.fillHue);
    const nul = { formulas: null, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, nul)[0].values.fillHue).toBe(PROPERTY_DEFAULTS.fillHue);
    const vals = { formulas: { fillHue: undefined }, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, vals)[0].values.fillHue).toBe(PROPERTY_DEFAULTS.fillHue);
    const nv = { formulas: { fillHue: null }, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1];
    expect(evaluateGrid(grid, nv)[0].values.fillHue).toBe(PROPERTY_DEFAULTS.fillHue);
  });

  it("rejects non-text formula values and non-object formulas", () => {
    for (const formulas of [{ fillHue: 5 }, { fillHue: {} }, { fillHue: ["1"] }, "fillHue", [], 5]) {
      try {
        evaluateGrid(grid, { formulas, seed: 1 } as unknown as Parameters<typeof evaluateGrid>[1]);
        expect.unreachable();
      } catch (err) {
        expect(err).toBeInstanceOf(PipelineError);
        expect((err as PipelineError).kind).toBe("formulas");
      }
    }
    expect(() => evaluateGrid(grid, { formulas: { fillHue: 5 } as unknown as Record<string, string>, seed: 1 })).toThrow(
      /Formula for .fillHue. must be text/,
    );
  });

  it("freezes PROPERTY_DEFAULTS", () => {
    expect(Object.isFrozen(PROPERTY_DEFAULTS)).toBe(true);
    expect(() => {
      (PROPERTY_DEFAULTS as Record<string, number>).fillHue = 5;
    }).toThrow();
  });

  it("computes exact u, v, r, theta on a non-square grid", () => {
    const g = createSquareGrid(3, 2);
    const u = evaluateGrid(g, { formulas: { fillHue: "u" }, seed: 1 }).map((r) => r.values.fillHue);
    const v = evaluateGrid(g, { formulas: { fillHue: "v" }, seed: 1 }).map((r) => r.values.fillHue);
    const us = [1 / 6, 3 / 6, 5 / 6];
    const vs = [1 / 4, 3 / 4];
    expect(u).toEqual([...us, ...us]);
    expect(v).toEqual([vs[0], vs[0], vs[0], vs[1], vs[1], vs[1]]);
    const r = evaluateGrid(g, { formulas: { fillHue: "r" }, seed: 1 }).map((c) => c.values.fillHue);
    const th = evaluateGrid(g, { formulas: { fillHue: "theta" }, seed: 1 }).map((c) => c.values.fillHue);
    // cell (col 2, row 1): u = 5/6, v = 3/4
    // extent 3x2, center (1.5, 1), half the smaller side = 1
    // cell (col 2, row 1): center (2.5, 1.5), dx = 1, dy = 0.5
    expect(r[5]).toBeCloseTo(Math.hypot(1, 0.5));
    expect(th[5]).toBeCloseTo(Math.atan2(0.5, 1));
    // cell (col 1, row 0): center (1.5, 0.5), dx = 0, dy = -0.5, straight above center
    expect(r[1]).toBeCloseTo(0.5);
    expect(th[1]).toBeCloseTo(-Math.PI / 2);
  });
  describe("aspect-correct r and theta", () => {
    it("is 0 at the center and 1 at distance min(W, H) / 2", () => {
      // 3x3 grid: extent 3x3, center (1.5, 1.5), half the smaller side = 1.5.
      const recs = evaluateGrid(createSquareGrid(3, 3), { formulas: { fillHue: "r", fillSat: "theta" }, seed: 1 });
      const at = (col: number, row: number) => recs[row * 3 + col].values;
      expect(at(1, 1).fillHue).toBeCloseTo(0, 12);
      expect(at(0, 1).fillHue).toBeCloseTo(1 / 1.5, 12); // dx = -1
      expect(at(0, 1).fillSat).toBeCloseTo(Math.PI, 12);
      expect(at(2, 1).fillSat).toBeCloseTo(0, 12);
      expect(at(0, 0).fillHue).toBeCloseTo(Math.SQRT2 / 1.5, 12); // corner
    });

    it("gives equal r for equal true distances on a non-square grid", () => {
      // 4x2 grid: extent 4x2, center (2, 1), half the smaller side = 1.
      const recs = evaluateGrid(createSquareGrid(4, 2), { formulas: { fillHue: "r", fillSat: "theta" }, seed: 1 });
      const a = recs[0].values; // cell (0,0): center (0.5, 0.5), dx -1.5, dy -0.5
      const b = recs[7].values; // cell (3,1): center (3.5, 1.5), dx 1.5, dy 0.5
      expect(a.fillHue).toBeCloseTo(Math.hypot(1.5, 0.5), 12);
      expect(b.fillHue).toBeCloseTo(a.fillHue, 12);
      expect(a.fillSat).toBeCloseTo(Math.atan2(-0.5, -1.5), 12);
      expect(b.fillSat).toBeCloseTo(Math.atan2(0.5, 1.5), 12);
    });

    it("uses true distances on hex grids too", () => {
      const hg = createHexGrid(5, 5, "flat");
      const recs = evaluateGrid(hg, { formulas: { fillHue: "r" }, seed: 1 });
      const half = Math.min(hg.width, hg.height) / 2;
      hg.cells().forEach((c, i) => {
        expect(recs[i].values.fillHue).toBeCloseTo(Math.hypot(c.cx - hg.width / 2, c.cy - hg.height / 2) / half, 12);
      });
    });
  });

  it("gives every cell a value for every registry property, using defaults when no formula is set", () => {
    const records = evaluateGrid(grid, { formulas: {}, seed: 1 });
    for (const r of records) expect(r.values).toEqual({ ...PROPERTY_DEFAULTS });
    expect(Object.keys(PROPERTY_DEFAULTS).sort()).toEqual(listProperties().map((p) => p.name).sort());
  });

  it("evaluates several properties independently", () => {
    const records = evaluateGrid(grid, { formulas: { size: "0.5 + x * 0.25", strokeWidth: "y * 0.1", rotation: "pi / 6" }, seed: 1 });
    expect(records.map((r) => r.values.size)).toEqual([0.5, 0.75, 0.5, 0.75]);
    expect(records.map((r) => r.values.strokeWidth)).toEqual([0, 0, 0.1, 0.1]);
    expect(records.every((r) => r.values.rotation === Math.PI / 6)).toBe(true);
    expect(records.every((r) => r.values.fillHue === PROPERTY_DEFAULTS.fillHue)).toBe(true);
  });

  it("records which property a formula error came from", () => {
    try {
      evaluateGrid(grid, { formulas: { size: "1", strokeWidth: "nope" }, seed: 1 });
      throw new Error("expected throw");
    } catch (err) {
      expect(err).toBeInstanceOf(FormulaError);
      expect((err as FormulaError).property).toBe("strokeWidth");
    }
  });

  describe("hex grids", () => {
    const hex = createHexGrid(2, 2, "flat");

    it("offers q and s on hex grids", () => {
      const records = evaluateGrid(hex, { formulas: { size: "q + 1", rotation: "s" }, seed: 1 });
      expect(records.map((r) => r.values.size)).toEqual([1, 2, 1, 2]);
      expect(records.map((r) => r.values.rotation)).toEqual([0, -1, -1, -2]);
    });

    it("keeps x and y as column and row on hex grids", () => {
      const records = evaluateGrid(hex, { formulas: { size: "x", rotation: "y" }, seed: 1 });
      expect(records.map((r) => r.values.size)).toEqual([0, 1, 0, 1]);
      expect(records.map((r) => r.values.rotation)).toEqual([0, 0, 1, 1]);
    });

    it("computes u and v from the hex grid extent", () => {
      const records = evaluateGrid(hex, { formulas: { size: "u", rotation: "v" }, seed: 1 });
      const [c] = hex.cells();
      expect(records[0].values.size).toBeCloseTo(c.cx / hex.width, 12);
      expect(records[0].values.rotation).toBeCloseTo(c.cy / hex.height, 12);
    });

    it("does not offer q or s on square grids", () => {
      const square = createSquareGrid(2, 2);
      expect(() => evaluateGrid(square, { formulas: { size: "q" }, seed: 1 })).toThrow(FormulaError);
      expect(() => evaluateGrid(square, { formulas: { size: "s" }, seed: 1 })).toThrow(FormulaError);
    });

    it("reserves q and s as slider names on every grid", () => {
      for (const g of [hex, createSquareGrid(2, 2)]) {
        for (const name of ["q", "s"]) {
          expect(() => evaluateGrid(g, { formulas: {}, seed: 1, sliders: { [name]: 1 } })).toThrow(/reserved/i);
        }
      }
    });
  });
});
