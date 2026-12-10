import { describe, it, expect } from "vitest";
import { renderScene, type ShapeCtx2D } from "./scene";
import { evaluateScene, type SceneSpec } from "../scene";
import { createSquareGrid } from "../grid/square";
import type { Grid } from "../grid/types";

interface Op {
  op: string;
  args: number[];
  style?: unknown;
  lineWidth?: number;
}

class FakeCtx implements ShapeCtx2D {
  ops: Op[] = [];
  lineWidth = 1;
  lineJoin = "miter";
  miterLimit = 10;
  private fillColor = "";
  private strokeColor = "";
  get fillStyle(): unknown { return this.fillColor; }
  set fillStyle(v: string) { this.fillColor = v; }
  get strokeStyle(): unknown { return this.strokeColor; }
  set strokeStyle(v: string) { this.strokeColor = v; }
  private rec(op: string, args: number[] = [], extra: Partial<Op> = {}) { this.ops.push({ op, args, ...extra }); }
  fillRect(x: number, y: number, w: number, h: number) { this.rec("fillRect", [x, y, w, h], { style: this.fillColor }); }
  save() { this.rec("save"); }
  restore() { this.rec("restore"); }
  translate(x: number, y: number) { this.rec("translate", [x, y]); }
  rotate(a: number) { this.rec("rotate", [a]); }
  beginPath() { this.rec("beginPath"); }
  moveTo(x: number, y: number) { this.rec("moveTo", [x, y]); }
  lineTo(x: number, y: number) { this.rec("lineTo", [x, y]); }
  closePath() { this.rec("closePath"); }
  arc(x: number, y: number, r: number, s: number, e: number) { this.rec("arc", [x, y, r, s, e]); }
  fill() { this.rec("fill", [], { style: this.fillColor }); }
  stroke() { this.rec("stroke", [], { style: this.strokeColor, lineWidth: this.lineWidth }); }
  names() { return this.ops.map((o) => o.op); }
}

const render = (grid: Grid, spec: SceneSpec, w = 100, h = 100) => {
  const ctx = new FakeCtx();
  renderScene(ctx, grid, evaluateScene(grid, spec, { seed: 1 }), w, h);
  return ctx;
};
const one = createSquareGrid(1, 1);
const HEX_FILL = ["beginPath", "moveTo", "lineTo", "lineTo", "lineTo", "lineTo", "lineTo", "closePath", "fill"];
const A = Math.cos(Math.PI / 6);

describe("renderScene", () => {
  it("paints only the background for a scene with no layers", () => {
    const ctx = render(createSquareGrid(2, 1), { background: { hue: 220, saturation: 0.3, lightness: 0.08 }, layers: [] }, 100, 50);
    expect(ctx.ops).toEqual([{ op: "fillRect", args: [0, 0, 100, 50], style: "hsl(220 30% 8% / 1)" }]);
  });

  it("draws a default polygon as a flat-top hexagon fill at the cell center", () => {
    const ctx = render(one, { layers: [{ shape: "polygon" }] });
    expect(ctx.names()).toEqual(["fillRect", "save", "translate", "rotate", ...HEX_FILL, "restore"]);
    expect(ctx.ops[2].args).toEqual([50, 50]);
    expect(ctx.ops[3].args).toEqual([0]);
    const first = ctx.ops.find((o) => o.op === "moveTo")!;
    expect(first.args[0]).toBeCloseTo(50, 9);
    expect(first.args[1]).toBeCloseTo(0, 9);
    expect(ctx.ops.find((o) => o.op === "fill")!.style).toBe("hsl(200 70% 50% / 1)");
  });

  it("draws a hexagon ring: fill, then an inward stroke along a smaller path", () => {
    const ctx = render(one, { layers: [{ shape: "polygon", formulas: { strokeWidth: "0.1", strokeHue: "120" } }] });
    expect(ctx.names()).toEqual([
      "fillRect", "save", "translate", "rotate", ...HEX_FILL,
      "beginPath", "moveTo", "lineTo", "lineTo", "lineTo", "lineTo", "lineTo", "closePath", "stroke", "restore",
    ]);
    const stroke = ctx.ops.find((o) => o.op === "stroke")!;
    expect(stroke.lineWidth).toBe(10);
    expect(stroke.style).toBe("hsl(120 70% 60% / 1)");
    const moves = ctx.ops.filter((o) => o.op === "moveTo");
    expect(moves[1].args[0]).toBeCloseTo((50 * A - 5) / A, 9);
    expect(ctx.lineJoin).toBe("miter");
  });

  it("draws a ring with no fill when fillAlpha is 0", () => {
    const ctx = render(one, { layers: [{ shape: "polygon", formulas: { fillAlpha: "0", strokeWidth: "0.1" } }] });
    expect(ctx.names()).not.toContain("fill");
    expect(ctx.names()).toContain("stroke");
  });

  it("draws no stroke when strokeWidth is 0 or strokeAlpha is 0", () => {
    expect(render(one, { layers: [{ shape: "polygon" }] }).names()).not.toContain("stroke");
    expect(render(one, { layers: [{ shape: "polygon", formulas: { strokeWidth: "0.1", strokeAlpha: "0" } }] }).names()).not.toContain("stroke");
  });

  it("draws circles with arc", () => {
    const ctx = render(one, { layers: [{ shape: "circle" }] });
    expect(ctx.names()).toEqual(["fillRect", "save", "translate", "rotate", "beginPath", "arc", "fill", "restore"]);
    expect(ctx.ops.find((o) => o.op === "arc")!.args).toEqual([0, 0, 50, 0, 2 * Math.PI]);
  });

  it("scales the shape with size, leaving background around it", () => {
    const ctx = render(one, { layers: [{ shape: "polygon", formulas: { size: "0.5" } }] });
    expect(ctx.ops.find((o) => o.op === "moveTo")!.args[0]).toBeCloseTo(25, 9);
  });

  it("applies rotation about the cell center", () => {
    const ctx = render(one, { layers: [{ shape: "polygon", formulas: { rotation: "pi / 6" } }] });
    expect(ctx.ops.find((o) => o.op === "rotate")!.args[0]).toBeCloseTo(Math.PI / 6, 12);
  });

  it("skips cells where visible is not above 0.5, and shapes with nothing to draw", () => {
    expect(render(one, { layers: [{ shape: "polygon", formulas: { visible: "0.5" } }] }).names()).toEqual(["fillRect"]);
    expect(render(one, { layers: [{ shape: "polygon", formulas: { size: "0" } }] }).names()).toEqual(["fillRect"]);
    expect(render(one, { layers: [{ shape: "polygon", formulas: { fillAlpha: "0" } }] }).names()).toEqual(["fillRect"]);
  });

  it("positions each cell at its own center, scaled to the pixel size", () => {
    const ctx = render(createSquareGrid(2, 1), { layers: [{ shape: "circle" }] }, 200, 100);
    const translates = ctx.ops.filter((o) => o.op === "translate").map((o) => o.args);
    expect(translates).toEqual([[50, 50], [150, 50]]);
  });

  it("draws layers in order, later layers on top", () => {
    const ctx = render(one, {
      layers: [
        { shape: "polygon", formulas: { fillHue: "10" } },
        { shape: "circle", formulas: { fillHue: "20", size: "0.5" } },
      ],
    });
    const fills = ctx.ops.filter((o) => o.op === "fill").map((o) => o.style);
    expect(fills).toEqual(["hsl(10 70% 50% / 1)", "hsl(20 70% 50% / 1)"]);
  });

  it("passes the hue through unchanged", () => {
    const ctx = render(one, { layers: [{ shape: "circle", formulas: { fillHue: "-30" } }] });
    expect(ctx.ops.find((o) => o.op === "fill")!.style).toBe("hsl(-30 70% 50% / 1)");
  });

  it("rejects bad pixel sizes", () => {
    const grid = one;
    const scene = evaluateScene(grid, { layers: [] }, { seed: 1 });
    for (const bad of [0, -1, NaN, Infinity]) {
      expect(() => renderScene(new FakeCtx(), grid, scene, bad, 100)).toThrow(RangeError);
      expect(() => renderScene(new FakeCtx(), grid, scene, 100, bad)).toThrow(/pixelHeight/);
    }
  });

  it("restores the canvas state after every shape (save and restore are balanced)", () => {
    const ctx = render(createSquareGrid(3, 3), { layers: [{ shape: "polygon", formulas: { strokeWidth: "0.1" } }] });
    const saves = ctx.names().filter((n) => n === "save").length;
    expect(saves).toBe(9);
    expect(ctx.names().filter((n) => n === "restore").length).toBe(saves);
  });

  it("draws nothing for a shape of size 0, even with a stroke", () => {
    const ctx = render(one, { layers: [{ shape: "polygon", formulas: { size: "0", strokeWidth: "0.1", strokeAlign: "1" } }] });
    expect(ctx.names()).toEqual(["fillRect"]);
  });
  it("skips the background fill when skipBackground is set, and still draws the shapes", () => {
    const ctx = new FakeCtx();
    const scene = evaluateScene(one, { layers: [{ shape: "polygon" }] }, { seed: 1 });
    renderScene(ctx, one, scene, 100, 100, { skipBackground: true });
    expect(ctx.names()).toEqual(["save", "translate", "rotate", ...HEX_FILL, "restore"]);
  });

  it("paints the background by default and when skipBackground is false", () => {
    const scene = evaluateScene(one, { layers: [] }, { seed: 1 });
    for (const options of [undefined, {}, { skipBackground: false }]) {
      const ctx = new FakeCtx();
      renderScene(ctx, one, scene, 100, 100, options);
      expect(ctx.names()).toEqual(["fillRect"]);
    }
  });
});

describe("renderScene: undrawn layers", () => {
  it("draws nothing for a hidden layer and honours the view filter", () => {
    const g = createSquareGrid(1, 1);
    const spec = { layers: [{ shape: "circle" }, { shape: "circle", hidden: true }] } as SceneSpec;
    const arcs = (opts: object = {}) => {
      const ctx = new FakeCtx();
      renderScene(ctx, g, evaluateScene(g, spec, { seed: 1, ...opts }), 10, 10);
      return ctx.ops.filter((o) => o.op === "arc").length;
    };
    expect(arcs()).toBe(1);
    expect(arcs({ visibleLayers: [1] })).toBe(1);
    expect(arcs({ visibleLayers: [0, 1] })).toBe(2);
    expect(arcs({ visibleLayers: [] })).toBe(0);
  });
});
