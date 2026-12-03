import { describe, it, expect } from "vitest";
import { expectGridContract } from "./gridContract";
import { createSquareGrid } from "../grid/square";
import type { Cell, Grid } from "../grid/types";

const cell = (o: Partial<Cell> = {}): Cell => ({ col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1, ...o });
const grid = (kind: Grid["kind"], cells: Cell[], width = 4, height = 4): Grid => ({
  kind, cols: cells.length, rows: 1, width, height, cells: () => cells.map((c) => ({ ...c })),
});

describe("expectGridContract", () => {
  it("accepts a real square grid", () => {
    expectGridContract(createSquareGrid(3, 2));
  });

  // Note: the row-major check also trips on this input, so it is not isolated.
  it("rejects duplicate cells", () => {
    expect(() => expectGridContract(grid("square", [cell(), cell()]))).toThrow();
  });

  it("rejects a cell outside the grid extent", () => {
    expect(() => expectGridContract(grid("square", [cell({ cx: 10 })]))).toThrow();
  });

  it("rejects a non-positive fit", () => {
    expect(() => expectGridContract(grid("square", [cell({ fit: 0 })]))).toThrow();
  });

  it("requires integer q and s on hex grids and forbids them on square grids", () => {
    expect(() => expectGridContract(grid("hex", [cell()]))).toThrow();
    expect(() => expectGridContract(grid("hex", [cell({ q: 0.5, s: 0 })]))).toThrow();
    expect(() => expectGridContract(grid("square", [cell({ q: 0, s: 0 })]))).toThrow();
    expectGridContract(grid("hex", [cell({ q: 0, s: 0 })]));
  });

  it("rejects hex cells that share the same q and s", () => {
    const a = cell({ q: 0, s: 0 });
    const b = cell({ col: 1, cx: 1.5, q: 0, s: 0 });
    expect(() => expectGridContract({ ...grid("hex", [a, b]), cols: 2 })).toThrow();
  });

  it("rejects a fit that is NaN, Infinity or negative", () => {
    for (const fit of [NaN, Infinity, -2]) {
      expect(() => expectGridContract(grid("square", [cell({ fit })]))).toThrow();
    }
  });

  it("rejects hex cells with a non-integer or missing q or s", () => {
    expect(() => expectGridContract(grid("hex", [cell({ q: 0, s: 0.5 })]))).toThrow();
    expect(() => expectGridContract(grid("hex", [cell({ q: 0 })]))).toThrow();
    expect(() => expectGridContract(grid("hex", [cell({ s: 0 })]))).toThrow();
  });

  it("accepts hex cells that share q but differ in s", () => {
    const a = cell({ q: 0, s: 0 });
    const b = cell({ col: 1, cx: 1.5, q: 0, s: 1 });
    expectGridContract({ ...grid("hex", [a, b]), cols: 2 });
  });

  it("rejects an unknown grid kind", () => {
    expect(() => expectGridContract(grid("tri" as Grid["kind"], [cell()]))).toThrow();
  });
});
