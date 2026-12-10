import { describe, expect, it } from "vitest";
import { createFbm, createGauss, createPerlin, createRand, createRidged, createWorley } from "./fields";

const grid = (f: (x: number, y: number) => number, scale = 0.37, n = 40) => {
  const out: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) out.push(f(i * scale, j * scale));
  return out;
};
const mean = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const sd = (a: number[]) => { const m = mean(a); return Math.sqrt(mean(a.map((v) => (v - m) ** 2))); };

const makers: Record<string, (seed: number) => (...a: number[]) => number> = {
  rand: createRand, gauss: createGauss, perlin: createPerlin, worley: createWorley,
  fbm: (s) => { const f = createFbm(s); return (a, b, c, d) => f(a, b, c ?? 4, d); },
  ridged: (s) => { const f = createRidged(s); return (a, b, c, d) => f(a, b, c ?? 4, d); },
};

describe.each(Object.keys(makers))("%s", (name) => {
  const make = makers[name];
  it("is deterministic", () => {
    expect(grid(make(5))).toEqual(grid(make(5)));
  });
  it("stays within 0..1", () => {
    for (const v of grid(make(5), 0.173, 80)) { expect(v).toBeGreaterThanOrEqual(0); expect(v).toBeLessThanOrEqual(1); }
  });
  it("differs between seeds", () => {
    expect(grid(make(1))).not.toEqual(grid(make(2)));
  });
  it("differs with a per-call seed and matches when it is 0 or absent", () => {
    const f = make(3);
    const withSeed = (cs?: number) => (x: number, y: number) =>
      name === "fbm" || name === "ridged" ? f(x, y, 3, cs as number) : f(x, y, cs as number);
    expect(grid(withSeed(7))).not.toEqual(grid(withSeed(8)));
    expect(withSeed(0)(1.5, 2.5)).toBe(withSeed(undefined)(1.5, 2.5));
  });
  it("returns NaN for non-finite input", () => {
    const f = make(1);
    expect(f(NaN, 1)).toBeNaN();
    expect(f(1, Infinity)).toBeNaN();
    expect(f(-Infinity, 0)).toBeNaN();
  });
});

describe("rand", () => {
  it("is constant inside a lattice cell and roughly uniform", () => {
    const f = createRand(1);
    expect(f(2.1, 3.9)).toBe(f(2.9, 3.1));
    const vals: number[] = [];
    for (let j = 0; j < 100; j++) for (let i = 0; i < 100; i++) vals.push(f(i, j));
    expect(mean(vals)).toBeGreaterThan(0.47);
    expect(mean(vals)).toBeLessThan(0.53);
    const bins = new Array(10).fill(0);
    for (const v of vals) bins[Math.min(9, Math.floor(v * 10))]++;
    for (const c of bins) { expect(c).toBeGreaterThan(850); expect(c).toBeLessThan(1150); }
  });
  it("treats fractional per-call seeds as their integer part", () => {
    const f = createRand(1);
    expect(f(1, 2, 4.9)).toBe(f(1, 2, 4));
    expect(f(1, 2, NaN)).toBe(f(1, 2, 0));
  });
});

describe("gauss", () => {
  it("centres on 0.5 with a tighter spread than rand", () => {
    const g: number[] = [], r: number[] = [];
    const gf = createGauss(1), rf = createRand(1);
    for (let j = 0; j < 100; j++) for (let i = 0; i < 100; i++) { g.push(gf(i, j)); r.push(rf(i, j)); }
    expect(mean(g)).toBeGreaterThan(0.47);
    expect(mean(g)).toBeLessThan(0.53);
    expect(sd(g)).toBeLessThan(sd(r));
  });
});

describe("perlin", () => {
  it("is continuous", () => {
    const f = createPerlin(1);
    for (let i = 0; i < 200; i++) {
      const x = i * 0.413, y = i * 0.277;
      expect(Math.abs(f(x + 0.001, y) - f(x, y))).toBeLessThan(0.02);
    }
  });
  it("varies", () => {
    expect(sd(grid(createPerlin(1)))).toBeGreaterThan(0.05);
  });
});

describe("fbm and ridged", () => {
  for (const [name, make] of [["fbm", createFbm], ["ridged", createRidged]] as const) {
    it(`${name} rounds and clamps octaves to 1..8`, () => {
      const f = make(2);
      expect(f(1.3, 2.7, 0)).toBe(f(1.3, 2.7, 1));
      expect(f(1.3, 2.7, -5)).toBe(f(1.3, 2.7, 1));
      expect(f(1.3, 2.7, 100)).toBe(f(1.3, 2.7, 8));
      expect(f(1.3, 2.7, 2.6)).toBe(f(1.3, 2.7, 3));
      expect(f(1.3, 2.7, 3)).not.toBe(f(1.3, 2.7, 4));
    });
    it(`${name} returns NaN for non-finite octaves`, () => {
      expect(make(2)(1, 1, NaN)).toBeNaN();
      expect(make(2)(1, 1, Infinity)).toBeNaN();
    });
  }
});

describe("worley", () => {
  it("is 0 at a feature point and continuous", () => {
    const f = createWorley(1);
    // find the minimum over a fine scan of one cell: should be near 0
    let min = 1;
    for (let j = 0; j <= 100; j++) for (let i = 0; i <= 100; i++) min = Math.min(min, f(3 + i / 100, 4 + j / 100));
    expect(min).toBeLessThan(0.02);
    for (let i = 0; i < 200; i++) {
      const x = i * 0.413, y = i * 0.277;
      expect(Math.abs(f(x + 0.001, y) - f(x, y))).toBeLessThan(0.01);
    }
  });
});

describe("whole-number inputs", () => {
  const spread = (f: (x: number, y: number) => number, scale: number) => {
    const v: number[] = [];
    for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) v.push(f(x * scale, y * scale));
    expect(v.every((n) => n >= 0 && n <= 1)).toBe(true);
    return Math.max(...v) - Math.min(...v);
  };
  it.each([1, 4])("perlin varies on integer lattice inputs (scale %i)", (s) => {
    const p = createPerlin(1);
    expect(spread((x, y) => p(x, y), s)).toBeGreaterThan(0.3);
  });
  it.each([1, 4])("fbm and ridged vary on integer lattice inputs (scale %i)", (s) => {
    const f = createFbm(1), r = createRidged(1);
    expect(spread((x, y) => f(x, y, 4), s)).toBeGreaterThan(0.3);
    expect(spread((x, y) => r(x, y, 4), s)).toBeGreaterThan(0.3);
  });
  it("is deterministic", () => {
    expect(createPerlin(3)(5, 7)).toBe(createPerlin(3)(5, 7));
  });
  it("worley, rand and gauss already vary on integer inputs", () => {
    expect(spread(createWorley(1), 1)).toBeGreaterThan(0.3);
    expect(spread(createRand(1), 1)).toBeGreaterThan(0.3);
    expect(spread(createGauss(1), 1)).toBeGreaterThan(0.3);
  });
});
