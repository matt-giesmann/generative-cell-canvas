import { describe, it, expect } from "vitest";
import { resolveGeometry, polygonVertices, planShape } from "./geometry";
import type { Cell } from "../grid/types";

// A 1x1 grid rendered at 100x100 px: scale 100, the cell is 100 px across.
const cell: Cell = { col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1 };
const vals = (o: Record<string, number> = {}) => ({
  size: 1, sides: 6, strokeWidth: 0, strokeAlign: 0, rotation: 0, ...o,
});
const A = Math.cos(Math.PI / 6); // hexagon apothem / radius

describe("resolveGeometry: circle", () => {
  it("places the circle at the cell center, in pixels", () => {
    const g = resolveGeometry("circle", vals(), cell, 100, 100);
    expect(g).toMatchObject({ kind: "circle", cx: 50, cy: 50, fillRadius: 50, strokeWidth: 0 });
  });

  it("scales the radius with size", () => {
    expect(resolveGeometry("circle", vals({ size: 0.5 }), cell, 100, 100).fillRadius).toBe(25);
  });

  it("puts the stroke inward, centered or outward of the outline", () => {
    const at = (strokeAlign: number) => resolveGeometry("circle", vals({ strokeWidth: 0.1, strokeAlign }), cell, 100, 100);
    expect(at(0).strokeRadius).toBe(45);
    expect(at(0.5).strokeRadius).toBe(50);
    expect(at(1).strokeRadius).toBe(55);
    expect(at(0).strokeWidth).toBe(10);
  });

  it("clamps an inward stroke so it cannot pass the center", () => {
    const g = resolveGeometry("circle", vals({ strokeWidth: 1, strokeAlign: 0 }), cell, 100, 100);
    expect(g.strokeWidth).toBe(50);
    expect(g.strokeRadius).toBe(25);
  });

  it("uses the cell's smaller side, in pixels, for non-square cells", () => {
    const wide: Cell = { col: 0, row: 0, cx: 1, cy: 0.5, width: 2, height: 1 };
    const g = resolveGeometry("circle", vals(), wide, 100, 100); // 200 x 100 px cell
    expect(g.fillRadius).toBe(50);
    expect(g.cx).toBe(100);
  });

  it("uses different x and y scales for the center", () => {
    const g = resolveGeometry("circle", vals(), cell, 200, 100); // pixel cell is 200 x 100
    expect(g.cx).toBe(100);
    expect(g.cy).toBe(50);
    expect(g.fillRadius).toBe(50);
  });
});

describe("resolveGeometry: polygon", () => {
  it("uses size as the circumradius fraction", () => {
    const g = resolveGeometry("polygon", vals(), cell, 100, 100);
    expect(g).toMatchObject({ kind: "polygon", sides: 6, fillRadius: 50 });
  });

  it("has the stroke path radius equal the outline radius when centered", () => {
    const g = resolveGeometry("polygon", vals({ strokeWidth: 0.1, strokeAlign: 0.5 }), cell, 100, 100);
    expect(g.strokeRadius).toBeCloseTo(50, 9);
  });

  it("offsets the stroke by apothem, not radius, for an inward hexagon stroke", () => {
    const g = resolveGeometry("polygon", vals({ strokeWidth: 0.1, strokeAlign: 0 }), cell, 100, 100);
    expect(g.strokeWidth).toBe(10);
    expect(g.strokeRadius).toBeCloseTo((50 * A - 5) / A, 9);
  });

  it("offsets outward strokes the same way", () => {
    const g = resolveGeometry("polygon", vals({ strokeWidth: 0.1, strokeAlign: 1 }), cell, 100, 100);
    expect(g.strokeRadius).toBeCloseTo((50 * A + 5) / A, 9);
  });

  it("rounds and clamps sides to 3..64", () => {
    expect(resolveGeometry("polygon", vals({ sides: 2.4 }), cell, 100, 100).sides).toBe(3);
    expect(resolveGeometry("polygon", vals({ sides: 5.6 }), cell, 100, 100).sides).toBe(6);
    expect(resolveGeometry("polygon", vals({ sides: 1000 }), cell, 100, 100).sides).toBe(64);
  });

  it("clamps negative size and stroke width to 0", () => {
    const g = resolveGeometry("polygon", vals({ size: -1, strokeWidth: -1 }), cell, 100, 100);
    expect(g.fillRadius).toBe(0);
    expect(g.strokeWidth).toBe(0);
  });

  it("clamps strokeAlign to 0..1 and passes rotation through", () => {
    const g = resolveGeometry("circle", vals({ strokeWidth: 0.1, strokeAlign: 5, rotation: 0.5 }), cell, 100, 100);
    expect(g.strokeRadius).toBe(55);
    expect(g.rotation).toBe(0.5);
  });

  it("ignores sides for circles", () => {
    expect(resolveGeometry("circle", vals({ sides: 3 }), cell, 100, 100).sides).toBe(0);
  });

  it("rejects an unknown shape", () => {
    expect(() => resolveGeometry("heart", vals(), cell, 100, 100)).toThrow(/unknown shape/i);
  });
});

describe("polygonVertices", () => {
  it("starts at angle 0 (pointing right), so a hexagon is flat-top", () => {
    const v = polygonVertices(6, 50);
    expect(v).toHaveLength(6);
    expect(v[0].x).toBeCloseTo(50, 9);
    expect(v[0].y).toBeCloseTo(0, 9);
    expect(v[1].x).toBeCloseTo(25, 9);
    expect(v[1].y).toBeCloseTo(50 * A, 9);
    expect(v[3].x).toBeCloseTo(-50, 9);
    // flat top: the two topmost vertices share a y value
    const ys = v.map((p) => p.y);
    const minY = Math.min(...ys);
    expect(ys.filter((y) => Math.abs(y - minY) < 1e-9)).toHaveLength(2);
  });

  it("puts every vertex at the given radius", () => {
    for (const p of polygonVertices(7, 30)) expect(Math.hypot(p.x, p.y)).toBeCloseTo(30, 9);
  });
});

describe("resolveGeometry: hardening and clamps", () => {
  const poly = (o: Record<string, number>) => resolveGeometry("polygon", vals(o), cell, 100, 100);
  const circ = (o: Record<string, number>) => resolveGeometry("circle", vals(o), cell, 100, 100);

  it("offsets triangle strokes by apothem / cos(PI/3)", () => {
    const c = Math.cos(Math.PI / 3);
    const ap = 50 * c;
    expect(poly({ sides: 3, strokeWidth: 0.1, strokeAlign: 0 }).strokeRadius).toBeCloseTo((ap - 5) / c, 9);
    expect(poly({ sides: 3, strokeWidth: 0.1, strokeAlign: 1 }).strokeRadius).toBeCloseTo((ap + 5) / c, 9);
  });

  it("offsets square strokes by apothem / cos(PI/4)", () => {
    const c = Math.cos(Math.PI / 4);
    const ap = 50 * c;
    expect(poly({ sides: 4, strokeWidth: 0.1, strokeAlign: 0 }).strokeRadius).toBeCloseTo((ap - 5) / c, 9);
    expect(poly({ sides: 4, strokeWidth: 0.1, strokeAlign: 1 }).strokeRadius).toBeCloseTo((ap + 5) / c, 9);
  });

  it("clamps an inward polygon stroke to the apothem", () => {
    const g = poly({ strokeWidth: 1, strokeAlign: 0 });
    expect(g.strokeWidth).toBeCloseTo(50 * A, 9);
    expect(g.strokeRadius).toBeCloseTo((0.5 * 50 * A) / A, 9);
  });

  it("clamps with 0 < align < 1", () => {
    const g = circ({ strokeWidth: 1, strokeAlign: 0.5 });
    expect(g.strokeWidth).toBe(100);
    expect(g.strokeRadius).toBe(50);
  });

  it("does not clamp when align is 1", () => {
    const g = circ({ strokeWidth: 0.1, strokeAlign: 1 });
    expect(g.strokeWidth).toBe(10);
    expect(g.strokeRadius).toBe(55);
  });

  it("clamps strokeAlign below 0 to 0", () => {
    expect(circ({ strokeWidth: 0.1, strokeAlign: -3 }).strokeRadius).toBe(45);
  });

  it("caps huge stroke widths at one cell side", () => {
    const g = circ({ strokeWidth: 100, strokeAlign: 1 });
    expect(g.strokeWidth).toBe(100);
    expect(g.strokeRadius).toBe(100);
  });

  it.each(["size", "sides", "strokeWidth", "strokeAlign", "rotation"])(
    "returns finite geometry for non-finite %s",
    (key) => {
      for (const bad of [NaN, undefined, Infinity, -Infinity]) {
        for (const shape of ["polygon", "circle"]) {
          const v = { ...vals({ strokeWidth: 0.1 }), [key]: bad } as unknown as Record<string, number>;
          const g = resolveGeometry(shape, v, cell, 100, 100);
          for (const n of [g.sides, g.cx, g.cy, g.fillRadius, g.strokeRadius, g.strokeWidth, g.rotation]) {
            expect(Number.isFinite(n)).toBe(true);
          }
        }
      }
    }
  );
});

describe("resolveGeometry: cells with a fit diameter (hex)", () => {
  // A flat-top hex cell, circumradius 1 grid unit, drawn at 50 px per grid unit.
  const hexCell: Cell = { col: 0, row: 0, cx: 1, cy: Math.sqrt(3) / 2, width: 2, height: Math.sqrt(3), q: 0, s: 0, fit: 2 };

  it("makes size 1 a polygon with the cell's own circumradius", () => {
    const g = resolveGeometry("polygon", vals({ size: 1 }), hexCell, 50, 50);
    expect(g.fillRadius).toBeCloseTo(50, 9);
    expect(g.cx).toBeCloseTo(50, 9);
    expect(g.cy).toBeCloseTo(50 * Math.sqrt(3) / 2, 9);
  });

  it("scales size linearly", () => {
    expect(resolveGeometry("polygon", vals({ size: 0.5 }), hexCell, 50, 50).fillRadius).toBeCloseTo(25, 9);
  });

  it("uses the smaller scale when sx and sy differ, so shapes are never stretched", () => {
    expect(resolveGeometry("polygon", vals({ size: 1 }), hexCell, 50, 100).fillRadius).toBeCloseTo(50, 9);
    expect(resolveGeometry("polygon", vals({ size: 1 }), hexCell, 100, 50).fillRadius).toBeCloseTo(50, 9);
  });

  it("takes strokeWidth as a fraction of the same unit (fit diameter, 100 px here)", () => {
    const g = resolveGeometry("polygon", vals({ strokeWidth: 0.1 }), hexCell, 50, 50);
    expect(g.strokeWidth).toBeCloseTo(10, 9);
  });

  it("ignores a non-positive or non-finite fit and uses the smaller cell side", () => {
    for (const fit of [0, -2, NaN, Infinity]) {
      const g = resolveGeometry("polygon", vals({ size: 1 }), { ...hexCell, fit }, 50, 50);
      expect(g.fillRadius).toBeCloseTo((Math.sqrt(3) * 50) / 2, 9);
    }
  });

  it("leaves square cells (no fit) unchanged", () => {
    expect(resolveGeometry("circle", vals(), cell, 100, 100).fillRadius).toBe(50);
  });
});

describe("planShape", () => {
  const cell = { col: 0, row: 0, cx: 0.5, cy: 0.5, width: 1, height: 1 };
  const values = (o: Record<string, number> = {}) => ({
    visible: 1, size: 1, fillAlpha: 1, strokeAlpha: 1, strokeWidth: 0, ...o,
  });

  it("is null for a hidden cell (visible must be above 0.5)", () => {
    expect(planShape("polygon", values({ visible: 0.5 }), cell, 100, 100)).toBeNull();
    expect(planShape("polygon", values({ visible: 0.51 }), cell, 100, 100)).not.toBeNull();
  });

  it("is null when nothing would be painted", () => {
    expect(planShape("polygon", values({ size: 0, strokeWidth: 0.1 }), cell, 100, 100)).toBeNull();
    expect(planShape("polygon", values({ fillAlpha: 0 }), cell, 100, 100)).toBeNull();
  });

  it("reports fill and stroke separately, with the geometry", () => {
    const fillOnly = planShape("circle", values(), cell, 100, 100)!;
    expect([fillOnly.fillOn, fillOnly.strokeOn]).toEqual([true, false]);
    expect(fillOnly.geometry.fillRadius).toBe(50);
    const both = planShape("circle", values({ strokeWidth: 0.1 }), cell, 100, 100)!;
    expect([both.fillOn, both.strokeOn]).toEqual([true, true]);
    const ringOnly = planShape("circle", values({ fillAlpha: 0, strokeWidth: 0.1 }), cell, 100, 100)!;
    expect([ringOnly.fillOn, ringOnly.strokeOn]).toEqual([false, true]);
    expect(planShape("circle", values({ strokeWidth: 0.1, strokeAlpha: 0 }), cell, 100, 100)!.strokeOn).toBe(false);
  });
});
