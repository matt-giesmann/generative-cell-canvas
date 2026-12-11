import { describe, it, expect } from "vitest";
import { parsePath, flattenPath, pathToPoints, PATH_LIMITS, type PathCommand } from "./path";

const ok = (d: string): PathCommand[] => {
  const r = parsePath(d);
  if (!r.ok) throw new Error(r.message);
  return r.commands;
};
const bad = (d: string) => {
  const r = parsePath(d);
  if (r.ok) throw new Error("expected an error");
  return r;
};

describe("parsePath", () => {
  it("reads M L Z absolute", () => {
    expect(ok("M 1 2 L 3 4 Z")).toEqual([{ type: "M", x: 1, y: 2 }, { type: "L", x: 3, y: 4 }, { type: "Z" }]);
  });

  it("reads relative commands from the current point", () => {
    expect(ok("m1 1 l2 0 l0 2 z")).toEqual([{ type: "M", x: 1, y: 1 }, { type: "L", x: 3, y: 1 }, { type: "L", x: 3, y: 3 }, { type: "Z" }]);
  });

  it("treats extra pairs after M as lineto, and after m as relative lineto", () => {
    expect(ok("M0 0 1 1 2 2")).toEqual([{ type: "M", x: 0, y: 0 }, { type: "L", x: 1, y: 1 }, { type: "L", x: 2, y: 2 }]);
    expect(ok("m1 1 1 1 1 1")).toEqual([{ type: "M", x: 1, y: 1 }, { type: "L", x: 2, y: 2 }, { type: "L", x: 3, y: 3 }]);
  });

  it("converts H and V", () => {
    expect(ok("M1 1 H5 V4 h-1 v-1")).toEqual([{ type: "M", x: 1, y: 1 }, { type: "L", x: 5, y: 1 }, { type: "L", x: 5, y: 4 }, { type: "L", x: 4, y: 4 }, { type: "L", x: 4, y: 3 }]);
  });

  it("reads C and repeats it, relative too", () => {
    expect(ok("M0 0 C1 1 2 2 3 3 4 4 5 5 6 6")).toHaveLength(3);
    expect(ok("M1 1 c1 0 2 0 3 1")[1]).toEqual({ type: "C", x1: 2, y1: 1, x2: 3, y2: 1, x: 4, y: 2 });
  });

  it("reflects the previous control point for S, and uses the current point otherwise", () => {
    const c = ok("M0 0 C0 1 2 3 4 4 S6 7 8 8");
    expect(c[2]).toEqual({ type: "C", x1: 6, y1: 5, x2: 6, y2: 7, x: 8, y: 8 });
    const d = ok("M0 0 L2 2 S3 4 5 5");
    expect(d[2]).toEqual({ type: "C", x1: 2, y1: 2, x2: 3, y2: 4, x: 5, y: 5 });
  });

  it("raises Q to a cubic", () => {
    const c = ok("M0 0 Q3 3 6 0")[1] as Extract<PathCommand, { type: "C" }>;
    expect(c.x1).toBeCloseTo(2); expect(c.y1).toBeCloseTo(2);
    expect(c.x2).toBeCloseTo(4); expect(c.y2).toBeCloseTo(2);
    expect([c.x, c.y]).toEqual([6, 0]);
  });

  it("reflects for T, and T after a non-curve uses the current point", () => {
    const c = ok("M0 0 Q3 3 6 0 T12 0");
    const t = c[2] as Extract<PathCommand, { type: "C" }>;
    // reflected control point is (9, -3)
    expect(t.x1).toBeCloseTo(6 + (2 / 3) * 3); expect(t.y1).toBeCloseTo(-2);
    const flat = ok("M0 0 L2 0 T4 0")[2] as Extract<PathCommand, { type: "C" }>;
    expect(flat.x1).toBeCloseTo(2); expect(flat.y1).toBeCloseTo(0);
  });

  it("converts a half circle arc into curves that stay on the circle", () => {
    const c = ok("M-1 0 A1 1 0 0 1 1 0");
    expect(c.length).toBe(3); // M plus two quarter turns
    const curves = c.slice(1) as Extract<PathCommand, { type: "C" }>[];
    expect(curves.every((s) => s.type === "C")).toBe(true);
    expect([curves[1].x, curves[1].y]).toEqual([1, 0]);
    // the quarter-way end point is the top (sweep 1 goes through y = -1 in y-down coordinates)
    expect(curves[0].x).toBeCloseTo(0); expect(curves[0].y).toBeCloseTo(-1);
  });

  it("honours the sweep and large-arc flags", () => {
    const sweep0 = ok("M-1 0 A1 1 0 0 0 1 0")[1] as Extract<PathCommand, { type: "C" }>;
    expect(sweep0.y).toBeCloseTo(1);
    const small = ok("M0 0 A5 5 0 0 1 2 0");
    const large = ok("M0 0 A5 5 0 1 1 2 0");
    expect(large.length).toBeGreaterThan(small.length);
  });

  it("scales up radii that are too small, and turns a zero radius into a line", () => {
    const c = ok("M-1 0 A0.1 0.1 0 0 1 1 0");
    expect(c.at(-1)).toMatchObject({ x: 1, y: 0 });
    expect(ok("M0 0 A0 5 0 0 1 3 4")[1]).toEqual({ type: "L", x: 3, y: 4 });
  });

  it("reads compact arc flags and numbers without separators", () => {
    expect(ok("M0 0a1 1 0 11 2 0")).toHaveLength(3);
    expect(ok("M1.5.5-2-3.25e1")).toEqual([{ type: "M", x: 1.5, y: 0.5 }, { type: "L", x: -2, y: -32.5 }]);
  });

  it("accepts commas and any whitespace", () => {
    expect(ok("M 1,2\n L\t3 , 4")).toHaveLength(2);
  });

  it("reports the character position of an error", () => {
    expect(bad("M 1 2 L 3 x")).toMatchObject({ position: 11, message: expect.stringContaining("character 11") });
    expect(bad("L 1 2")).toMatchObject({ position: 1, message: expect.stringContaining("start with M") });
    expect(bad("M 1 2 B 3")).toMatchObject({ position: 7, message: expect.stringContaining("'B'") });
    expect(bad("M 1 2 L 3")).toMatchObject({ position: 10 });
    expect(bad("M0 0 A1 1 0 2 0 1 1")).toMatchObject({ position: 13, message: expect.stringContaining("flag") });
    expect(bad("M0 0 Z 5 5")).toMatchObject({ position: 8 });
    expect(bad("")).toMatchObject({ ok: false });
    expect(bad("   ")).toMatchObject({ ok: false });
  });

  it("enforces the limits", () => {
    expect(bad("M0 0 " + "L1 1 ".repeat(PATH_LIMITS.length)).message).toMatch(/too long/);
    expect(bad("M0 0 " + "L1 1 ".repeat(PATH_LIMITS.segments + 1)).message).toMatch(/too many segments/);
    expect(bad("M0 0 L1e9 5").message).toMatch(/out of range/);
    expect(bad("M0 0 L1e400 5").message).toMatch(/out of range/);
    expect(bad("M0 0 l999999 0 l999999 0").message).toMatch(/out of range/);
  });
});

describe("flattenPath", () => {
  const flat = (d: string, max?: number) => {
    const r = pathToPoints(d, max);
    if (!r.ok) throw new Error(r.message);
    return r.points;
  };

  it("fits the outline into -1..1 around its bounding box centre, keeping the aspect", () => {
    const pts = flat("M10 20 H30 V30 H10 Z"); // 20 wide, 10 tall
    expect(pts).toEqual([[-1, -0.5], [1, -0.5], [1, 0.5], [-1, 0.5]]);
  });

  it("drops the point that closes the loop and repeated points", () => {
    expect(flat("M0 0 L4 0 L4 4 L0 4 L0 0 Z")).toHaveLength(4);
    expect(flat("M0 0 L0 0 L4 0 L4 4 Z")).toHaveLength(3);
  });

  it("treats an unclosed outline as closed", () => {
    expect(flat("M0 0 L4 0 L4 4")).toHaveLength(3);
  });

  it("samples curves densely enough to look round and stays inside the box", () => {
    const pts = flat("M-1 0 A1 1 0 0 1 1 0 A1 1 0 0 1 -1 0 Z");
    expect(pts.length).toBeGreaterThan(24);
    expect(pts.length).toBeLessThanOrEqual(256);
    for (const [x, y] of pts) {
      expect(Math.hypot(x, y)).toBeGreaterThan(0.995);
      expect(Math.hypot(x, y)).toBeLessThan(1.005);
    }
  });

  it("caps the point count by coarsening curves", () => {
    const pts = flat("M-1 0 A1 1 0 0 1 1 0 A1 1 0 0 1 -1 0 Z", 12);
    expect(pts.length).toBeLessThanOrEqual(12);
    expect(pts.length).toBeGreaterThanOrEqual(3);
  });

  it("refuses an outline of straight segments that cannot fit the cap", () => {
    const d = "M0 0 " + Array.from({ length: 300 }, (_, i) => `L${i + 1} ${i % 2}`).join(" ");
    const r = pathToPoints(d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(/256/);
  });

  it("refuses several sub-paths, a size-less shape and fewer than 3 points", () => {
    const multi = pathToPoints("M0 0 L1 0 L1 1 Z M2 2 L3 2 L3 3 Z");
    expect(multi).toMatchObject({ ok: false, message: expect.stringMatching(/only one outline/i) });
    expect(pathToPoints("M0 0 L1 0 L1 1 Z L3 3")).toMatchObject({ ok: false });
    expect(pathToPoints("M5 5 L5 5 Z")).toMatchObject({ ok: false });
    expect(pathToPoints("M0 0 L4 0")).toMatchObject({ ok: false });
  });

  it("is deterministic and gives no negative zero", () => {
    const a = flat("M0 0 C0 -5 10 -5 10 0 S0 5 0 0 Z");
    expect(flat("M0 0 C0 -5 10 -5 10 0 S0 5 0 0 Z")).toEqual(a);
    for (const p of a) for (const v of p) expect(Object.is(v, -0)).toBe(false);
  });

  it("takes parsed commands too", () => {
    const r = flattenPath(ok("M0 0 L2 0 L2 2 Z"));
    expect(r).toEqual({ ok: true, points: [[-1, -1], [1, -1], [1, 1]] });
  });
});
