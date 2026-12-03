import { describe, it, expect } from "vitest";
import { createSquareGrid, MAX_CELLS } from "./square";
import { expectGridContract } from "../testing/gridContract";

describe("createSquareGrid", () => {
  const grid = createSquareGrid(3, 2);

  it("reports its extent in grid units", () => {
    expect(grid.cols).toBe(3);
    expect(grid.rows).toBe(2);
    expect(grid.width).toBe(3);
    expect(grid.height).toBe(2);
  });

  it("lists cells row by row", () => {
    const cells = grid.cells();
    expect(cells).toHaveLength(6);
    expect(cells[0]).toEqual({ col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1 });
    expect(cells[2]).toEqual({ col: 2, row: 0, cx: 2.5, cy: 0.5, width: 1, height: 1 });
    expect(cells[5]).toEqual({ col: 2, row: 1, cx: 2.5, cy: 1.5, width: 1, height: 1 });
  });

  it("is tagged as a square grid and its cells carry no hex data", () => {
    const grid = createSquareGrid(2, 2);
    expect(grid.kind).toBe("square");
    for (const c of grid.cells()) {
      expect(c.q).toBeUndefined();
      expect(c.s).toBeUndefined();
      expect(c.fit).toBeUndefined();
    }
  });

  it("yields cols * rows cells for a non-square grid", () => {
    const wide = createSquareGrid(5, 2);
    expect(wide.cells()).toHaveLength(10);
    expect(wide.width).toBe(5);
    expect(wide.height).toBe(2);
  });

  it("returns a fresh array each call that callers can mutate safely", () => {
    const first = grid.cells();
    first.length = 0;
    const second = grid.cells();
    expect(second).toHaveLength(6);
    expect(second[0]).toEqual({ col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1 });

    const third = grid.cells();
    third[1].cx = 99;
    expect(grid.cells()[1].cx).toBe(1.5);
  });

  describe("dimension validation", () => {
    const bad: [number, number][] = [
      [0, 3], [3, 0],
      [-1, 3], [3, -1],
      [2.5, 3], [3, 2.5],
      [NaN, 3], [3, NaN],
      [Infinity, 3], [3, Infinity],
    ];
    it.each(bad)("rejects %s x %s", (cols, rows) => {
      expect(() => createSquareGrid(cols, rows)).toThrow(RangeError);
      expect(() => createSquareGrid(cols, rows)).toThrow(/positive integers/);
    });

    it("rejects grids above the cell cap with a message naming the limit", () => {
      const run = () => createSquareGrid(MAX_CELLS, 2);
      expect(run).toThrow(RangeError);
      expect(run).toThrow("2,000,000");
      expect(run).not.toThrow(/positive integers/);
    });

    it("does not name the cap for invalid dimensions", () => {
      expect(() => createSquareGrid(0, 3)).not.toThrow(/2,000,000/);
    });

    it("accepts a grid with exactly MAX_CELLS cells", () => {
      expect(2000 * 1000).toBe(MAX_CELLS);
      expect(() => createSquareGrid(2000, 1000)).not.toThrow();
    });
  });

  describe("grid contract", () => {
    it.each([[1, 1], [1, 7], [7, 1], [3, 2], [100, 100]])("holds for %s x %s", (cols, rows) => {
      expectGridContract(createSquareGrid(cols, rows));
    });
  });
});
