import { describe, expect, it } from "vitest";
import { createHexGrid } from "@gcc/core";
import { makePreset } from "./testing";
import { buildFrame, createPresetGrid, DEFAULT_MAX_CELL_LAYERS, describeEvalError } from "./frame";

describe("createPresetGrid", () => {
  it("maps the three grid kinds", () => {
    expect(createPresetGrid({ kind: "square", cols: 3, rows: 2 }).kind).toBe("square");
    const flat = createPresetGrid({ kind: "hex-flat", cols: 4, rows: 3 });
    const pointy = createPresetGrid({ kind: "hex-pointy", cols: 4, rows: 3 });
    expect(flat.kind).toBe("hex");
    expect(flat.width).toBe(createHexGrid(4, 3, "flat").width);
    expect(pointy.width).toBe(createHexGrid(4, 3, "pointy").width);
    expect(pointy.width).not.toBe(flat.width);
  });
});

describe("buildFrame", () => {
  it("evaluates a preset", () => {
    const result = buildFrame(makePreset({ grid: { kind: "square", cols: 3, rows: 2 } }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.frame.grid.cols).toBe(3);
    expect(result.frame.scene.layers[0].records).toHaveLength(6);
    expect(result.frame.warnings).toEqual([]);
  });

  it("uses the seed override instead of the preset seed, and the preset seed otherwise", () => {
    const noise = makePreset({
      grid: { kind: "square", cols: 4, rows: 4 },
      layers: [{ shape: "circle", formulas: { size: "0.3 + 0.6 * noise(u * 5, v * 5)" } }],
    });
    const sizes = (seed?: number) => {
      const r = buildFrame(noise, seed === undefined ? {} : { seed });
      if (!r.ok) throw new Error(r.errors.join("; "));
      return r.frame.scene.layers[0].records.map((c) => c.values.size);
    };
    expect(sizes(1)).toEqual(sizes());
    expect(sizes(2)).not.toEqual(sizes());
    expect(sizes(0)).not.toEqual(sizes(1));
  });

  it("rejects a seed that is not a finite number", () => {
    for (const seed of [NaN, Infinity]) {
      const r = buildFrame(makePreset(), { seed });
      expect(r).toEqual({ ok: false, kind: "invalid", errors: ["seed must be a whole number from -2147483648 to 2147483647"] });
    }
  });

  it("rejects a seed that is not a 32-bit whole number (noise would truncate or wrap it)", () => {
    for (const seed of [1.5, 4294967297, 2147483648, -2147483649]) {
      const r = buildFrame(makePreset(), { seed });
      expect(r, String(seed)).toEqual({ ok: false, kind: "invalid", errors: ["seed must be a whole number from -2147483648 to 2147483647"] });
    }
    for (const seed of [0, -5, 2147483647, -2147483648]) expect(buildFrame(makePreset(), { seed }).ok, String(seed)).toBe(true);
  });

  it("rejects a maxCellLayers that is not a positive whole number", () => {
    for (const maxCellLayers of [NaN, -1, 0, 1.5, Infinity]) {
      const r = buildFrame(makePreset(), { maxCellLayers });
      expect(r, String(maxCellLayers)).toEqual({ ok: false, kind: "invalid", errors: ["maxCellLayers must be a whole number of at least 1"] });
    }
    expect(buildFrame(makePreset(), { maxCellLayers: 1 }).ok).toBe(true);
  });

  it("passes slider values to the formulas", () => {
    const preset = makePreset({
      layers: [{ shape: "circle", formulas: { size: "k" } }],
      sliders: [{ name: "k", value: 0.25, min: 0, max: 1, step: 0.05 }],
    });
    const r = buildFrame(preset);
    expect(r.ok && r.frame.scene.layers[0].records[0].values.size).toBe(0.25);
  });

  it("refuses more work than maxCellLayers before evaluating anything", () => {
    const preset = makePreset({ grid: { kind: "square", cols: 10, rows: 10 }, layers: [makePreset().layers[0], makePreset().layers[0]] });
    const r = buildFrame(preset, { maxCellLayers: 199 });
    expect(r).toEqual({
      ok: false,
      kind: "limit",
      errors: ["Too much work: 100 cells x 2 layers = 200 cell-layers; the limit is 199"],
    });
    expect(buildFrame(preset, { maxCellLayers: 200 }).ok).toBe(true);
    expect(DEFAULT_MAX_CELL_LAYERS).toBe(1_500_000);
  });

  it("reports a formula error with its layer and property", () => {
    const r = buildFrame(makePreset({ layers: [makePreset().layers[0], { shape: "circle", formulas: { size: "nope(" } }] }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.kind).toBe("evaluate");
    expect(r.errors).toHaveLength(1);
    expect(r.errors[0]).toMatch(/^layer 2, size: .*\(at char \d+\)$/);
  });

  it("reports an unknown variable, and q on a square grid", () => {
    const unknown = buildFrame(makePreset({ layers: [{ shape: "circle", formulas: { size: "foo + 1" } }] }));
    expect(!unknown.ok && unknown.errors[0]).toContain("Unknown variable 'foo'");
    const q = buildFrame(makePreset({ layers: [{ shape: "circle", formulas: { fillHue: "q" } }] }));
    expect(!q.ok && q.errors[0]).toContain("Unknown variable 'q'");
    const hex = buildFrame(makePreset({ grid: { kind: "hex-flat", cols: 2, rows: 2 }, layers: [{ shape: "circle", formulas: { fillHue: "q" } }] }));
    expect(hex.ok).toBe(true);
  });

  it("collects a warning when a formula gives non-finite numbers", () => {
    const r = buildFrame(makePreset({ grid: { kind: "square", cols: 2, rows: 2 }, layers: [{ shape: "circle", formulas: { size: "1 / 0" } }] }));
    expect(r.ok && r.frame.warnings).toEqual(["layer 1 size: 4 of 4 cells were not finite numbers; the default is used there"]);
  });
});

describe("buildFrame equations", () => {
  const preset = (equations: { name: string; formula: string }[], size = "n / 4") =>
    makePreset({ grid: { kind: "square", cols: 2, rows: 1 }, equations, layers: [{ shape: "circle", formulas: { size } }] });

  it("evaluates equations the layers read", () => {
    const r = buildFrame(preset([{ name: "n", formula: "x + 1" }]));
    expect(r.ok && r.frame.scene.layers[0].records.map((c) => c.values.size)).toEqual([0.25, 0.5]);
  });

  it("collects a warning for a non-finite equation", () => {
    const r = buildFrame(preset([{ name: "n", formula: "1 / 0" }]));
    expect(r.ok && r.frame.warnings).toContain("equation n: 2 of 2 cells were not finite numbers");
  });

  it("describes an equation error with its name and position", () => {
    const r = buildFrame(preset([{ name: "n", formula: "1 + n" }]));
    expect(!r.ok && r.errors[0]).toBe("equation n: Equation 'n' uses itself (chars 4-5)");
    const bad = buildFrame(preset([{ name: "x", formula: "1" }]));
    expect(!bad.ok && bad.errors[0]).toBe("Equation name 'x' is reserved");
  });
});

describe("describeEvalError", () => {
  it("falls back to the message for other errors", () => {
    expect(describeEvalError(new Error("boom"))).toBe("boom");
    expect(describeEvalError("text")).toBe("text");
  });
});

describe("buildFrame polygons", () => {
  const tri: [number, number][] = [[0, -1], [1, 1], [-1, 1]];
  it("passes the preset's polygons to the scene", () => {
    const r = buildFrame(makePreset({ polygons: [{ name: "T", points: tri, fillRule: "evenodd" }], layers: [{ shape: "custom", polygon: "T", formulas: {} }] }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.frame.scene.layers[0].polygon).toEqual({ name: "T", points: tri, fillRule: "evenodd" });
  });

  it("reports an unknown polygon with the layer number", () => {
    const r = buildFrame(makePreset({ polygons: [{ name: "T", points: tri }], layers: [{ shape: "circle", formulas: {} }, { shape: "custom", polygon: "U", formulas: {} }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/Layer 2: unknown polygon 'U'/);
  });
});

describe("buildFrame: hidden layers", () => {
  const preset = makePreset({
    layers: [{ shape: "circle", formulas: {} }, { shape: "circle", hidden: true, formulas: {} }, { shape: "circle", formulas: {} }],
  });
  it("passes hidden through: the layer stays in place but is not drawn", () => {
    const r = buildFrame(preset);
    if (!r.ok) throw new Error(r.errors.join("; "));
    expect(r.frame.scene.layers.map((l) => l.drawn)).toEqual([true, false, true]);
  });
  it("accepts a view filter", () => {
    const r = buildFrame(preset, { visibleLayers: [1] });
    if (!r.ok) throw new Error(r.errors.join("; "));
    expect(r.frame.scene.layers.map((l) => l.drawn)).toEqual([false, true, false]);
  });
  it("still reports a formula error in a hidden layer", () => {
    const r = buildFrame(makePreset({ layers: [{ shape: "circle", hidden: true, formulas: { size: "1 +" } }] }));
    expect(r.ok).toBe(false);
  });
});

describe("buildFrame path polygons", () => {
  it("flattens a path entry of the preset", () => {
    const r = buildFrame(makePreset({ polygons: [{ name: "T", path: "M0 0 H4 V4 H0 Z" }], layers: [{ shape: "custom", polygon: "T", formulas: {} }] }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.frame.scene.layers[0].polygon?.points).toEqual([[-1, -1], [1, -1], [1, 1], [-1, 1]]);
  });
});
