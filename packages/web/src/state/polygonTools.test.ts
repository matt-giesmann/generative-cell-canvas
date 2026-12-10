import { describe, expect, it } from "vitest";
import {
  VIEW_EXTENT, centerPoints, clientToPoint, fitPoints, nearestEdgeInsert, normalizePoints, parseSvgPoints, pointToClient, snap, TEMPLATES,
} from "./polygonTools";

const far = (pts: [number, number][]) => Math.max(...pts.map(([x, y]) => Math.hypot(x, y)));

describe("parseSvgPoints", () => {
  it("reads comma pairs separated by spaces", () => {
    expect(parseSvgPoints("0,-1 0.5,0.5 -0.5,0.5")).toEqual({ ok: true, points: [[0, -1], [0.5, 0.5], [-0.5, 0.5]] });
  });
  it("reads plain space separated numbers and mixed whitespace and commas", () => {
    expect(parseSvgPoints("0 -1\n0.5 0.5\t-0.5   0.5")).toEqual({ ok: true, points: [[0, -1], [0.5, 0.5], [-0.5, 0.5]] });
    expect(parseSvgPoints(" 0,-1,0.5 , 0.5 -0.5,0.5 ")).toEqual({ ok: true, points: [[0, -1], [0.5, 0.5], [-0.5, 0.5]] });
  });
  it("accepts exponents and a leading plus", () => {
    expect(parseSvgPoints("1e-1,+.5 0,0 1,1")).toEqual({ ok: true, points: [[0.1, 0.5], [0, 0], [1, 1]] });
  });
  it("rejects an odd count of numbers", () => {
    const r = parseSvgPoints("0,0 1,1 2");
    expect(r).toEqual({ ok: false, error: expect.stringMatching(/odd|pairs/i) });
  });
  it("rejects text that is not a number and names it", () => {
    const r = parseSvgPoints("0,0 1,1 a,2");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toContain("'a'");
  });
  it("rejects fewer than 3 points and empty text", () => {
    const r = parseSvgPoints("0,0 1,1");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/at least 3/);
    expect(parseSvgPoints("   ").ok).toBe(false);
  });
  it("rejects more than 256 points and accepts exactly 256", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => `${i % 2},${i % 3}`).join(" ");
    const r = parseSvgPoints(many(257));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/at most 256/);
    expect(parseSvgPoints(many(256)).ok).toBe(true);
  });
  it("fits points beyond the -1..1 square", () => {
    const r = parseSvgPoints("0,0 100,0 100,50");
    expect(r.ok).toBe(true);
    if (r.ok) for (const [x, y] of r.points) { expect(Math.abs(x)).toBeLessThanOrEqual(1 + 1e-9); expect(Math.abs(y)).toBeLessThanOrEqual(1 + 1e-9); }
  });
});

describe("fitPoints", () => {
  it("keeps points that already fit", () => {
    const p: [number, number][] = [[0, -1], [1, 1], [-1, 0.5]];
    expect(fitPoints(p)).toEqual(p);
  });
  it("scales uniformly about the bounding box centre when the extent is too big", () => {
    const out = fitPoints([[0, 0], [10, 0], [10, 5]]);
    expect(out[0][0]).toBeCloseTo(-1); expect(out[1][0]).toBeCloseTo(1);
    expect(out[0][1]).toBeCloseTo(-0.5); expect(out[2][1]).toBeCloseTo(0.5);
  });
  it("only recentres when the size fits but the position does not", () => {
    const out = fitPoints([[2, 2], [3, 2], [3, 3]]);
    expect(out[0][0]).toBeCloseTo(-0.5); expect(out[1][0]).toBeCloseTo(0.5); expect(out[2][1]).toBeCloseTo(0.5);
  });
});

describe("templates", () => {
  it("has triangle, square, star with 5 tips, hexagon, each with its farthest point at distance 1", () => {
    expect(Object.keys(TEMPLATES)).toEqual(["Triangle", "Square", "Star", "Hexagon"]);
    expect(TEMPLATES.Triangle).toHaveLength(3);
    expect(TEMPLATES.Square).toHaveLength(4);
    expect(TEMPLATES.Star).toHaveLength(10);
    expect(TEMPLATES.Hexagon).toHaveLength(6);
    for (const pts of Object.values(TEMPLATES)) expect(far(pts)).toBeCloseTo(1, 5);
  });
  it("star tips are at distance 1 and the inner points are closer", () => {
    const d = TEMPLATES.Star.map(([x, y]) => Math.hypot(x, y));
    expect(d.filter((v) => Math.abs(v - 1) < 1e-5)).toHaveLength(5);
    expect(d.filter((v) => v < 0.9)).toHaveLength(5);
  });
});

describe("centerPoints and normalizePoints", () => {
  it("moves the bounding-box centre to the origin", () => {
    const out = centerPoints([[1, 1], [3, 1], [3, 2]]);
    expect(out).toEqual([[-1, -0.5], [1, -0.5], [1, 0.5]]);
  });
  it("scales so the farthest point is at 1", () => {
    const out = normalizePoints([[0, 0.5], [0.25, 0], [0, -0.5]]);
    expect(far(out)).toBeCloseTo(1, 6);
    expect(out[0][1]).toBeCloseTo(1);
    expect(out[1][0]).toBeCloseTo(0.5);
  });
  it("leaves all-at-origin points alone", () => {
    expect(normalizePoints([[0, 0], [0, 0], [0, 0]])).toEqual([[0, 0], [0, 0], [0, 0]]);
  });
});

describe("nearestEdgeInsert", () => {
  const square: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  it("gives the index of the edge start nearest the point", () => {
    expect(nearestEdgeInsert(square, [0, -1.2])).toBe(0);
    expect(nearestEdgeInsert(square, [1.3, 0])).toBe(1);
    expect(nearestEdgeInsert(square, [0, 1.1])).toBe(2);
  });
  it("includes the closing edge from the last point to the first", () => {
    expect(nearestEdgeInsert(square, [-1.4, 0])).toBe(3);
  });
});

describe("snap", () => {
  it("rounds to the step, default 0.1, without float noise or negative zero", () => {
    expect(snap(0.34)).toBe(0.3);
    expect(snap(0.36)).toBe(0.4);
    expect(snap(-0.02)).toBe(0);
    expect(Object.is(snap(-0.02), 0)).toBe(true);
    expect(snap(0.37, 0.25)).toBe(0.25);
  });
});

describe("pixel mapping", () => {
  const rect = { left: 100, top: 50, width: 250, height: 250 };
  it("maps the centre of the box to the origin and the edges to the view extent, y down", () => {
    expect(VIEW_EXTENT).toBe(1.25);
    expect(clientToPoint(225, 175, rect)).toEqual([0, 0]);
    expect(clientToPoint(100, 50, rect)).toEqual([-1.25, -1.25]);
    expect(clientToPoint(350, 300, rect)).toEqual([1.25, 1.25]);
  });
  it("round trips and uses the box size for scaling", () => {
    const [cx, cy] = pointToClient([0.5, -0.5], rect);
    const [x, y] = clientToPoint(cx, cy, rect);
    expect(x).toBeCloseTo(0.5); expect(y).toBeCloseTo(-0.5);
    expect(clientToPoint(162.5, 112.5, rect)[0]).toBeCloseTo(-0.625);
  });
  it("tolerates a zero-size box", () => {
    expect(clientToPoint(5, 5, { left: 0, top: 0, width: 0, height: 0 })).toEqual([0, 0]);
  });
});
