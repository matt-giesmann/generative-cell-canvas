import { describe, it, expect } from "vitest";
import { createFunctions, FUNCTION_ARITY } from "./functions";

describe("createFunctions", () => {
  const f = createFunctions(1);

  it("exposes the whitelist", () => {
    expect(Object.keys(f).sort()).toEqual(
      ["abs", "ceil", "clamp", "cos", "floor", "max", "min", "mix", "mod", "noise", "pow", "sin", "smoothstep", "sqrt", "tan", "rand", "gauss", "perlin", "fbm", "ridged", "worley"].sort()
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

  it("smoothstep honours both edges", () => {
    expect(f.smoothstep(2, 4, 3)).toBe(0.5);
    expect(f.smoothstep(2, 4, 2.5)).toBe(0.15625);
  });

  it("mod handles boundaries, fractions and negative divisors", () => {
    expect(f.mod(-3, 3)).toBe(0);
    expect(f.mod(5.5, 2)).toBe(1.5);
    // Matches GLSL's x - y * floor(x / y).
    expect(f.mod(5, -3)).toBe(-1);
  });

  it("basic math functions behave", () => {
    expect(f.cos(0)).toBe(1);
    expect(f.sin(0)).toBe(0);
    expect(f.tan(0)).toBe(0);
    expect(f.abs(-2)).toBe(2);
    expect(f.floor(-1.5)).toBe(-2);
    expect(f.ceil(1.2)).toBe(2);
    expect(f.sqrt(9)).toBe(3);
    expect(f.pow(2, 3)).toBe(8);
    expect(f.min(1, 2)).toBe(1);
    expect(f.max(1, 2)).toBe(2);
  });

  it("works when called as properties, as the compiler generates", () => {
    expect(f["sin"](0)).toBe(0);
    expect(f["mix"](0, 10, 0.5)).toBe(5);
  });

  it("noise differs between seeds and stays within 0..1", () => {
    for (const [x, y] of [[0.4, 0.8], [3.7, 1.3]]) {
      const a = createFunctions(1).noise(x, y);
      const b = createFunctions(2).noise(x, y);
      expect(a).not.toBe(b);
      for (const v of [a, b]) {
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(1);
      }
    }
  });
});

describe("FUNCTION_ARITY", () => {
  it("has an entry for exactly the whitelisted functions", () => {
    expect(Object.keys(FUNCTION_ARITY).sort()).toEqual(Object.keys(createFunctions(1)).sort());
  });

  it("matches the GLSL signatures", () => {
    expect(FUNCTION_ARITY).toMatchObject({ sin: 1, pow: 2, min: 2, max: 2, mod: 2, noise: 2, mix: 3, clamp: 3, smoothstep: 3 });
  });

  it("gives the random field functions optional-seed ranges", () => {
    expect(FUNCTION_ARITY).toMatchObject({
      rand: [2, 3], gauss: [2, 3], perlin: [2, 3], worley: [2, 3], fbm: [3, 4], ridged: [3, 4],
    });
  });

  it("exposes working field functions", () => {
    const f = createFunctions(1);
    for (const name of ["rand", "gauss", "perlin", "worley"]) {
      const v = f[name](1.5, 2.5);
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
    for (const name of ["fbm", "ridged"]) expect(f[name](1.5, 2.5, 3)).toBeLessThanOrEqual(1);
  });
});
