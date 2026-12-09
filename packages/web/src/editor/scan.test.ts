import { describe, expect, it } from "vitest";
import { classify, scanFormula } from "./scan";

const ctx = { hex: false, sliders: ["k1"] };

describe("scanFormula", () => {
  it("classifies functions, variables, sliders and constants with offsets", () => {
    expect(scanFormula("sin(x) * k1 + pi", ctx)).toEqual([
      { from: 0, to: 3, kind: "function" },
      { from: 4, to: 5, kind: "variable" },
      { from: 9, to: 11, kind: "slider" },
      { from: 14, to: 16, kind: "constant" },
    ]);
  });

  it("finds numbers, including decimals and exponents", () => {
    expect(scanFormula("0.5 + 2e3", ctx)).toEqual([
      { from: 0, to: 3, kind: "number" },
      { from: 6, to: 9, kind: "number" },
    ]);
  });

  it("only treats q and s as variables on hex grids", () => {
    expect(scanFormula("q + s", ctx)).toEqual([]);
    expect(scanFormula("q + s", { ...ctx, hex: true })).toEqual([
      { from: 0, to: 1, kind: "variable" },
      { from: 4, to: 5, kind: "variable" },
    ]);
  });

  it("does not style a function name that is not called, or an unknown name", () => {
    expect(scanFormula("sin + nope", ctx)).toEqual([]);
  });

  it("allows a space before the call parenthesis", () => {
    expect(scanFormula("sin (x)", ctx)[0]).toEqual({ from: 0, to: 3, kind: "function" });
  });

  it("does not match prototype names", () => {
    expect(classify("constructor", false, ctx)).toBeNull();
    expect(classify("toString", true, ctx)).toBeNull();
  });

  it("knows equation names", () => {
    const c = { hex: false, sliders: ["k1"], equations: ["wave"] };
    expect(scanFormula("wave + k1", c)).toEqual([
      { from: 0, to: 4, kind: "equation" },
      { from: 7, to: 9, kind: "slider" },
    ]);
    expect(classify("wave", false, ctx)).toBeNull();
  });
});
