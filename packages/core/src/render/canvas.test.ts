import { describe, it, expect } from "vitest";
import { renderCanvas, type Ctx2D } from "./canvas";
import { createSquareGrid } from "../grid/square";
import { evaluateGrid, type CellRecord } from "../pipeline";
import type { Grid } from "../grid/types";

class FakeCtx implements Ctx2D {
  fillStyle: string = "";
  calls: { style: string; rect: [number, number, number, number] }[] = [];
  fillRect(x: number, y: number, w: number, h: number) {
    this.calls.push({ style: this.fillStyle, rect: [x, y, w, h] });
  }
}

describe("renderCanvas", () => {
  it("fills one rect per cell, scaled to the pixel size", () => {
    const grid = createSquareGrid(2, 1);
    const records = evaluateGrid(grid, { formulas: { fillHue: "x * 120" }, seed: 1 });
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 100, 50);
    expect(ctx.calls).toEqual([
      { style: "hsl(0 70% 50%)", rect: [0, 0, 50, 50] },
      { style: "hsl(120 70% 50%)", rect: [50, 0, 50, 50] },
    ]);
  });

  it("leaves no seams when cells do not divide the pixel size evenly", () => {
    const grid = createSquareGrid(3, 1);
    const records = evaluateGrid(grid, { formulas: {}, seed: 1 });
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 100, 10);
    const edges = ctx.calls.map((c) => [c.rect[0], c.rect[0] + c.rect[2]]);
    expect(edges[0][0]).toBe(0);
    expect(edges[2][1]).toBe(100);
    expect(edges[1][0]).toBeLessThanOrEqual(edges[0][1]);
    expect(edges[2][0]).toBeLessThanOrEqual(edges[1][1]);
  });

  it("floors the near edge and ceils the far edge", () => {
    // Cell 1 spans 33.33..66.67 px, so it must be drawn as 33..67.
    const grid = createSquareGrid(3, 1);
    const records = evaluateGrid(grid, { formulas: {}, seed: 1 });
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 100, 10);
    expect(ctx.calls[1].rect).toEqual([33, 0, 34, 10]);
  });

  it("scales x and y independently on a non-square grid", () => {
    const grid = createSquareGrid(3, 2);
    const records = evaluateGrid(grid, { formulas: {}, seed: 1 });
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 300, 100);
    expect(ctx.calls).toHaveLength(6);
    expect(ctx.calls[0].rect).toEqual([0, 0, 100, 50]);
    expect(ctx.calls[1].rect).toEqual([100, 0, 100, 50]);
    expect(ctx.calls[2].rect).toEqual([200, 0, 100, 50]);
    expect(ctx.calls[3].rect).toEqual([0, 50, 100, 50]);
    expect(ctx.calls[4].rect).toEqual([100, 50, 100, 50]);
    expect(ctx.calls[5].rect).toEqual([200, 50, 100, 50]);
  });

  it("makes no calls and does not throw for empty records", () => {
    const grid = createSquareGrid(2, 2);
    const ctx = new FakeCtx();
    expect(() => renderCanvas(ctx, grid, [], 100, 100)).not.toThrow();
    expect(ctx.calls).toEqual([]);
  });

  it("passes fractional and out-of-range hues through unchanged", () => {
    const grid = createSquareGrid(3, 1);
    const cells = grid.cells();
    const hues = [12.5, -30, 720];
    const records: CellRecord[] = cells.map((cell, i) => ({ cell, values: { fillHue: hues[i] } }));
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 30, 10);
    expect(ctx.calls.map((c) => c.style)).toEqual([
      "hsl(12.5 70% 50%)",
      "hsl(-30 70% 50%)",
      "hsl(720 70% 50%)",
    ]);
  });

  it("draws each cell from its own center and size, not assuming a tiling", () => {
    const grid: Grid = {
      cols: 2,
      rows: 1,
      width: 10,
      height: 10,
      cells: () => [],
    };
    const records: CellRecord[] = [
      { cell: { col: 0, row: 0, cx: 5, cy: 5, width: 10, height: 10 }, values: { fillHue: 10 } },
      { cell: { col: 1, row: 0, cx: 7.5, cy: 2.5, width: 5, height: 5 }, values: { fillHue: 20 } },
    ];
    const ctx = new FakeCtx();
    renderCanvas(ctx, grid, records, 100, 200);
    expect(ctx.calls).toEqual([
      { style: "hsl(10 70% 50%)", rect: [0, 0, 100, 200] },
      { style: "hsl(20 70% 50%)", rect: [50, 0, 50, 100] },
    ]);
  });

  it.each([0, -1, NaN, Infinity, -Infinity])("throws RangeError for pixelWidth %s", (bad) => {
    const grid = createSquareGrid(1, 1);
    const ctx = new FakeCtx();
    expect(() => renderCanvas(ctx, grid, [], bad, 10)).toThrow(RangeError);
    expect(() => renderCanvas(ctx, grid, [], bad, 10)).toThrow(/pixelWidth/);
  });

  it.each([0, -1, NaN, Infinity, -Infinity])("throws RangeError for pixelHeight %s", (bad) => {
    const grid = createSquareGrid(1, 1);
    const ctx = new FakeCtx();
    expect(() => renderCanvas(ctx, grid, [], 10, bad)).toThrow(RangeError);
    expect(() => renderCanvas(ctx, grid, [], 10, bad)).toThrow(/pixelHeight/);
  });
});
