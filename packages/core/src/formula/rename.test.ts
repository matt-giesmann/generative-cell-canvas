import { describe, expect, it } from "vitest";
import { findIdentifiers, renameVariable } from "./rename";

describe("renameVariable", () => {
  it("renames a whole identifier token", () => {
    expect(renameVariable("n", "n", "wave")).toBe("wave");
    expect(renameVariable("0.2 + 0.6 * n", "n", "wave")).toBe("0.2 + 0.6 * wave");
  });

  it("renames every occurrence", () => {
    expect(renameVariable("n*n", "n", "m")).toBe("m*m");
    expect(renameVariable("n+n*n", "n", "k")).toBe("k+k*k");
  });

  it("leaves longer identifiers that contain the name alone", () => {
    expect(renameVariable("n2 + nn + _n + an + n_ + n", "n", "w")).toBe("n2 + nn + _n + an + n_ + w");
  });

  it("skips function calls, with or without a space before the parenthesis", () => {
    expect(renameVariable("sin(n)", "sin", "cos")).toBe("sin(n)");
    expect(renameVariable("f(n)", "f", "g")).toBe("f(n)");
    expect(renameVariable("noise (1, 2) + noise", "noise", "z")).toBe("noise (1, 2) + z");
  });

  it("renames variables inside function arguments", () => {
    expect(renameVariable("sin(n)", "n", "w")).toBe("sin(w)");
    expect(renameVariable("mix(0.1, 0.9, n)", "n", "w")).toBe("mix(0.1, 0.9, w)");
    expect(renameVariable("f(n)", "n", "w")).toBe("f(w)");
  });

  it("does not touch the exponent part of numbers", () => {
    expect(renameVariable("1e5", "e", "w")).toBe("1e5");
    expect(renameVariable("2.5e3 + e", "e", "w")).toBe("2.5e3 + w");
    expect(renameVariable("1e5 * e5", "e5", "w")).toBe("1e5 * w");
    expect(renameVariable("1E-5 + E", "E", "w")).toBe("1E-5 + w");
    expect(renameVariable(".5e2 + e", "e", "w")).toBe(".5e2 + w");
  });

  it("keeps spacing and everything else untouched", () => {
    expect(renameVariable("  n  *   (n +1)\n", "n", "wave")).toBe("  wave  *   (wave +1)\n");
    expect(renameVariable("a^n % 3", "n", "m")).toBe("a^m % 3");
  });

  it("returns the text unchanged when there is nothing to rename or the names are equal", () => {
    expect(renameVariable("u * v", "n", "w")).toBe("u * v");
    expect(renameVariable("n", "n", "n")).toBe("n");
    expect(renameVariable("", "n", "w")).toBe("");
  });

  it("handles text that does not parse", () => {
    expect(renameVariable("n + (", "n", "w")).toBe("w + (");
  });
});

describe("findIdentifiers", () => {
  it("lists variable-like identifiers with positions, skipping calls and number parts", () => {
    expect(findIdentifiers("sin(n) + 1e5 * k")).toEqual([
      { name: "n", start: 4, end: 5 },
      { name: "k", start: 15, end: 16 },
    ]);
  });
});
