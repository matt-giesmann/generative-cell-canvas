import { describe, expect, it, vi } from "vitest";
import { createSquareGrid } from "./grid/square";
import { createHexGrid } from "./grid/hex";
import { evaluateGrid, PipelineError, type EquationCache } from "./pipeline";
import { evaluateScene } from "./scene";

const guideCalls = vi.hoisted(() => ({ n: 0 }));
vi.mock("./guides", async (importOriginal) => {
  const real = await importOriginal<typeof import("./guides")>();
  return { ...real, computeGuideField: (...a: Parameters<typeof real.computeGuideField>) => { guideCalls.n++; return real.computeGuideField(...a); } };
});

const RIVER = { name: "river", path: "M0 0.5 L1 0.5" };
const sizeOf = (formula: string) => ({ shape: "circle", formulas: { size: formula } });

describe("guide variables in formulas", () => {
  it("reads <name>_d, <name>_t and <name>_a end to end", () => {
    const grid = createSquareGrid(4, 4); // cells at y 0.5, 1.5, 2.5, 3.5; the line is at y 2
    const out = evaluateGrid(grid, { formulas: { size: "river_d", fillHue: "river_t", rotation: "river_a" }, seed: 1, guides: [RIVER] });
    expect(out[0].values.size).toBeCloseTo(1.5 / 4, 10);
    expect(out[8].values.size).toBeCloseTo(0.5 / 4, 10);
    expect(out[0].values.fillHue).toBeCloseTo(0.125, 10); // cell centre x 0.5 of 4
    expect(out[3].values.fillHue).toBeCloseTo(0.875, 10);
    expect(out[0].values.rotation).toBe(0);
  });

  it("works through an equation, on hex grids, and with abs()", () => {
    const grid = createHexGrid(5, 5, "flat");
    const out = evaluateGrid(grid, { formulas: { size: "w" }, seed: 1, guides: [RIVER], equations: [{ name: "w", formula: "abs(river_d) + 0.1" }] });
    expect(out.every((r) => r.values.size >= 0.1)).toBe(true);
  });

  it("without guides, a guide variable is an unknown name as before", () => {
    expect(() => evaluateGrid(createSquareGrid(2, 2), { formulas: { size: "river_d" }, seed: 1 })).toThrow();
  });

  it("computes each guide once per scene, shared across layers", () => {
    guideCalls.n = 0;
    evaluateScene(createSquareGrid(6, 6), { layers: [sizeOf("river_d"), sizeOf("river_t"), sizeOf("river_d + river_a")], guides: [RIVER] }, { seed: 1 });
    expect(guideCalls.n).toBe(1);
  });

  it("computes a guide that only an equation mentions, and not one nothing mentions", () => {
    guideCalls.n = 0;
    evaluateScene(
      createSquareGrid(6, 6),
      { layers: [sizeOf("w"), sizeOf("0.5")], equations: [{ name: "w", formula: "river_d" }], guides: [RIVER, { name: "unused", path: "M0 0 L1 1" }] },
      { seed: 1 },
    );
    expect(guideCalls.n).toBe(1);
    guideCalls.n = 0;
    evaluateScene(createSquareGrid(6, 6), { layers: [sizeOf("0.5")], guides: [RIVER] }, { seed: 1 });
    expect(guideCalls.n).toBe(0);
  });

  it("does not compute for hidden layers, but still reports a bad guide", () => {
    guideCalls.n = 0;
    evaluateScene(createSquareGrid(6, 6), { layers: [{ ...sizeOf("river_d"), hidden: true }], guides: [RIVER] }, { seed: 1 });
    expect(guideCalls.n).toBe(0);
    expect(() => evaluateScene(createSquareGrid(6, 6), { layers: [{ ...sizeOf("0.5"), hidden: true }], guides: [{ name: "g", path: "M0 0 L" }] }, { seed: 1 })).toThrow(/Guide .g./);
  });

  it("shares the field through the cache but recomputes when the grid differs", () => {
    guideCalls.n = 0;
    const cache: EquationCache = {};
    const opts = { formulas: { size: "river_d" }, seed: 1, guides: [RIVER], equationCache: cache };
    evaluateGrid(createSquareGrid(3, 3), opts);
    evaluateGrid(createSquareGrid(3, 3), opts);
    expect(guideCalls.n).toBe(1);
    evaluateGrid(createSquareGrid(4, 4), opts);
    expect(guideCalls.n).toBe(2);
  });
});

describe("guide name checks", () => {
  const grid = createSquareGrid(2, 2);
  const run = (o: Record<string, unknown>) => () => evaluateGrid(grid, { formulas: {}, seed: 1, ...o });
  const kindOf = (fn: () => unknown) => { try { fn(); } catch (e) { return e instanceof PipelineError ? e : null; } return null; };

  it("refuses bad, reserved and duplicate guide names", () => {
    expect(run({ guides: [{ name: "1a", path: "M0 0 L1 1" }] })).toThrow(/Invalid guide name/);
    expect(run({ guides: [{ name: "theta", path: "M0 0 L1 1" }] })).toThrow(/reserved/);
    expect(run({ guides: [RIVER, RIVER] })).toThrow(/Duplicate guide name 'river'/);
    expect(kindOf(run({ guides: [RIVER, RIVER] }))?.kind).toBe("guide");
  });

  it("refuses a guide named like a slider or an equation", () => {
    expect(run({ guides: [RIVER], sliders: { river: 1 } })).toThrow(/already used by a slider/);
    expect(run({ guides: [RIVER], equations: [{ name: "river", formula: "1" }] })).toThrow(/already used by an equation/);
  });

  it("refuses a slider or equation named like a generated variable, saying which guide makes it", () => {
    expect(run({ guides: [RIVER], sliders: { river_d: 1 } })).toThrow(/Slider name 'river_d' is already used by guide 'river'/);
    expect(kindOf(run({ guides: [RIVER], sliders: { river_d: 1 } }))?.kind).toBe("slider");
    expect(run({ guides: [RIVER], equations: [{ name: "river_a", formula: "1" }] })).toThrow(/Equation name 'river_a' is already used by guide 'river'/);
    expect(kindOf(run({ guides: [RIVER], equations: [{ name: "river_a", formula: "1" }] }))?.kind).toBe("equation");
  });

  it("names the guide and the problem for a bad path", () => {
    expect(run({ guides: [{ name: "g", path: "M 0 0 L 1 x" }] })).toThrow(/Guide 'g' path: .*at character 11/);
  });

  it("refuses more than 8 guides", () => {
    const nine = Array.from({ length: 9 }, (_, i) => ({ name: `g${i}`, path: "M0 0 L1 1" }));
    expect(run({ guides: nine })).toThrow(/at most 8 guides/);
  });
});
