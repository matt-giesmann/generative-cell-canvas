import { describe, it, expect } from "vitest";
import { createFunctions } from "./functions";

describe("createFunctions", () => {
  const f = createFunctions(1);

  it("exposes the whitelist", () => {
    expect(Object.keys(f).sort()).toEqual(
      ["abs", "ceil", "clamp", "cos", "floor", "max", "min", "mix", "mod", "noise", "pow", "sin", "smoothstep", "sqrt", "tan"].sort()
    );
  });

  it("mix interpolates", () => {
    expect(f.mix(0, 10, 0.5)).toBe(5);
    expect(f.mix(2, 10, 0)).toBe(2);
    expect(f.mix(2, 10, 1)).toBe(10);
  });

  it("clamp limits", () => {
    expect(f.clamp(5, 0, 1)).toBe(1);
    expect(f.clamp(-5, 0, 1)).toBe(0);
    expect(f.clamp(0.5, 0, 1)).toBe(0.5);
  });

  it("smoothstep eases between edges", () => {
    expect(f.smoothstep(0, 1, -1)).toBe(0);
    expect(f.smoothstep(0, 1, 2)).toBe(1);
    expect(f.smoothstep(0, 1, 0.5)).toBe(0.5);
    expect(f.smoothstep(0, 1, 0.25)).toBe(0.15625);
  });

  it("mod is always non-negative for positive divisors", () => {
    expect(f.mod(-1, 3)).toBe(2);
    expect(f.mod(7, 3)).toBe(1);
  });

  it("noise uses the seed", () => {
    expect(createFunctions(1).noise(0.4, 0.8)).toBe(createFunctions(1).noise(0.4, 0.8));
  });
});
