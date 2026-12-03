import { describe, it, expect } from "vitest";
import { createHexGrid, type HexOrientation } from "./hex";
import { MAX_CELLS } from "./square";
import { expectGridContract } from "../testing/gridContract";

const R3 = Math.sqrt(3);
const ORIENTATIONS: HexOrientation[] = ["flat", "pointy"];

describe("createHexGrid", () => {
  it("defaults to flat-top", () => {
    expect(createHexGrid(2, 2).cells()).toEqual(createHexGrid(2, 2, "flat").cells());
  });

  it("lays out a 2x2 flat-top grid (odd columns shifted down)", () => {
    const g = createHexGrid(2, 2, "flat");
    expect(g.kind).toBe("hex");
    expect(g.cols).toBe(2);
    expect(g.rows).toBe(2);
    expect(g.width).toBeCloseTo(3.5, 12);
    expect(g.height).toBeCloseTo(2.5 * R3, 12);
    const rows = g.cells().map((c) => [c.col, c.row, c.cx, c.cy, c.q, c.s]);
    const want = [
      [0, 0, 1, R3 / 2, 0, 0],
      [1, 0, 2.5, R3, 1, -1],
      [0, 1, 1, 1.5 * R3, 0, -1],
      [1, 1, 2.5, 2 * R3, 1, -2],
    ];
    expect(rows).toHaveLength(4);
    rows.forEach((r, i) => r.forEach((v, j) => expect(v).toBeCloseTo(want[i][j], 12)));
    for (const c of g.cells()) {
      expect(c.width).toBe(2);
      expect(c.height).toBeCloseTo(R3, 12);
      expect(c.fit).toBe(2);
    }
  });

  it("lays out a 2x2 pointy-top grid (odd rows shifted right)", () => {
    const g = createHexGrid(2, 2, "pointy");
    expect(g.width).toBeCloseTo(2.5 * R3, 12);
    expect(g.height).toBeCloseTo(3.5, 12);
    const rows = g.cells().map((c) => [c.col, c.row, c.cx, c.cy, c.q, c.s]);
    const want = [
      [0, 0, R3 / 2, 1, 0, 0],
      [1, 0, 1.5 * R3, 1, 1, -1],
      [0, 1, R3, 2.5, 0, -1],
      [1, 1, 2 * R3, 2.5, 1, -2],
    ];
    rows.forEach((r, i) => r.forEach((v, j) => expect(v).toBeCloseTo(want[i][j], 12)));
    for (const c of g.cells()) {
      expect(c.width).toBeCloseTo(R3, 12);
      expect(c.height).toBe(2);
      expect(c.fit).toBe(2);
    }
  });

  it("never produces -0 for s", () => {
    for (const o of ORIENTATIONS) {
      expect(Object.is(createHexGrid(1, 1, o).cells()[0].s, 0)).toBe(true);
    }
  });

  it.each(ORIENTATIONS)("satisfies the grid contract (%s)", (o) => {
    for (const [cols, rows] of [[1, 1], [1, 5], [5, 1], [2, 2], [7, 4], [4, 7]]) {
      expectGridContract(createHexGrid(cols, rows, o));
    }
  });

  it.each(ORIENTATIONS)("makes touching neighbors exactly sqrt(3) apart and no two cells closer (%s)", (o) => {
    const cells = createHexGrid(5, 5, o).cells();
    const deltas = new Set(["1,0", "-1,0", "0,1", "0,-1", "1,-1", "-1,1"]);
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        const a = cells[i];
        const b = cells[j];
        const d = Math.hypot(a.cx - b.cx, a.cy - b.cy);
        if (deltas.has(`${b.q! - a.q!},${b.s! - a.s!}`)) expect(d).toBeCloseTo(R3, 9);
        else expect(d).toBeGreaterThan(R3 + 1e-6);
      }
    }
  });

  it.each(ORIENTATIONS)("gives an interior cell six neighbors (%s)", (o) => {
    const cells = createHexGrid(5, 5, o).cells();
    const mid = cells.find((c) => c.col === 2 && c.row === 2)!;
    const near = cells.filter((c) => c !== mid && Math.hypot(c.cx - mid.cx, c.cy - mid.cy) < R3 + 1e-6);
    expect(near).toHaveLength(6);
  });

  it("returns a fresh array each call", () => {
    const g = createHexGrid(2, 2);
    expect(g.cells()).not.toBe(g.cells());
  });

  it("validates dimensions like the square grid", () => {
    expect(() => createHexGrid(0, 3)).toThrow(RangeError);
    expect(() => createHexGrid(2.5, 3)).toThrow(/positive integers/);
    expect(() => createHexGrid(NaN, 3)).toThrow(RangeError);
    expect(() => createHexGrid(MAX_CELLS, 2)).toThrow(/too large/);
  });

  it("rejects an unknown orientation", () => {
    expect(() => createHexGrid(2, 2, "diagonal" as HexOrientation)).toThrow(/orientation/i);
  });

  it.each(ORIENTATIONS)("has a tight extent: cells touch 0 and the grid width and height (%s)", (o) => {
    for (const [cols, rows] of [[1, 1], [1, 2], [1, 7], [2, 1], [7, 1], [3, 3], [5, 4]]) {
      const g = createHexGrid(cols, rows, o);
      const cells = g.cells();
      expect(Math.min(...cells.map((c) => c.cx - c.width / 2))).toBeCloseTo(0, 9);
      expect(Math.min(...cells.map((c) => c.cy - c.height / 2))).toBeCloseTo(0, 9);
      expect(Math.max(...cells.map((c) => c.cx + c.width / 2))).toBeCloseTo(g.width, 9);
      expect(Math.max(...cells.map((c) => c.cy + c.height / 2))).toBeCloseTo(g.height, 9);
    }
  });

  it.each(ORIENTATIONS)("never produces -0 in cx, cy, q or s (%s)", (o) => {
    for (const c of createHexGrid(7, 6, o).cells()) {
      for (const v of [c.cx, c.cy, c.q!, c.s!]) expect(Object.is(v, -0)).toBe(false);
    }
  });
});
