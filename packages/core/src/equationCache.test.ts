import { beforeEach, describe, expect, it, vi } from "vitest";
import { FormulaError } from "./formula/compile";
import { createSquareGrid } from "./grid/square";
import { evaluateGrid, type EquationCache } from "./pipeline";
import { evaluateScene, type SceneSpec } from "./scene";

// Count how many times each formula text is evaluated (compile is wrapped, so every call of a compiled formula counts).
const calls = vi.hoisted(() => new Map<string, number>());
vi.mock("./formula/compile", async (importOriginal) => {
  const real = await importOriginal<typeof import("./formula/compile")>();
  return {
    ...real,
    compileFormula: (text: string, opts: Parameters<typeof real.compileFormula>[1]) => {
      const fn = real.compileFormula(text, opts);
      const wrapped = ((scope: Record<string, number>) => {
        calls.set(text, (calls.get(text) ?? 0) + 1);
        return fn(scope);
      }) as typeof fn;
      Object.defineProperty(wrapped, "variables", { value: fn.variables });
      return wrapped;
    },
  };
});

const grid = createSquareGrid(5, 4);
const cells = 20;
const EQ = [
  { name: "b", formula: "a + 1" },
  { name: "a", formula: "x * 3 + y + noise(u * 4, v * 4)" },
];
const layer = { shape: "circle", formulas: { size: "0.1 + b / 100", fillHue: "a * 10" } };
const scene = (n: number, extra: Partial<SceneSpec> = {}): SceneSpec => ({
  equations: EQ,
  layers: Array.from({ length: n }, () => ({ ...layer })),
  ...extra,
});

beforeEach(() => calls.clear());

describe("equation cache", () => {
  it("evaluates each equation once per cell for any number of layers", () => {
    evaluateScene(grid, scene(3), { seed: 1 });
    expect(calls.get(EQ[0].formula)).toBe(cells);
    expect(calls.get(EQ[1].formula)).toBe(cells);
  });

  it("gives identical records with and without the cache", () => {
    const a = evaluateScene(grid, scene(3), { seed: 4 });
    const opts = { seed: 4, formulas: layer.formulas, equations: EQ };
    const plain = evaluateGrid(grid, opts);
    const cache: EquationCache = {};
    const first = evaluateGrid(grid, { ...opts, equationCache: cache });
    const second = evaluateGrid(grid, { ...opts, equationCache: cache });
    expect(first).toEqual(plain);
    expect(second).toEqual(plain);
    const sceneKeys = Object.keys(a.layers[0].records[0].values);
    for (const l of a.layers) {
      expect(l.records.map((r) => r.values)).toEqual(
        plain.map((r) => Object.fromEntries(sceneKeys.map((k) => [k, r.values[k]]))),
      );
    }
  });

  it("keeps non-finite equation results and reports them once", () => {
    const warned: string[] = [];
    const nf: SceneSpec = {
      equations: [{ name: "bad", formula: "1 / (x - 1)" }],
      layers: [{ shape: "circle", formulas: { size: "bad" } }, { shape: "circle", formulas: { size: "bad" } }],
    };
    const fallbackWarnings: number[] = [];
    const out = evaluateScene(grid, nf, {
      seed: 1,
      onEquationNonFinite: (n, c) => warned.push(`${n}:${c}`),
      onNonFinite: (i, _p, c) => fallbackWarnings[i] = c,
    });
    expect(warned).toEqual(["bad:4"]);
    expect(fallbackWarnings).toEqual([4, 4]);
    expect(out.layers[1].records.map((r) => r.values.size)).toEqual(out.layers[0].records.map((r) => r.values.size));
  });

  it("does not fill the cache from hidden layers: the first drawn layer computes", () => {
    const s = scene(3);
    s.layers[0].hidden = true;
    const out = evaluateScene(grid, s, { seed: 1 });
    expect(calls.get(EQ[1].formula)).toBe(cells);
    expect(out.layers[0].drawn).toBe(false);
    expect(out.layers[1].records.length).toBe(cells);
    expect(out.layers[2].records).toEqual(out.layers[1].records);
  });

  it("does not fill the cache from validateOnly or a spotlight-filtered layer", () => {
    evaluateScene(grid, scene(3), { seed: 1, visibleLayers: [2] });
    expect(calls.get(EQ[1].formula)).toBe(cells);
    calls.clear();
    const cache: EquationCache = {};
    evaluateGrid(grid, { seed: 1, formulas: {}, equations: EQ, equationCache: cache, validateOnly: true });
    expect(calls.size).toBe(0);
    expect(cache.values).toBeUndefined();
  });

  it("falls back to normal evaluation when the cache does not match", () => {
    const cache: EquationCache = {};
    evaluateGrid(grid, { seed: 1, formulas: {}, equations: EQ, equationCache: cache });
    calls.clear();
    const other = createSquareGrid(3, 3);
    const recs = evaluateGrid(other, { seed: 1, formulas: layer.formulas, equations: EQ, equationCache: cache });
    expect(recs).toEqual(evaluateGrid(other, { seed: 1, formulas: layer.formulas, equations: EQ }));
    expect(calls.get(EQ[1].formula)).toBeGreaterThanOrEqual(9);
    calls.clear();
    const renamed = [{ name: "b", formula: "x" }, { name: "c", formula: "y" }];
    const r2 = evaluateGrid(grid, { seed: 1, formulas: { size: "b + c" }, equations: renamed, equationCache: cache });
    expect(r2).toEqual(evaluateGrid(grid, { seed: 1, formulas: { size: "b + c" }, equations: renamed }));
  });

  it("still reports compile errors with the right layer and equation", () => {
    const bad = scene(3);
    bad.layers[1].formulas = { size: "nope(" };
    let err: unknown;
    try { evaluateScene(grid, bad, { seed: 1 }); } catch (e) { err = e; }
    expect(err).toBeInstanceOf(FormulaError);
    expect((err as FormulaError).layerIndex).toBe(1);
    const badEq = scene(2, { equations: [...EQ, { name: "z", formula: "1 +" }] });
    try { evaluateScene(grid, badEq, { seed: 1 }); } catch (e) { err = e; }
    expect((err as FormulaError).equation).toBe("z");
    expect((err as FormulaError).layerIndex).toBeUndefined();
  });
});
