import { describe, expect, it } from "vitest";
import { createHexGrid } from "../grid/hex";
import { createSquareGrid } from "../grid/square";
import type { Grid } from "../grid/types";
import { SHIPPED_PRESETS } from "../presets/shipped";
import { renderSceneToSvg } from "../render/svg";
import { evaluateScene } from "../scene";
import { describeSvgRisk, estimateSvgBytes, SVG_COMFORT_CELLS, SVG_MAX_BYTES, SVG_WARN_BYTES } from "./svgRisk";

describe("limits", () => {
  it("are the documented values", () => {
    expect(SVG_COMFORT_CELLS).toBe(150 * 150);
    expect(SVG_WARN_BYTES).toBe(20_000_000);
    expect(SVG_MAX_BYTES).toBe(200_000_000);
  });
});

describe("estimateSvgBytes", () => {
  const gridOf = (p: (typeof SHIPPED_PRESETS)[number]): Grid =>
    p.grid.kind === "square" ? createSquareGrid(p.grid.cols, p.grid.rows) : createHexGrid(p.grid.cols, p.grid.rows, p.grid.kind === "hex-pointy" ? "pointy" : "flat");

  it.each(SHIPPED_PRESETS.map((p) => [p.name, p] as const))("%s: errs high but stays close to the real size", (_name, preset) => {
    const grid = gridOf(preset);
    const scene = evaluateScene(grid, { background: preset.background, layers: preset.layers }, {
      seed: preset.seed,
      sliders: Object.fromEntries(preset.sliders.map((s) => [s.name, s.value])),
    });
    const actual = renderSceneToSvg(grid, scene, { width: 1000 }).length;
    const estimate = estimateSvgBytes(scene);
    expect(estimate).toBeGreaterThanOrEqual(actual * 0.9);
    expect(estimate).toBeLessThanOrEqual(actual * 1.8);
  });

  it("is not below the real size for a heavy 64-sided scene at the widths the web can choose", () => {
    const grid = createSquareGrid(100, 100);
    const scene = evaluateScene(grid, { layers: [{ shape: "polygon", formulas: { sides: "64", size: "1.4", strokeWidth: "0.1", strokeAlign: "0" } }] }, { seed: 1 });
    const estimate = estimateSvgBytes(scene);
    for (const width of [1080, 2160, 3840, 8192]) {
      const actual = renderSceneToSvg(grid, scene, { width }).length;
      expect(estimate, `width ${width}`).toBeGreaterThanOrEqual(actual);
    }
  }, 60_000);

  it("grows with the cell count and the layer count", () => {
    const spec = (n: number) => ({ layers: Array.from({ length: n }, () => ({ shape: "polygon", formulas: { strokeWidth: "0.1" } })) });
    const est = (cols: number, layers: number) => {
      const grid = createSquareGrid(cols, cols);
      return estimateSvgBytes(evaluateScene(grid, spec(layers), { seed: 1 }));
    };
    expect(est(20, 1)).toBeGreaterThan(est(10, 1) * 3);
    expect(est(10, 4)).toBeGreaterThan(est(10, 2) * 1.8);
  });

  it("counts nothing for hidden or empty cells", () => {
    const grid = createSquareGrid(10, 10);
    const hidden = estimateSvgBytes(evaluateScene(grid, { layers: [{ shape: "polygon", formulas: { visible: "0" } }] }, { seed: 1 }));
    const empty = estimateSvgBytes(evaluateScene(grid, { layers: [] }, { seed: 1 }));
    expect(hidden).toBeLessThan(empty + 200);
    expect(estimateSvgBytes(evaluateScene(grid, { layers: [{ shape: "polygon", formulas: { size: "0" } }] }, { seed: 1 }))).toBe(hidden);
  });

  it("counts more for more sides", () => {
    const grid = createSquareGrid(10, 10);
    const sides = (n: number) => estimateSvgBytes(evaluateScene(grid, { layers: [{ shape: "polygon", formulas: { sides: String(n) } }] }, { seed: 1 }));
    expect(sides(64)).toBeGreaterThan(sides(6) * 3);
  });
});

describe("estimateSvgBytes for the new shapes", () => {
  const grid = createSquareGrid(10, 10);
  const est = (shape: string, formulas: Record<string, string> = {}) =>
    estimateSvgBytes(evaluateScene(grid, { layers: [{ shape, formulas }] }, { seed: 1 }));
  const actual = (shape: string, formulas: Record<string, string> = {}) =>
    renderSceneToSvg(grid, evaluateScene(grid, { layers: [{ shape, formulas }] }, { seed: 1 }), { width: 1000 }).length;

  it.each(["oval", "roundrect", "star", "ring"])("%s: grows with the cell count and is not below the real size", (shape) => {
    for (const formulas of <Record<string, string>[]>[{}, { strokeWidth: "0.1", strokeAlign: "0" }, { strokeWidth: "0.1", strokeAlign: "0.5", rotation: "0.5" }]) {
      expect(est(shape, formulas)).toBeGreaterThanOrEqual(actual(shape, formulas));
    }
    const big = estimateSvgBytes(evaluateScene(createSquareGrid(20, 20), { layers: [{ shape }] }, { seed: 1 }));
    expect(big).toBeGreaterThan(est(shape) * 3);
  });

  it("counts more for a star with more points", () => {
    expect(est("star", { sides: "64" })).toBeGreaterThan(est("star", { sides: "5" }) * 3);
    expect(est("star", { sides: "64" })).toBeGreaterThanOrEqual(actual("star", { sides: "64" }));
  });

  it("counts a ring (two circles per path) as more than an oval", () => {
    expect(est("ring")).toBeGreaterThan(est("oval"));
  });
});

describe("describeSvgRisk", () => {
  const grid = (cols: number, rows: number) => ({ cols, rows });

  it("is ok for a small SVG, with a summary", () => {
    expect(describeSvgRisk(grid(20, 20), 1_400_000)).toEqual({ level: "ok", summary: "about 1.4 MB (400 cells)", message: null });
  });

  it("warns above the comfortable cell count (150 x 150 is still fine)", () => {
    expect(describeSvgRisk(grid(150, 150), 1_000_000).level).toBe("ok");
    const r = describeSvgRisk(grid(151, 150), 1_000_000);
    expect(r.level).toBe("warn");
    expect(r.summary).toBe("about 1.0 MB (22,650 cells)");
    expect(r.message).toMatch(/^Large SVG: about 1\.0 MB\./);
    expect(r.message).toMatch(/slow to open/);
  });

  it("warns above the byte threshold even for a small grid", () => {
    expect(describeSvgRisk(grid(10, 10), SVG_WARN_BYTES).level).toBe("ok");
    expect(describeSvgRisk(grid(10, 10), SVG_WARN_BYTES + 1).level).toBe("warn");
  });

  it("blocks above the hard ceiling and says what to do", () => {
    expect(describeSvgRisk(grid(100, 100), SVG_MAX_BYTES).level).toBe("warn");
    const r = describeSvgRisk(grid(100, 100), SVG_MAX_BYTES + 1);
    expect(r.level).toBe("blocked");
    expect(r.message).toBe(
      "This SVG would be about 200.0 MB, over the 200.0 MB limit, so it will not be created (it would take very long and could freeze the page). Use fewer cells or layers, or export a PNG."
    );
    expect(describeSvgRisk(grid(100, 100), 300_000_000).message).toMatch(/about 300\.0 MB, over the 200\.0 MB limit/);
  });
});

describe("estimateSvgBytes for custom polygons", () => {
  const grid = createSquareGrid(10, 10);
  const ring = (n: number): [number, number][] => Array.from({ length: n }, (_, i) => [Math.cos((2 * Math.PI * i) / n), Math.sin((2 * Math.PI * i) / n)]);
  const sceneOf = (n: number, formulas: Record<string, string> = {}) =>
    evaluateScene(grid, { polygons: [{ name: "P", points: ring(n) }], layers: [{ shape: "custom", polygon: "P", formulas }] }, { seed: 1 });

  it("counts the real number of points and is not below the real size", () => {
    for (const n of [3, 12, 256]) {
      for (const formulas of <Record<string, string>[]>[{}, { strokeWidth: "0.1", strokeAlign: "0" }, { strokeWidth: "0.1", strokeAlign: "0.5", rotation: "0.5" }]) {
        const s = sceneOf(n, formulas);
        expect(estimateSvgBytes(s), `${n} points`).toBeGreaterThanOrEqual(renderSceneToSvg(grid, s, { width: 1000 }).length);
      }
    }
    expect(estimateSvgBytes(sceneOf(256))).toBeGreaterThan(estimateSvgBytes(sceneOf(3)) * 10);
  });
});

describe("estimateSvgBytes: undrawn layers", () => {
  it("counts neither the cells nor the group of a hidden layer", () => {
    const g = createSquareGrid(3, 3);
    const est = (spec: object, opts: object = {}) => estimateSvgBytes(evaluateScene(g, spec as never, { seed: 1, ...opts }));
    const shown = est({ layers: [{ shape: "circle" }] });
    expect(est({ layers: [{ shape: "circle" }, { shape: "circle", hidden: true }] })).toBe(shown);
    expect(est({ layers: [{ shape: "circle", hidden: true }] })).toBeLessThan(shown);
    expect(est({ layers: [{ shape: "circle", hidden: true }] }, { visibleLayers: [0] })).toBe(shown);
  });
});
