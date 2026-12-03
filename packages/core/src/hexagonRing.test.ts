import { describe, it, expect } from "vitest";
import { createSquareGrid, evaluateScene, renderScene, listProperties, type SceneSpec, type ShapeCtx2D } from "./index";

// A recording fake: every call is logged in order.
class FakeCtx implements ShapeCtx2D {
  log: { op: string; args: number[]; style?: unknown; lineWidth?: number }[] = [];
  lineWidth = 1;
  lineJoin = "miter";
  miterLimit = 10;
  private f = "";
  private s = "";
  get fillStyle(): unknown { return this.f; }
  set fillStyle(v: string) { this.f = v; }
  get strokeStyle(): unknown { return this.s; }
  set strokeStyle(v: string) { this.s = v; }
  private rec(op: string, args: number[] = [], extra: object = {}) { this.log.push({ op, args, ...extra }); }
  fillRect(x: number, y: number, w: number, h: number) { this.rec("fillRect", [x, y, w, h], { style: this.f }); }
  save() { this.rec("save"); }
  restore() { this.rec("restore"); }
  translate(x: number, y: number) { this.rec("translate", [x, y]); }
  rotate(a: number) { this.rec("rotate", [a]); }
  beginPath() { this.rec("beginPath"); }
  moveTo(x: number, y: number) { this.rec("moveTo", [x, y]); }
  lineTo(x: number, y: number) { this.rec("lineTo", [x, y]); }
  closePath() { this.rec("closePath"); }
  arc(x: number, y: number, r: number, a: number, b: number) { this.rec("arc", [x, y, r, a, b]); }
  fill() { this.rec("fill", [], { style: this.f }); }
  stroke() { this.rec("stroke", [], { style: this.s, lineWidth: this.lineWidth }); }
}

// The target image: a flat-top hexagon ring in every cell, smaller than the cell so the
// background shows through, with size, ring thickness, ring color and inner color all
// varying per cell; plus a second, smaller hexagon outline on top.
export const HEXAGON_RING: SceneSpec = {
  background: { hue: 220, saturation: 0.3, lightness: 0.08 },
  layers: [
    {
      shape: "polygon",
      formulas: {
        sides: "6",
        size: "0.5 + 0.4 * noise(u * 4, v * 4)",
        strokeWidth: "0.04 + 0.12 * v",
        strokeAlign: "0",
        strokeHue: "u * 300",
        strokeSat: "0.8",
        strokeLight: "0.55",
        fillHue: "u * 300 + 150",
        fillSat: "0.6",
        fillLight: "0.25 + 0.3 * noise(u * 6, v * 6)",
      },
    },
    {
      shape: "polygon",
      formulas: {
        size: "0.2 + 0.15 * sin(x * 0.7)",
        rotation: "pi / 6",
        fillAlpha: "0",
        strokeWidth: "0.03 + 0.04 * u",
        strokeHue: "(1 - u) * 300",
      },
    },
  ],
};

const COLS = 12;
const ROWS = 8;
const PX = 600; // 50 px cells on a 600 x 400 canvas
const grid = createSquareGrid(COLS, ROWS);
const draw = (spec: SceneSpec = HEXAGON_RING) => {
  const ctx = new FakeCtx();
  renderScene(ctx, grid, evaluateScene(grid, spec, { seed: 7 }), PX, 400);
  return ctx.log;
};

describe("hexagon ring acceptance", () => {
  it("draws background first, then every cell of layer 1 (fill and stroke), then layer 2 (stroke only)", () => {
    const log = draw();
    const cells = COLS * ROWS;
    expect(log[0]).toMatchObject({ op: "fillRect", args: [0, 0, PX, 400], style: "hsl(220 30% 8% / 1)" });
    expect(log.filter((o) => o.op === "fill")).toHaveLength(cells); // layer 2 has no fill
    expect(log.filter((o) => o.op === "stroke")).toHaveLength(cells * 2);
    // layer 1 is drawn completely before layer 2 starts
    const strokes = log.filter((o) => o.op === "stroke");
    const firstLayer2Stroke = log.indexOf(strokes[cells]);
    expect(log.slice(firstLayer2Stroke).some((o) => o.op === "fill")).toBe(false);
  });

  it("keeps every hexagon smaller than its cell so the background shows through", () => {
    const log = draw();
    // the fill hexagon's first vertex is at (circumradius, 0) right after beginPath in each layer-1 fill
    const radii: number[] = [];
    for (let i = 0; i < log.length; i++) {
      if (log[i].op === "fill") {
        const first = log.slice(0, i).reverse().find((o) => o.op === "moveTo")!;
        expect(first.args[1]).toBeCloseTo(0, 9); // first vertex points right: flat-top
        radii.push(first.args[0]);
      }
    }
    expect(radii).toHaveLength(COLS * ROWS);
    for (const r of radii) {
      expect(r).toBeGreaterThan(0);
      expect(r).toBeLessThan(25); // half of a 50 px cell
    }
    expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(1); // size varies cell to cell
  });

  it("places the second vertex of a flat-top hexagon at (R/2, R*cos(30deg))", () => {
    const log = draw({ background: HEXAGON_RING.background, layers: [HEXAGON_RING.layers[0]] });
    const fillIdx = log.findIndex((o) => o.op === "fill");
    const before = log.slice(0, fillIdx);
    const m = before.map((o) => o.op).lastIndexOf("moveTo");
    const [R] = before[m].args;
    expect(before[m + 1].op).toBe("lineTo");
    expect(before[m + 1].args[0]).toBeCloseTo(R / 2, 9);
    expect(before[m + 1].args[1]).toBeCloseTo(R * Math.cos(Math.PI / 6), 9);
  });

  it("varies ring thickness, ring color and inner color from cell to cell", () => {
    const log = draw();
    const layer1Strokes = log.filter((o) => o.op === "stroke").slice(0, COLS * ROWS);
    const fills = log.filter((o) => o.op === "fill");
    expect(new Set(layer1Strokes.map((o) => o.lineWidth)).size).toBeGreaterThan(5);
    expect(new Set(layer1Strokes.map((o) => o.style)).size).toBeGreaterThan(5);
    expect(new Set(fills.map((o) => o.style)).size).toBeGreaterThan(5);
  });

  it("rotates the top layer by 30 degrees (pointy-top) and not the bottom one", () => {
    const rotations = draw().filter((o) => o.op === "rotate").map((o) => o.args[0]);
    expect(rotations.slice(0, COLS * ROWS).every((a) => a === 0)).toBe(true);
    expect(rotations.slice(COLS * ROWS).every((a) => Math.abs(a - Math.PI / 6) < 1e-12)).toBe(true);
  });

  it("is deterministic for the same seed and different for another", () => {
    const run = (seed: number) => {
      const ctx = new FakeCtx();
      renderScene(ctx, grid, evaluateScene(grid, HEXAGON_RING, { seed }), PX, 400);
      return JSON.stringify(ctx.log);
    };
    expect(run(7)).toBe(run(7));
    expect(run(7)).not.toBe(run(8));
  });

  it("lists the properties a chat session or UI can set", () => {
    const names = listProperties().map((p) => p.name);
    for (const used of Object.values(HEXAGON_RING.layers).flatMap((l) => Object.keys(l.formulas ?? {}))) {
      expect(names).toContain(used);
    }
  });
});
