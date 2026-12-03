import { describe, it, expect } from "vitest";
import { createHexGrid, evaluateScene, renderScene, type HexOrientation, type SceneSpec } from "./index";
import { FakeCtx } from "./testing/fakeCtx";

type Pt = { x: number; y: number };

/** Absolute pixel vertices of every filled shape, in draw order (applies translate and rotate). */
function shapes(ctx: FakeCtx): Pt[][] {
  const out: Pt[][] = [];
  let cx = 0, cy = 0, rot = 0;
  for (const o of ctx.log) {
    if (o.op === "translate") { [cx, cy] = o.args; out.push([]); }
    else if (o.op === "rotate") rot = o.args[0];
    else if (o.op === "moveTo" || o.op === "lineTo") {
      const [x, y] = o.args;
      out[out.length - 1].push({ x: cx + x * Math.cos(rot) - y * Math.sin(rot), y: cy + x * Math.sin(rot) + y * Math.cos(rot) });
    }
  }
  return out;
}

const PX = 400;
function draw(orientation: HexOrientation, size: string) {
  const grid = createHexGrid(4, 4, orientation);
  const rotation = orientation === "flat" ? "0" : "pi / 6"; // a flat-top polygon tiles a pointy grid at pi/6
  const spec: SceneSpec = { layers: [{ shape: "polygon", formulas: { sides: "6", size, rotation, fillHue: "q * 40 + s * 20" } }] };
  const ctx = new FakeCtx();
  renderScene(ctx, grid, evaluateScene(grid, spec, { seed: 1 }), PX, (PX * grid.height) / grid.width);
  return { grid, cells: grid.cells(), shapes: shapes(ctx), ctx };
}

const near = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y) < 1e-6;
const sharedVertices = (a: Pt[], b: Pt[]) => a.filter((p) => b.some((q) => near(p, q))).length;
const NEIGHBOR = new Set(["1,0", "-1,0", "0,1", "0,-1", "1,-1", "-1,1"]);

describe.each(["flat", "pointy"] as const)("honeycomb on a %s hex grid", (orientation) => {
  it("draws one hexagon per cell", () => {
    const { cells, shapes: s } = draw(orientation, "1");
    expect(s).toHaveLength(cells.length);
    for (const poly of s) expect(poly).toHaveLength(6);
  });

  it("at size 1, every pair of adjacent cells shares a full edge and no other pair touches", () => {
    const { cells, shapes: s } = draw(orientation, "1");
    for (let i = 0; i < cells.length; i++) {
      for (let j = i + 1; j < cells.length; j++) {
        const adjacent = NEIGHBOR.has(`${cells[j].q! - cells[i].q!},${cells[j].s! - cells[i].s!}`);
        expect(sharedVertices(s[i], s[j]), `cells ${i} and ${j}`).toBe(adjacent ? 2 : 0);
      }
    }
  });

  it("at size 0.5 the hexagons shrink toward their centers and no longer touch", () => {
    const full = draw(orientation, "1").shapes;
    const half = draw(orientation, "0.5").shapes;
    const { cells } = draw(orientation, "0.5");
    half.forEach((poly, i) => {
      poly.forEach((p, k) => {
        const c = full[i].reduce((a, q) => ({ x: a.x + q.x / 6, y: a.y + q.y / 6 }), { x: 0, y: 0 });
        expect(Math.hypot(p.x - c.x, p.y - c.y)).toBeCloseTo(Math.hypot(full[i][k].x - c.x, full[i][k].y - c.y) / 2, 6);
      });
    });
    for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++) expect(sharedVertices(half[i], half[j])).toBe(0);
  });

  it("colors cells by their hex coordinates", () => {
    const { ctx, cells } = draw(orientation, "1");
    const fills = ctx.log.filter((o) => o.op === "fill").map((o) => o.style);
    expect(fills).toHaveLength(cells.length);
    expect(new Set(fills).size).toBeGreaterThan(5);
    cells.forEach((c, i) => {
      expect(fills[i]).toBe(`hsl(${c.q! * 40 + c.s! * 20} 70% 50% / 1)`);
    });
    const a = cells.findIndex((c) => c.q === 0 && c.s === 0);
    expect(fills[a]).toBe("hsl(0 70% 50% / 1)");
  });
});
