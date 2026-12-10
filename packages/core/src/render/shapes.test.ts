import { describe, it, expect } from "vitest";
import { resolveGeometry, planShape, offsetPolygon, starVertices } from "./geometry";
import { renderScene, type ShapeCtx2D } from "./scene";
import { evaluateScene, type SceneSpec } from "../scene";
import { createSquareGrid } from "../grid/square";
import { createHexGrid } from "../grid/hex";
import type { Cell } from "../grid/types";

// A 1x1 grid rendered at 100x100 px: the cell is 100 px across, so size 1 means radius / longer half-side 50.
const cell: Cell = { col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1 };
const vals = (o: Record<string, number> = {}) => ({ size: 1, strokeWidth: 0, strokeAlign: 0, rotation: 0, visible: 1, fillAlpha: 1, strokeAlpha: 1, ...o });
const geo = (shape: string, o: Record<string, number> = {}) => resolveGeometry(shape, vals(o), cell, 100, 100);

/** Distance from p to the infinite line through a and b. */
const lineDistance = (p: { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }) =>
  Math.abs((b.x - a.x) * (a.y - p.y) - (a.x - p.x) * (b.y - a.y)) / Math.hypot(b.x - a.x, b.y - a.y);

describe("oval geometry", () => {
  it("makes the longer side equal size: width for aspect >= 1, height for aspect < 1", () => {
    expect(geo("oval")).toMatchObject({ kind: "oval", halfWidth: 50, halfHeight: 50, fillRadius: 50, cx: 50, cy: 50 });
    expect(geo("oval", { aspect: 2 })).toMatchObject({ halfWidth: 50, halfHeight: 25 });
    expect(geo("oval", { aspect: 0.5 })).toMatchObject({ halfWidth: 25, halfHeight: 50 });
    expect(geo("oval", { aspect: 2, size: 0.5 })).toMatchObject({ halfWidth: 25, halfHeight: 12.5 });
  });

  it("clamps aspect to 0.1..10 and uses 1 for a non-finite aspect", () => {
    expect(geo("oval", { aspect: 100 })).toMatchObject({ halfWidth: 50, halfHeight: 5 });
    expect(geo("oval", { aspect: 0 })).toMatchObject({ halfWidth: 5, halfHeight: 50 });
    expect(geo("oval", { aspect: -3 })).toMatchObject({ halfWidth: 5, halfHeight: 50 });
    for (const bad of [NaN, Infinity, -Infinity]) expect(geo("oval", { aspect: bad })).toMatchObject({ halfWidth: 50, halfHeight: 50 });
  });

  it("offsets both radii by w * (align - 0.5)", () => {
    const at = (strokeAlign: number) => geo("oval", { aspect: 2, strokeWidth: 0.1, strokeAlign });
    expect(at(0)).toMatchObject({ strokeHalfWidth: 45, strokeHalfHeight: 20, strokeWidth: 10 });
    expect(at(0.5)).toMatchObject({ strokeHalfWidth: 50, strokeHalfHeight: 25 });
    expect(at(1)).toMatchObject({ strokeHalfWidth: 55, strokeHalfHeight: 30 });
  });

  it("limits an inward stroke to the shorter half-side", () => {
    const g = geo("oval", { aspect: 2, strokeWidth: 1, strokeAlign: 0 });
    expect(g.strokeWidth).toBe(25);
    expect(g.strokeHalfHeight).toBe(12.5);
    expect(g.strokeHalfWidth).toBe(37.5);
  });

  it("matches the circle's offsets when aspect is 1", () => {
    const o = geo("oval", { strokeWidth: 0.1, strokeAlign: 1 });
    const c = geo("circle", { strokeWidth: 0.1, strokeAlign: 1 });
    expect(o.strokeHalfWidth).toBe(c.strokeRadius);
    expect(o.strokeHalfHeight).toBe(c.strokeRadius);
  });
});

describe("roundrect geometry", () => {
  it("uses the oval's box and a corner radius of corner * the shorter half-side", () => {
    expect(geo("roundrect")).toMatchObject({ kind: "roundrect", halfWidth: 50, halfHeight: 50, cornerRadius: 12.5 });
    expect(geo("roundrect", { aspect: 2, corner: 0.5 })).toMatchObject({ halfWidth: 50, halfHeight: 25, cornerRadius: 12.5 });
    expect(geo("roundrect", { aspect: 0.5, corner: 1 })).toMatchObject({ halfWidth: 25, halfHeight: 50, cornerRadius: 25 });
  });

  it("corner 0 is a rectangle and corner 1 a stadium (a circle at aspect 1)", () => {
    expect(geo("roundrect", { corner: 0 }).cornerRadius).toBe(0);
    expect(geo("roundrect", { corner: 1 }).cornerRadius).toBe(50);
    const stadium = geo("roundrect", { corner: 1, aspect: 4 });
    expect(stadium.cornerRadius).toBe(stadium.halfHeight);
  });

  it("clamps corner to 0..1 and aspect to 0.1..10, falling back to the defaults", () => {
    expect(geo("roundrect", { corner: 5 }).cornerRadius).toBe(50);
    expect(geo("roundrect", { corner: -1 }).cornerRadius).toBe(0);
    expect(geo("roundrect", { corner: NaN }).cornerRadius).toBe(12.5);
    expect(geo("roundrect", { corner: Infinity }).cornerRadius).toBe(12.5);
    expect(geo("roundrect", { aspect: 1000 }).halfHeight).toBe(5);
    expect(geo("roundrect", { aspect: NaN }).halfHeight).toBe(50);
  });

  it("moves the sides and the corner radius by the offset (exact)", () => {
    const at = (strokeAlign: number) => geo("roundrect", { strokeWidth: 0.1, strokeAlign });
    expect(at(0)).toMatchObject({ strokeHalfWidth: 45, strokeHalfHeight: 45, strokeCornerRadius: 7.5 });
    expect(at(0.5)).toMatchObject({ strokeHalfWidth: 50, strokeCornerRadius: 12.5 });
    expect(at(1)).toMatchObject({ strokeHalfWidth: 55, strokeHalfHeight: 55, strokeCornerRadius: 17.5 });
  });

  it("never lets the stroke corner radius go below 0", () => {
    expect(geo("roundrect", { corner: 0, strokeWidth: 0.1, strokeAlign: 0 }).strokeCornerRadius).toBe(0);
    expect(geo("roundrect", { corner: 0.1, strokeWidth: 0.5, strokeAlign: 0 }).strokeCornerRadius).toBe(0);
  });
});

describe("star geometry", () => {
  it("has 2 * sides vertices alternating between the outer radius (size / 2) and the inner radius, the first pointing right", () => {
    const g = geo("star", { sides: 5, innerRatio: 0.4 });
    expect(g).toMatchObject({ kind: "star", sides: 5, fillRadius: 50 });
    expect(g.fillPoints).toHaveLength(10);
    g.fillPoints.forEach((p, k) => expect(Math.hypot(p.x, p.y)).toBeCloseTo(k % 2 === 0 ? 50 : 20, 9));
    expect(g.fillPoints[0].x).toBeCloseTo(50, 9);
    expect(g.fillPoints[0].y).toBeCloseTo(0, 9);
    expect(Math.atan2(g.fillPoints[1].y, g.fillPoints[1].x)).toBeCloseTo(Math.PI / 5, 9);
  });

  it("rounds and clamps sides to 3..64, with the default 6 when not finite", () => {
    expect(geo("star", { sides: 2.4 }).fillPoints).toHaveLength(6);
    expect(geo("star", { sides: 1000 }).fillPoints).toHaveLength(128);
    expect(geo("star", { sides: NaN }).fillPoints).toHaveLength(12);
  });

  it("clamps innerRatio to 0.05..0.95 and uses 0.5 when not finite", () => {
    const inner = (innerRatio: number) => Math.hypot(geo("star", { innerRatio }).fillPoints[1].x, geo("star", { innerRatio }).fillPoints[1].y);
    expect(inner(0)).toBeCloseTo(2.5, 9);
    expect(inner(3)).toBeCloseTo(47.5, 9);
    expect(inner(NaN)).toBeCloseTo(25, 9);
  });

  it("uses the polygon's first vertex direction and only the vertices stay inside the circumscribed circle", () => {
    for (const p of geo("star", { sides: 7 }).fillPoints) expect(Math.hypot(p.x, p.y)).toBeLessThanOrEqual(50 + 1e-9);
  });

  it("offsets every edge by exactly d along its normal (miter joins)", () => {
    for (const [strokeAlign, d] of [[0, -5], [0.5, 0], [1, 5]] as const) {
      const g = geo("star", { sides: 5, innerRatio: 0.4, strokeWidth: 0.1, strokeAlign });
      expect(g.strokeWidth).toBe(10);
      for (let k = 0; k < 10; k++) {
        const a = g.fillPoints[k];
        const b = g.fillPoints[(k + 1) % 10];
        expect(lineDistance(g.strokePoints[k], a, b)).toBeCloseTo(Math.abs(d), 9);
        expect(lineDistance(g.strokePoints[(k + 1) % 10], a, b)).toBeCloseTo(Math.abs(d), 9);
      }
    }
  });

  it("moves the tips outward and inward with the offset", () => {
    const tip = (strokeAlign: number) => geo("star", { sides: 5, strokeWidth: 0.05, strokeAlign }).strokePoints[0].x;
    expect(tip(0)).toBeLessThan(50);
    expect(tip(0.5)).toBeCloseTo(50, 9);
    expect(tip(1)).toBeGreaterThan(50);
  });

  it("limits how far an outward tip moves to 10 times the offset", () => {
    const g = geo("star", { sides: 64, innerRatio: 0.95, strokeWidth: 0.04, strokeAlign: 1 });
    const d = g.strokeWidth / 2;
    g.strokePoints.forEach((p, k) => expect(Math.hypot(p.x - g.fillPoints[k].x, p.y - g.fillPoints[k].y)).toBeLessThanOrEqual(10 * d + 1e-9));
  });

  it("caps an inward stroke so the band cannot pass the center", () => {
    const g = geo("star", { sides: 5, innerRatio: 0.4, strokeWidth: 1, strokeAlign: 0 });
    const o = g.fillPoints[0];
    const i = g.fillPoints[1];
    const distToEdge = Math.abs(o.x * i.y - o.y * i.x) / Math.hypot(o.x - i.x, o.y - i.y);
    expect(g.strokeWidth).toBeCloseTo(distToEdge, 9);
    g.strokePoints.forEach((p) => expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true));
  });
});

describe("ring geometry", () => {
  it("has outer radius size / 2 and hole radius outer * innerRatio", () => {
    expect(geo("ring")).toMatchObject({ kind: "ring", fillRadius: 50, holeRadius: 25 });
    expect(geo("ring", { innerRatio: 0.8, size: 0.5 })).toMatchObject({ fillRadius: 25, holeRadius: 20 });
  });

  it("clamps innerRatio to 0.05..0.95 and uses 0.5 when not finite", () => {
    expect(geo("ring", { innerRatio: 0 }).holeRadius).toBeCloseTo(2.5, 9);
    expect(geo("ring", { innerRatio: 9 }).holeRadius).toBeCloseTo(47.5, 9);
    expect(geo("ring", { innerRatio: NaN }).holeRadius).toBe(25);
  });

  it("moves the outer radius by d and the hole radius by -d", () => {
    const at = (strokeAlign: number) => geo("ring", { strokeWidth: 0.1, strokeAlign });
    expect(at(0)).toMatchObject({ strokeRadius: 45, strokeHoleRadius: 30, strokeWidth: 10 });
    expect(at(0.5)).toMatchObject({ strokeRadius: 50, strokeHoleRadius: 25 });
    expect(at(1)).toMatchObject({ strokeRadius: 55, strokeHoleRadius: 20 });
  });

  it("limits an inward stroke to the ring thickness and an outward one to the hole radius", () => {
    expect(geo("ring", { strokeWidth: 1, strokeAlign: 0 }).strokeWidth).toBe(25);
    const out = geo("ring", { strokeWidth: 1, strokeAlign: 1 });
    expect(out.strokeWidth).toBe(25);
    expect(out.strokeHoleRadius).toBe(12.5);
  });
});

describe("all new shapes", () => {
  const SHAPES = ["oval", "star", "roundrect", "ring"];

  it("pass rotation through and center on the cell", () => {
    for (const shape of SHAPES) expect(geo(shape, { rotation: 1.25 })).toMatchObject({ rotation: 1.25, cx: 50, cy: 50 });
  });

  it("use the hex cell's fit diameter like polygons do", () => {
    const hex = createHexGrid(2, 2, "flat").cells()[0];
    for (const shape of SHAPES) {
      const g = resolveGeometry(shape, vals(), hex, 40, 40);
      expect(g.fillRadius).toBeCloseTo((hex.fit! * 40) / 2, 9);
    }
  });

  it("stay finite and are not planned at size 0 or with non-finite size", () => {
    for (const shape of SHAPES) {
      const g = geo(shape, { size: 0, strokeWidth: 0.1, strokeAlign: 1 });
      expect(g.fillRadius).toBe(0);
      expect(planShape(shape, vals({ size: 0, strokeWidth: 0.1, strokeAlign: 1 }), cell, 100, 100)).toBeNull();
      const tiny = geo(shape, { size: 1e-12, strokeWidth: 0.1, strokeAlign: 0 });
      expect(Object.values(tiny).flat().every((v) => typeof v !== "number" || Number.isFinite(v))).toBe(true);
      expect(geo(shape, { size: NaN }).fillRadius).toBe(0);
    }
  });

  it("are planned with fill and stroke flags like the old shapes", () => {
    for (const shape of SHAPES) {
      expect(planShape(shape, vals(), cell, 100, 100)).toMatchObject({ fillOn: true, strokeOn: false });
      expect(planShape(shape, vals({ strokeWidth: 0.1 }), cell, 100, 100)).toMatchObject({ fillOn: true, strokeOn: true });
      expect(planShape(shape, vals({ fillAlpha: 0 }), cell, 100, 100)).toBeNull();
      expect(planShape(shape, vals({ visible: 0 }), cell, 100, 100)).toBeNull();
    }
  });

  it("still refuse an unknown shape", () => {
    expect(() => resolveGeometry("heart", vals(), cell, 100, 100)).toThrow(/Unknown shape/);
  });
});

describe("star helpers", () => {
  it("builds vertices and offsets a square exactly", () => {
    const v = starVertices(3, 10, 5);
    expect(v).toHaveLength(6);
    const square = [{ x: 1, y: -1 }, { x: 1, y: 1 }, { x: -1, y: 1 }, { x: -1, y: -1 }];
    expect(offsetPolygon(square, 0.5).map((p) => [p.x, p.y])).toEqual([[1.5, -1.5], [1.5, 1.5], [-1.5, 1.5], [-1.5, -1.5]].map(([x, y]) => [expect.closeTo(x, 9), expect.closeTo(y, 9)]));
  });
});

interface Op { op: string; args: unknown[]; style?: unknown; lineWidth?: number }

class Ctx implements ShapeCtx2D {
  ops: Op[] = [];
  lineWidth = 1;
  lineJoin = "miter";
  miterLimit = 10;
  private f = "";
  private s = "";
  get fillStyle(): unknown { return this.f; }
  set fillStyle(v: string) { this.f = v; }
  get strokeStyle(): unknown { return this.s; }
  set strokeStyle(v: string) { this.s = v; }
  private rec(op: string, args: unknown[] = [], extra: Partial<Op> = {}) { this.ops.push({ op, args, ...extra }); }
  fillRect(x: number, y: number, w: number, h: number) { this.rec("fillRect", [x, y, w, h]); }
  save() { this.rec("save"); }
  restore() { this.rec("restore"); }
  translate(x: number, y: number) { this.rec("translate", [x, y]); }
  rotate(a: number) { this.rec("rotate", [a]); }
  beginPath() { this.rec("beginPath"); }
  moveTo(x: number, y: number) { this.rec("moveTo", [x, y]); }
  lineTo(x: number, y: number) { this.rec("lineTo", [x, y]); }
  closePath() { this.rec("closePath"); }
  arc(x: number, y: number, r: number, a: number, b: number) { this.rec("arc", [x, y, r, a, b]); }
  ellipse(x: number, y: number, rx: number, ry: number, rot: number, a: number, b: number) { this.rec("ellipse", [x, y, rx, ry, rot, a, b]); }
  fill(rule?: string) { this.rec("fill", rule === undefined ? [] : [rule], { style: this.f }); }
  stroke() { this.rec("stroke", [], { style: this.s, lineWidth: this.lineWidth }); }
  names() { return this.ops.map((o) => o.op); }
  after(op: string) { return this.ops.slice(this.names().indexOf(op) + 1); }
}

const one = createSquareGrid(1, 1);
const draw = (spec: SceneSpec) => {
  const ctx = new Ctx();
  renderScene(ctx, one, evaluateScene(one, spec, { seed: 1 }), 100, 100);
  return ctx;
};
const PATH = ["fillRect", "save", "translate", "rotate"];

describe("renderScene: new shapes", () => {
  it("draws an oval with ellipse (half-width, half-height) and strokes the offset radii", () => {
    const ctx = draw({ layers: [{ shape: "oval", formulas: { aspect: "2", strokeWidth: "0.1" } }] });
    expect(ctx.names()).toEqual([...PATH, "beginPath", "ellipse", "fill", "beginPath", "ellipse", "stroke", "restore"]);
    const [fill, stroke] = ctx.ops.filter((o) => o.op === "ellipse");
    expect(fill.args).toEqual([0, 0, 50, 25, 0, 0, 2 * Math.PI]);
    expect(stroke.args).toEqual([0, 0, 45, 20, 0, 0, 2 * Math.PI]);
    expect(ctx.ops.find((o) => o.op === "stroke")!.lineWidth).toBe(10);
  });

  it("draws a rounded rectangle as four corner arcs, which join their sides themselves", () => {
    const ctx = draw({ layers: [{ shape: "roundrect" }] });
    expect(ctx.names()).toEqual([...PATH, "beginPath", "moveTo", "arc", "arc", "arc", "arc", "closePath", "fill", "restore"]);
    expect(ctx.ops.filter((o) => o.op === "arc").map((o) => o.args)).toEqual([
      [37.5, -37.5, 12.5, -Math.PI / 2, 0],
      [37.5, 37.5, 12.5, 0, Math.PI / 2],
      [-37.5, 37.5, 12.5, Math.PI / 2, Math.PI],
      [-37.5, -37.5, 12.5, Math.PI, 1.5 * Math.PI],
    ]);
    expect(ctx.ops.find((o) => o.op === "moveTo")!.args).toEqual([37.5, -50]); // where the first arc starts, else closePath cuts the top side and corner off
  });

  it("draws corner 0 as a plain rectangle with sharp corners", () => {
    const ctx = draw({ layers: [{ shape: "roundrect", formulas: { corner: "0", aspect: "2" } }] });
    expect(ctx.names()).toEqual([...PATH, "beginPath", "moveTo", "lineTo", "lineTo", "lineTo", "closePath", "fill", "restore"]);
    expect([ctx.ops[5].args, ...ctx.ops.filter((o) => o.op === "lineTo").map((o) => o.args)]).toEqual([[50, -25], [50, 25], [-50, 25], [-50, -25]]);
  });

  it("draws a star as alternating outer and inner vertices", () => {
    const ctx = draw({ layers: [{ shape: "star", formulas: { sides: "5", innerRatio: "0.4" } }] });
    expect(ctx.names()).toEqual([...PATH, "beginPath", "moveTo", ...Array(9).fill("lineTo"), "closePath", "fill", "restore"]);
    const pts = [ctx.ops.find((o) => o.op === "moveTo")!, ...ctx.ops.filter((o) => o.op === "lineTo")].map((o) => o.args as number[]);
    pts.forEach(([x, y], k) => expect(Math.hypot(x, y)).toBeCloseTo(k % 2 === 0 ? 50 : 20, 9));
    expect(pts[0][0]).toBeCloseTo(50, 9);
  });

  it("draws a ring as two circles filled even-odd, so the hole stays open", () => {
    const ctx = draw({ layers: [{ shape: "ring" }] });
    expect(ctx.names()).toEqual([...PATH, "beginPath", "moveTo", "arc", "moveTo", "arc", "fill", "restore"]);
    expect(ctx.ops.filter((o) => o.op === "arc").map((o) => o.args)).toEqual([[0, 0, 50, 0, 2 * Math.PI], [0, 0, 25, 0, 2 * Math.PI]]);
    expect(ctx.ops.find((o) => o.op === "fill")!.args).toEqual(["evenodd"]);
  });

  it("strokes both circles of a ring in one path, at the offset radii", () => {
    const ctx = draw({ layers: [{ shape: "ring", formulas: { strokeWidth: "0.1", strokeAlign: "1" } }] });
    const strokePath = ctx.after("fill");
    expect(strokePath.filter((o) => o.op === "arc").map((o) => o.args[2])).toEqual([55, 20]);
    expect(strokePath.filter((o) => o.op === "stroke")).toHaveLength(1);
  });

  it("leaves polygon and circle drawing calls exactly as before (no ellipse, fill without a rule)", () => {
    for (const shape of ["polygon", "circle"]) {
      const ctx = draw({ layers: [{ shape }] });
      expect(ctx.names()).not.toContain("ellipse");
      expect(ctx.ops.find((o) => o.op === "fill")!.args).toEqual([]);
    }
  });

  it("explains a context without ellipse", () => {
    class NoEllipse extends Ctx {}
    (NoEllipse.prototype as { ellipse?: unknown }).ellipse = undefined;
    const ctx = new NoEllipse();
    expect(() => renderScene(ctx, one, evaluateScene(one, { layers: [{ shape: "oval" }] }, { seed: 1 }), 100, 100)).toThrow(/ellipse/);
  });

  it("keeps save and restore balanced for every shape", () => {
    const grid = createSquareGrid(2, 2);
    for (const shape of ["oval", "star", "roundrect", "ring"]) {
      const ctx = new Ctx();
      renderScene(ctx, grid, evaluateScene(grid, { layers: [{ shape, formulas: { strokeWidth: "0.1" } }] }, { seed: 1 }), 100, 100);
      expect(ctx.names().filter((n) => n === "save")).toHaveLength(4);
      expect(ctx.names().filter((n) => n === "restore")).toHaveLength(4);
    }
  });
});

describe("custom polygon geometry", () => {
  type Pt = [number, number];
  const TRI: Pt[] = [[0, -0.5], [0.5, 0.5], [-0.5, 0.5]];
  const SQUARE: Pt[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const poly = (points: Pt[], fillRule?: "nonzero" | "evenodd") => ({ name: "P", points, ...(fillRule ? { fillRule } : {}) });
  const cgeo = (points: Pt[], o: Record<string, number> = {}, fillRule?: "nonzero" | "evenodd") =>
    resolveGeometry("custom", vals(o), cell, 100, 100, poly(points, fillRule));
  const key = (p: { x: number; y: number }) => `${p.x.toFixed(6)},${p.y.toFixed(6)}`;

  it("scales so the farthest point lies on R = size * unit / 2, keeping the shape and the origin", () => {
    const g = cgeo(TRI);
    const farthest = Math.max(...g.fillPoints.map((p) => Math.hypot(p.x, p.y)));
    expect(farthest).toBeCloseTo(50, 9);
    expect(g).toMatchObject({ kind: "custom", fillRadius: 50, cx: 50, cy: 50, sides: 0 });
    const k = 50 / Math.hypot(0.5, 0.5);
    expect(g.fillPoints[0].x).toBeCloseTo(0, 9);
    expect(g.fillPoints[0].y).toBeCloseTo(-0.5 * k, 9);
    expect(g.fillPoints[1].x).toBeCloseTo(0.5 * k, 9);
    const half = cgeo(TRI, { size: 0.5 });
    expect(Math.max(...half.fillPoints.map((p) => Math.hypot(p.x, p.y)))).toBeCloseTo(25, 9);
    // The same polygon authored at half the size draws identically.
    const small = cgeo(TRI.map(([x, y]) => [x / 2, y / 2] as Pt));
    small.fillPoints.forEach((p, i) => {
      expect(p.x).toBeCloseTo(g.fillPoints[i].x, 9);
      expect(p.y).toBeCloseTo(g.fillPoints[i].y, 9);
    });
  });

  it("keeps rotation for the renderer and reports the fill rule (nonzero by default)", () => {
    expect(cgeo(TRI, { rotation: 0.5 }).rotation).toBe(0.5);
    expect(cgeo(TRI).fillRule).toBe("nonzero");
    expect(cgeo(TRI, {}, "evenodd").fillRule).toBe("evenodd");
    expect(geo("ring").fillRule).toBe("evenodd");
    expect(geo("polygon").fillRule).toBe("nonzero");
  });

  it("draws nothing for a polygon whose points are all at the origin, without NaN", () => {
    const g = cgeo([[0, 0], [0, 0], [0, 0]], { strokeWidth: 0.1, strokeAlign: 1 });
    expect(g.fillPoints).toEqual([]);
    for (const v of [...g.fillPoints, ...g.strokePoints]) expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true);
    expect(g.fillPoints.concat(g.strokePoints).every((p) => p.x === 0 && p.y === 0)).toBe(true);
    expect(planShape("custom", vals({ strokeWidth: 0.1, strokeAlign: 1 }), cell, 100, 100, poly([[0, 0], [0, 0], [0, 0]]))).toBeNull();
  });

  it("handles negative, zero and non-finite sizes like the other shapes (nothing is drawn)", () => {
    for (const size of [-1, 0, NaN, Infinity, -Infinity]) {
      const plan = planShape("custom", vals({ size }), cell, 100, 100, poly(TRI));
      const circle = planShape("circle", vals({ size }), cell, 100, 100);
      expect(plan === null, `size ${size}`).toBe(circle === null);
      const g = cgeo(TRI, { size });
      for (const p of [...g.fillPoints, ...g.strokePoints]) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
    }
  });

  it("throws for a custom shape without a polygon (the scene checks this first)", () => {
    expect(() => resolveGeometry("custom", vals(), cell, 100, 100)).toThrow(/polygon/);
  });

  it("offsets the outline by w * (align - 0.5) along the edge normals, like the star", () => {
    // Square: farthest point sqrt(2) -> scaled so the half-side is 50 / sqrt(2) * 1 = 35.355.
    const half = 50 / Math.SQRT2;
    const at = (strokeAlign: number) => cgeo(SQUARE, { strokeWidth: 0.1, strokeAlign });
    const extent = (g: ReturnType<typeof at>) => Math.max(...g.strokePoints.map((p) => Math.abs(p.x)));
    expect(at(0).strokeWidth).toBeCloseTo(10, 9);
    expect(extent(at(0))).toBeCloseTo(half - 5, 9);
    expect(extent(at(0.5))).toBeCloseTo(half, 9);
    expect(extent(at(1))).toBeCloseTo(half + 5, 9);
    expect(at(1).strokeRadius).toBeCloseTo(Math.SQRT2 * (half + 5), 9);
  });

  it("offsets the same way whichever way the points wind", () => {
    const reversed = [...SQUARE].reverse();
    const a = cgeo(SQUARE, { strokeWidth: 0.1, strokeAlign: 1 });
    const b = cgeo(reversed, { strokeWidth: 0.1, strokeAlign: 1 });
    expect(b.strokePoints.map(key).sort()).toEqual(a.strokePoints.map(key).sort());
    expect(b.fillPoints.map(key)).toEqual(a.fillPoints.map(key).reverse());
    const inA = cgeo(SQUARE, { strokeWidth: 0.1, strokeAlign: 0 });
    const inB = cgeo(reversed, { strokeWidth: 0.1, strokeAlign: 0 });
    expect(inB.strokePoints.map(key).sort()).toEqual(inA.strokePoints.map(key).sort());
  });

  it("limits an outward miter at a sharp vertex to 10 times the offset, like the star", () => {
    const spike: Pt[] = [[1, 0], [-1, 0.05], [-1, -0.05]];
    const g = cgeo(spike, { strokeWidth: 0.1, strokeAlign: 1 }); // d = 5
    g.strokePoints.forEach((p, i) => expect(Math.hypot(p.x - g.fillPoints[i].x, p.y - g.fillPoints[i].y)).toBeLessThanOrEqual(50.0001));
  });

  it("caps the stroke width at one cell and keeps everything finite for an inward stroke", () => {
    const g = cgeo(TRI, { strokeWidth: 5, strokeAlign: 0 });
    expect(g.strokeWidth).toBeLessThanOrEqual(100);
    for (const p of g.strokePoints) expect(Number.isFinite(p.x) && Number.isFinite(p.y)).toBe(true);
  });

  it("plans fill and stroke like the other shapes", () => {
    const p = planShape("custom", vals({ strokeWidth: 0.1 }), cell, 100, 100, poly(TRI))!;
    expect([p.fillOn, p.strokeOn]).toEqual([true, true]);
    expect(planShape("custom", vals({ fillAlpha: 0, strokeWidth: 0 }), cell, 100, 100, poly(TRI))).toBeNull();
    expect(planShape("custom", vals({ visible: 0 }), cell, 100, 100, poly(TRI))).toBeNull();
  });
});

describe("renderScene: custom polygons", () => {
  const spec = (fillRule?: "nonzero" | "evenodd", formulas: Record<string, string> = {}): SceneSpec => ({
    polygons: [{ name: "P", points: [[0, -1], [1, 1], [-1, 1], [0, 0.5]], ...(fillRule ? { fillRule } : {}) }],
    layers: [{ shape: "custom", polygon: "P", formulas }],
  });

  it("traces the scaled points and closes the path, filling with the polygon's rule", () => {
    const ctx = draw(spec());
    expect(ctx.names()).toEqual([...PATH, "beginPath", "moveTo", "lineTo", "lineTo", "lineTo", "closePath", "fill", "restore"]);
    const pts = [ctx.ops.find((o) => o.op === "moveTo")!, ...ctx.ops.filter((o) => o.op === "lineTo")].map((o) => o.args as number[]);
    const k = 50 / Math.hypot(1, 1);
    expect(pts[0][0]).toBeCloseTo(0, 9);
    expect(pts[0][1]).toBeCloseTo(-k, 9);
    expect(pts[1][0]).toBeCloseTo(k, 9);
    expect(ctx.ops.find((o) => o.op === "fill")!.args).toEqual(["nonzero"]);
    expect(draw(spec("evenodd")).ops.find((o) => o.op === "fill")!.args).toEqual(["evenodd"]);
  });

  it("strokes the offset outline and keeps save and restore balanced", () => {
    const ctx = draw(spec("evenodd", { strokeWidth: "0.1", strokeAlign: "1" }));
    const strokePath = ctx.after("fill");
    expect(strokePath.filter((o) => o.op === "lineTo")).toHaveLength(3);
    expect(strokePath.filter((o) => o.op === "stroke")).toHaveLength(1);
    expect(ctx.names().filter((n) => n === "save")).toHaveLength(ctx.names().filter((n) => n === "restore").length);
  });

  it("draws nothing for a degenerate polygon", () => {
    const ctx = draw({ polygons: [{ name: "P", points: [[0, 0], [0, 0], [0, 0]] }], layers: [{ shape: "custom", polygon: "P" }] });
    expect(ctx.names()).toEqual(["fillRect"]);
  });
});
