import { describe, expect, it } from "vitest";
import { FormulaError } from "./formula/compile";
import { createHexGrid } from "./grid/hex";
import { createSquareGrid } from "./grid/square";
import { evaluateGrid, PipelineError } from "./pipeline";
import { evaluateScene, type SceneSpec } from "./scene";
import { parsePreset, PRESET_LIMITS, serializePreset } from "./preset/schema";
import { SHIPPED_PRESETS } from "./presets/shipped";

const grid = createSquareGrid(3, 2);
const values = (opts: Parameters<typeof evaluateGrid>[1], prop = "fillHue") =>
  evaluateGrid(grid, opts).map((r) => r.values[prop]);

describe("evaluateGrid equations", () => {
  it("makes an equation readable as a variable", () => {
    expect(values({ seed: 1, formulas: { fillHue: "n + 1" }, equations: [{ name: "n", formula: "x * 10" }] })).toEqual([
      1, 11, 21, 1, 11, 21,
    ]);
  });

  it("lets equations use sliders, cell variables and each other, in any order", () => {
    const out = values({
      seed: 1,
      sliders: { k: 2 },
      formulas: { fillHue: "b" },
      equations: [
        { name: "b", formula: "a + 1" }, // uses a later equation
        { name: "a", formula: "k * x + y" },
      ],
    });
    expect(out).toEqual([1, 3, 5, 2, 4, 6]);
  });

  it("orders a chain across three equations", () => {
    const out = values({
      seed: 1,
      formulas: { fillHue: "c" },
      equations: [
        { name: "c", formula: "b * 2" },
        { name: "b", formula: "a + 1" },
        { name: "a", formula: "x" },
      ],
    });
    expect(out).toEqual([2, 4, 6, 2, 4, 6]);
  });

  it("allows an unused equation, even one that is never read", () => {
    expect(values({ seed: 1, formulas: { fillHue: "5" }, equations: [{ name: "n", formula: "1" }] })).toEqual([5, 5, 5, 5, 5, 5]);
  });

  it("changes nothing without equations (undefined or empty)", () => {
    const base = values({ seed: 1, formulas: { fillHue: "x + y" } });
    expect(values({ seed: 1, formulas: { fillHue: "x + y" }, equations: [] })).toEqual(base);
  });

  it("reports a self-reference at the reference, attributed to the equation", () => {
    let err: unknown;
    try {
      evaluateGrid(grid, { seed: 1, formulas: {}, equations: [{ name: "n", formula: "1 + n" }] });
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(FormulaError);
    const fe = err as FormulaError;
    expect(fe.equation).toBe("n");
    expect(fe.property).toBeUndefined();
    expect([fe.start, fe.end]).toEqual([4, 5]);
    expect(fe.message).toMatch(/itself/);
  });

  it("reports a cycle at the reference that closes it", () => {
    let err: unknown;
    try {
      evaluateGrid(grid, {
        seed: 1,
        formulas: {},
        equations: [
          { name: "a", formula: "b + 1" },
          { name: "b", formula: "2 * a" },
        ],
      });
    } catch (e) {
      err = e;
    }
    const fe = err as FormulaError;
    expect(fe).toBeInstanceOf(FormulaError);
    expect(fe.equation).toBe("b");
    expect([fe.start, fe.end]).toEqual([4, 5]);
    expect(fe.message).toMatch(/a -> b -> a/);
  });

  it("attributes a bad formula to the equation", () => {
    try {
      evaluateGrid(grid, { seed: 1, formulas: {}, equations: [{ name: "n", formula: "1 + zzz" }] });
      throw new Error("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(FormulaError);
      expect((e as FormulaError).equation).toBe("n");
      expect((e as FormulaError).message).toMatch(/Unknown variable 'zzz'/);
    }
  });

  it("rejects equation names like slider names, and duplicates and clashes with sliders", () => {
    const bad = (equations: unknown, sliders?: Record<string, number>) => {
      try {
        evaluateGrid(grid, { seed: 1, formulas: {}, sliders, equations: equations as never });
      } catch (e) {
        return e;
      }
      return undefined;
    };
    for (const name of ["a b", "1a", "", "x", "q", "sin", "pi", "constructor", "true"]) {
      const e = bad([{ name, formula: "1" }]);
      expect(e, name).toBeInstanceOf(PipelineError);
      expect((e as PipelineError).kind).toBe("equation");
      expect((e as PipelineError).propertyName).toBe(name);
    }
    const dup = bad([{ name: "n", formula: "1" }, { name: "n", formula: "2" }]) as PipelineError;
    expect([dup.kind, dup.propertyName]).toEqual(["equation", "n"]);
    const clash = bad([{ name: "k", formula: "1" }], { k: 1 }) as PipelineError;
    expect([clash.kind, clash.propertyName]).toEqual(["equation", "k"]);
    expect(clash.message).toMatch(/slider/);
    expect((bad({}) as PipelineError).kind).toBe("equation");
    expect((bad([{ name: "n", formula: 3 }]) as PipelineError).kind).toBe("equation");
    expect((bad([null]) as PipelineError).kind).toBe("equation");
  });

  it("keeps a non-finite equation result in scope, falls back per property and reports the equation", () => {
    const reports: [string, number, number][] = [];
    const out = values({
      seed: 1,
      formulas: { fillHue: "n", size: "n + 1" },
      equations: [{ name: "n", formula: "1 / (x - 1)" }],
      onEquationNonFinite: (name, count, total) => reports.push([name, count, total]),
    });
    expect(out[0]).toBe(-1);
    expect(out[1]).toBe(evaluateGrid(grid, { seed: 1, formulas: {} })[1].values.fillHue); // default where x = 1
    expect(reports).toEqual([["n", 2, 6]]);
  });

  it("does not let a failing equation leak a stale value to the next cell", () => {
    const out = values({ seed: 1, formulas: { fillHue: "n" }, equations: [{ name: "n", formula: "1 / (x - 1)" }] });
    expect(out[2]).toBe(1);
    expect(out[3]).toBe(-1);
  });
});

describe("random field functions end to end", () => {
  it("evaluates each field in a formula and through an equation", () => {
    const big = createSquareGrid(6, 6);
    for (const call of ["rand(x, y)", "gauss(x, y, 3)", "perlin(x * 0.4, y * 0.4)", "fbm(x * 0.4, y * 0.4, 4)", "ridged(x * 0.4, y * 0.4, 3, 7)", "worley(x * 0.4, y * 0.4)"]) {
      const direct = evaluateGrid(big, { formulas: { size: call }, seed: 1 }).map((r) => r.values.size);
      const viaEq = evaluateGrid(big, { formulas: { size: "f" }, equations: [{ name: "f", formula: call }], seed: 1 }).map((r) => r.values.size);
      expect(viaEq).toEqual(direct);
      expect(new Set(direct).size).toBeGreaterThan(1);
    }
  });

  it("reports a wrong argument count", () => {
    expect(() => evaluateGrid(grid, { formulas: { size: "fbm(x, y)" }, seed: 1 })).toThrow(/takes 3 to 4 arguments/);
  });

  it("reserves the field function names", () => {
    expect(() => evaluateGrid(grid, { formulas: {}, seed: 1, sliders: { rand: 1 } })).toThrow(/reserved/i);
  });
});

describe("evaluateScene equations", () => {
  const EQ = [
    { name: "n", formula: "noise(u * 4, v * 4)" },
    { name: "m", formula: "n * n + r * k" },
  ];
  const withEq: SceneSpec = {
    equations: EQ,
    layers: [
      { shape: "polygon", formulas: { size: "0.2 + 0.6 * n", fillHue: "mix(0.1, 0.9, m) * 360" } },
      { shape: "circle", formulas: { size: "0.1 + m / 4", rotation: "n * 90 + x" } },
    ],
  };
  const pasted: SceneSpec = {
    layers: [
      { shape: "polygon", formulas: { size: "0.2 + 0.6 * (noise(u * 4, v * 4))", fillHue: "mix(0.1, 0.9, ((noise(u * 4, v * 4)) * (noise(u * 4, v * 4)) + r * k)) * 360" } },
      { shape: "circle", formulas: { size: "0.1 + ((noise(u * 4, v * 4)) * (noise(u * 4, v * 4)) + r * k) / 4", rotation: "(noise(u * 4, v * 4)) * 90 + x" } },
    ],
  };

  for (const [label, g] of [["square", createSquareGrid(9, 7)], ["hex", createHexGrid(8, 6, "flat")]] as const) {
    it(`equals the same scene with the expressions pasted in (${label} grid)`, () => {
      const a = evaluateScene(g, withEq, { seed: 7, sliders: { k: 0.37 } });
      const b = evaluateScene(g, pasted, { seed: 7, sliders: { k: 0.37 } });
      expect(a.layers.map((l) => l.records.map((r) => r.values))).toEqual(b.layers.map((l) => l.records.map((r) => r.values)));
      expect(a.layers[0].records.some((r) => r.values.size !== 0.5)).toBe(true);
    });
  }

  it("reports a non-finite equation once, not once per layer", () => {
    const calls: string[] = [];
    evaluateScene(
      grid,
      { equations: [{ name: "n", formula: "1 / (x - 1)" }], layers: [{ shape: "circle", formulas: { size: "n" } }, { shape: "circle", formulas: { size: "n" } }] },
      { seed: 1, onEquationNonFinite: (name) => calls.push(name) },
    );
    expect(calls).toEqual(["n"]);
  });

  it("does not stamp a layer index on an equation problem", () => {
    const run = (equations: unknown) => {
      try {
        evaluateScene(grid, { equations, layers: [{ shape: "circle" }] } as SceneSpec, { seed: 1 });
      } catch (e) {
        return e as FormulaError & PipelineError;
      }
      throw new Error("should have thrown");
    };
    expect(run([{ name: "n", formula: "n" }]).layerIndex).toBeUndefined();
    expect(run([{ name: "x", formula: "1" }]).layerIndex).toBeUndefined();
    expect(run([{ name: "x", formula: "1" }]).kind).toBe("equation");
  });

  it("checks equation names even with no layers, and rejects a clash with a slider", () => {
    expect(() => evaluateScene(grid, { equations: [{ name: "a b", formula: "1" }], layers: [] }, { seed: 1 })).toThrow(PipelineError);
    expect(() => evaluateScene(grid, { equations: [{ name: "k", formula: "1" }], layers: [] }, { seed: 1, sliders: { k: 1 } })).toThrow(/slider/);
  });
});

describe("preset equations", () => {
  const GOOD = () => ({
    version: 1,
    grid: { kind: "square", cols: 4, rows: 4 },
    seed: 1,
    background: { hue: 0, saturation: 0, lightness: 0.1 },
    layers: [{ shape: "circle", formulas: { size: "0.2 + 0.6 * n" } }],
    sliders: [{ name: "k1", value: 0.5, min: 0, max: 1, step: 0.01 }],
    equations: [{ name: "n", formula: "noise(u * 4, v * 4)" }],
  });
  const parse = (mutate: (p: ReturnType<typeof GOOD>) => unknown) => parsePreset(mutate(GOOD()));

  it("limits equations to 32", () => {
    expect(PRESET_LIMITS.equations).toBe(32);
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `e${i}`, formula: "1" }));
    expect(parse((p) => ({ ...p, equations: many(32) })).ok).toBe(true);
    const r = parse((p) => ({ ...p, equations: many(33) }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/^equations: .*32/);
  });

  it("accepts and keeps equations", () => {
    const r = parse((p) => p);
    expect(r.ok && r.preset.equations).toEqual([{ name: "n", formula: "noise(u * 4, v * 4)" }]);
  });

  it("rejects bad names, duplicates and clashes with sliders, with a path", () => {
    const err = (equations: unknown) => {
      const r = parse((p) => ({ ...p, equations }));
      return r.ok ? [] : r.errors;
    };
    expect(err([{ name: "a b", formula: "1" }])[0]).toMatch(/^equations\[0\]\.name: /);
    expect(err([{ name: "x", formula: "1" }])[0]).toMatch(/^equations\[0\]\.name: .*reserved/);
    expect(err([{ name: "n", formula: "1" }, { name: "n", formula: "2" }])[0]).toMatch(/^equations\[1\]\.name: duplicate equation name 'n'/);
    expect(err([{ name: "k1", formula: "1" }])[0]).toMatch(/^equations\[0\]\.name: .*slider/);
  });

  it("limits the formula length like layer formulas", () => {
    const long = "1".repeat(PRESET_LIMITS.formulaLength + 1);
    const r = parse((p) => ({ ...p, equations: [{ name: "n", formula: long }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors[0]).toMatch(/^equations\[0\]\.formula: .*too long/);
    expect(parse((p) => ({ ...p, equations: [{ name: "n", formula: "1".repeat(PRESET_LIMITS.formulaLength) }] })).ok).toBe(true);
  });

  it("uses strict objects and type checks", () => {
    expect(parse((p) => ({ ...p, equations: [{ name: "n", formula: "1", extra: 1 }] })).ok).toBe(false);
    expect(parse((p) => ({ ...p, equations: [{ name: "n" }] })).ok).toBe(false);
    expect(parse((p) => ({ ...p, equations: [{ name: 3, formula: "1" }] })).ok).toBe(false);
    expect(parse((p) => ({ ...p, equations: "n" })).ok).toBe(false);
  });

  it("still loads a preset without equations (old files) and leaves the field out", () => {
    const { equations: _e, ...old } = GOOD();
    const r = parsePreset(old);
    expect(r.ok).toBe(true);
    if (r.ok) expect("equations" in r.preset).toBe(false);
  });

  it("serializes equations after sliders, and omits an empty or missing list", () => {
    const r = parse((p) => p);
    if (!r.ok) throw new Error("fixture must be valid");
    const text = serializePreset(r.preset);
    expect(Object.keys(JSON.parse(text))).toEqual(["version", "grid", "seed", "background", "layers", "sliders", "equations"]);
    expect(Object.keys(JSON.parse(text).equations[0])).toEqual(["name", "formula"]);
    expect(parsePreset(JSON.parse(text))).toEqual(r);
    expect("equations" in JSON.parse(serializePreset({ ...r.preset, equations: [] }))).toBe(false);
    const { equations: _e, ...without } = r.preset;
    expect("equations" in JSON.parse(serializePreset(without))).toBe(false);
  });

  it("leaves every shipped preset without equations", () => {
    for (const p of SHIPPED_PRESETS) expect("equations" in JSON.parse(serializePreset(p))).toBe(false);
  });
});
