import { describe, it, expect } from "vitest";
import { parseGuidePath, computeGuideField, GUIDE_LIMITS, type FlatGuide } from "./guides";
import { createSquareGrid } from "./grid/square";
import { createHexGrid } from "./grid/hex";
import type { Cell, Grid } from "./grid/types";

const guide = (d: string): FlatGuide => {
  const r = parseGuidePath(d);
  if (!r.ok) throw new Error(r.message);
  return r.guide;
};
const cellAt = (cx: number, cy: number): Cell => ({ col: 0, row: 0, cx, cy, width: 1, height: 1 });
/** A square grid of side 10 so picture coordinate p is grid coordinate 10 p. */
const grid10: Grid = createSquareGrid(10, 10);
const field = (d: string, cells: Cell[], grid: Grid = grid10) => computeGuideField(guide(d), cells, grid);

describe("parseGuidePath", () => {
  it("keeps picture coordinates and flags open and closed sub-paths", () => {
    const g = guide("M 0.1 0.2 L 0.9 0.2");
    expect(g.subpaths).toEqual([{ start: 0, end: 1, closed: false }]);
    expect(g.segments[0]).toEqual({ x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.2 });
    expect(guide("M0 0 L1 0 L1 1 Z").subpaths[0].closed).toBe(true);
  });

  it("reads several sub-paths", () => {
    const g = guide("M0 0 L0.5 0 M0.2 0.2 L0.8 0.2 L0.8 0.8 Z");
    expect(g.subpaths.map((s) => s.closed)).toEqual([false, true]);
    expect(g.segments).toHaveLength(1 + 3);
  });

  it("closing adds the segment back to the start; a path that ends on its start without Z stays open", () => {
    expect(guide("M0 0 L1 0 L1 1 Z").segments).toHaveLength(3);
    const open = guide("M0 0 L1 0 L1 1 L0 0");
    expect(open.subpaths[0].closed).toBe(false);
    expect(open.segments).toHaveLength(3);
  });

  it("reads relative commands, curves and arcs", () => {
    expect(guide("m0.1 0.1 l0.2 0 v0.2").segments).toHaveLength(2);
    expect(guide("M0 0.5 C0.3 0 0.7 1 1 0.5").segments.length).toBeGreaterThan(8);
    const circle = guide("M0.5 0.2 A0.3 0.3 0 1 1 0.5 0.8 A0.3 0.3 0 1 1 0.5 0.2 Z");
    expect(circle.subpaths[0].closed).toBe(true);
    for (const s of circle.segments) expect(Math.hypot(s.x0 - 0.5, s.y0 - 0.5)).toBeCloseTo(0.3, 3);
  });

  it("does not normalise: coordinates outside the picture are fine", () => {
    expect(guide("M-1 -1 L2 2").segments[0]).toEqual({ x0: -1, y0: -1, x1: 2, y1: 2 });
  });

  it("reports parse errors with a position", () => {
    const r = parseGuidePath("M 0 0 L 1 x");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.position).toBe(11);
  });

  it("refuses a guide with no length, with too many sub-paths, or too long", () => {
    for (const d of ["M0.5 0.5", "M0.5 0.5 L0.5 0.5 Z"]) {
      const r = parseGuidePath(d);
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.message).toMatch(/no length/);
    }
    const many = Array.from({ length: GUIDE_LIMITS.subpaths + 1 }, (_, i) => `M0 ${i / 100} L1 ${i / 100}`).join(" ");
    const r = parseGuidePath(many);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/sub-paths/);
    expect(parseGuidePath("M0 0 L1 1 " + " ".repeat(4000)).ok).toBe(false);
  });

  it("bounds the number of flattened segments", () => {
    const wiggle = "M0 0 " + Array.from({ length: 500 }, (_, i) => `C${(i % 7) / 7} 1 ${(i % 5) / 5} -1 ${(i % 11) / 11} 0.5`).join(" ");
    const r = parseGuidePath(wiggle);
    if (r.ok) expect(r.guide.segments.length).toBeLessThanOrEqual(GUIDE_LIMITS.flatSegments);
  });
});

describe("computeGuideField distance", () => {
  it("is the distance to a line divided by the smaller side, unsigned for an open path", () => {
    // Horizontal line at picture y 0.5 across the whole picture; a cell 1.5 grid units below it, grid side 10.
    const f = field("M0 0.5 L1 0.5", [cellAt(3, 6.5), cellAt(3, 3.5), cellAt(3, 5)]);
    expect(f.d[0]).toBeCloseTo(0.15, 10);
    expect(f.d[1]).toBeCloseTo(0.15, 10);
    expect(f.d[2]).toBeCloseTo(0, 10);
  });

  it("measures to the end of a segment past its end", () => {
    const f = field("M0.2 0.5 L0.4 0.5", [cellAt(7, 5)]);
    expect(f.d[0]).toBeCloseTo(0.3, 10); // from grid x 4 to 7, divided by 10
  });

  it("is signed for a closed path: negative inside, positive outside", () => {
    const sq = "M0.2 0.2 L0.8 0.2 L0.8 0.8 L0.2 0.8 Z";
    const f = field(sq, [cellAt(5, 5), cellAt(9.5, 5), cellAt(1.5, 5)]);
    expect(f.d[0]).toBeCloseTo(-0.3, 10);
    expect(f.d[1]).toBeCloseTo(0.15, 10);
    expect(f.d[2]).toBeCloseTo(0.05, 10);
  });

  it("gives round contours for a circle on a non-square grid", () => {
    const wide = createSquareGrid(20, 10); // width 20, height 10: picture coordinates stretch with the grid
    // Circle in grid units: centre (10, 5), radius 3 -> picture centre (0.5, 0.5), radii 0.15 (x) and 0.3 (y).
    const d = "M0.65 0.5 A0.15 0.3 0 1 1 0.35 0.5 A0.15 0.3 0 1 1 0.65 0.5 Z";
    const f = computeGuideField(guide(d), [cellAt(10, 5), cellAt(14, 5), cellAt(10, 9), cellAt(10 + 5 * Math.SQRT1_2 * 1.0, 5 + 5 * Math.SQRT1_2)], wide);
    expect(f.d[0]).toBeCloseTo(-0.3, 3); // 3 / 10 inside
    expect(f.d[1]).toBeCloseTo(0.1, 3); // 1 outside, / 10
    expect(f.d[2]).toBeCloseTo(0.1, 3);
    expect(f.d[3]).toBeCloseTo((5 - 3) / 10, 2);
  });

  it("uses even-odd across closed sub-paths: a ring has an inside that is outside the hole", () => {
    const ring = "M0.1 0.1 L0.9 0.1 L0.9 0.9 L0.1 0.9 Z M0.4 0.4 L0.6 0.4 L0.6 0.6 L0.4 0.6 Z";
    const f = field(ring, [cellAt(5, 5), cellAt(2.5, 5)]);
    expect(f.d[0]).toBeGreaterThan(0); // in the hole: outside the ring
    expect(f.d[0]).toBeCloseTo(0.1, 10);
    expect(f.d[1]).toBeLessThan(0); // in the ring material
  });

  it("stays unsigned if only open sub-paths exist, even when a closed one is absent", () => {
    const f = field("M0.1 0.1 L0.9 0.1 L0.9 0.9 L0.1 0.9 L0.1 0.1", [cellAt(5, 5)]);
    expect(f.d[0]).toBeGreaterThan(0);
  });

  it("works on a hex grid (true geometry)", () => {
    const hex = createHexGrid(6, 6);
    const cells = hex.cells();
    const f = computeGuideField(guide("M0 0.5 L1 0.5"), cells, hex);
    const side = Math.min(hex.width, hex.height);
    cells.forEach((c, i) => expect(f.d[i]).toBeCloseTo(Math.abs(c.cy - hex.height * 0.5) / side, 10));
  });
});

describe("computeGuideField position and direction", () => {
  it("t runs 0 to 1 along a path and is monotonic", () => {
    const cells = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => cellAt(x, 4));
    const f = field("M0 0.5 L1 0.5", cells);
    for (let i = 1; i < cells.length; i++) expect(f.t[i]).toBeGreaterThan(f.t[i - 1]);
    expect(f.t[0]).toBeCloseTo(0.1, 10);
    expect(f.t[8]).toBeCloseTo(0.9, 10);
    expect(field("M0 0.5 L1 0.5", [cellAt(-5, 5), cellAt(20, 5)]).t).toEqual(Float64Array.from([0, 1]));
  });

  it("t is by arc length across the whole guide, over several sub-paths and a closed path's closing segment", () => {
    // Two equal horizontal lines: the second half of the length is the second line.
    const f = field("M0 0.2 L0.5 0.2 M0 0.8 L0.5 0.8", [cellAt(2.5, 2), cellAt(2.5, 8)]);
    expect(f.t[0]).toBeCloseTo(0.25, 10);
    expect(f.t[1]).toBeCloseTo(0.75, 10);
    const sq = field("M0 0 L1 0 L1 1 L0 1 Z", [cellAt(0, 5)]); // on the closing segment, halfway: 3.5 of 4
    expect(sq.t[0]).toBeCloseTo(0.875, 10);
  });

  it("a is the path direction in radians, y down: right is 0, down is pi/2, and a reversed path flips it", () => {
    const right = field("M0 0.5 L1 0.5", [cellAt(5, 3)]);
    expect(right.a[0]).toBeCloseTo(0, 10);
    expect(field("M0.5 0 L0.5 1", [cellAt(3, 5)]).a[0]).toBeCloseTo(Math.PI / 2, 10);
    expect(field("M1 0.5 L0 0.5", [cellAt(5, 3)]).a[0]).toBeCloseTo(Math.PI, 10);
  });

  it("a uses true geometry on a non-square grid", () => {
    const wide = createSquareGrid(20, 10);
    const f = computeGuideField(guide("M0 0 L1 1"), [cellAt(10, 5)], wide); // grid diagonal 20 x 10
    expect(f.a[0]).toBeCloseTo(Math.atan2(10, 20), 10);
  });

  it("returns finite values for every cell", () => {
    const grid = createSquareGrid(8, 8);
    const f = computeGuideField(guide("M0 0 C0.3 1 0.7 -1 1 1"), grid.cells(), grid);
    for (const arr of [f.d, f.t, f.a]) for (const v of arr) expect(Number.isFinite(v)).toBe(true);
  });
});
