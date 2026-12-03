import { describe, it, expect } from "vitest";
import * as core from "./index";
import type { Grid, CellRecord, Ctx2D, PipelineOptions } from "./index";

describe("core public API", () => {
  it("exports the Phase 1 surface", () => {
    expect(typeof core.compileFormula).toBe("function");
    expect(typeof core.createFunctions).toBe("function");
    expect(typeof core.createSquareGrid).toBe("function");
    expect(typeof core.evaluateGrid).toBe("function");
    expect(typeof core.renderCanvas).toBe("function");
    expect(typeof core.FormulaError).toBe("function");
  });

  it("exports the remaining runtime values", () => {
    expect(typeof core.FUNCTION_ARITY).toBe("object");
    expect(core.MAX_CELLS).toBe(2_000_000);
    expect(typeof core.PipelineError).toBe("function");
    expect(Object.isFrozen(core.PROPERTY_DEFAULTS)).toBe(true);
    expect(typeof core.createNoise).toBe("function");
  });

  it("exports exactly the intended runtime set", () => {
    expect(Object.keys(core).sort()).toEqual([
      "FUNCTION_ARITY",
      "FormulaError",
      "MAX_CELLS",
      "PROPERTY_DEFAULTS",
      "PipelineError",
      "compileFormula",
      "createFunctions",
      "createNoise",
      "createSquareGrid",
      "evaluateGrid",
      "renderCanvas",
    ]);
  });

  it("exports usable types (checked by typecheck)", () => {
    const grid: Grid = core.createSquareGrid(1, 1);
    const opts: PipelineOptions = { formulas: {}, seed: 1 };
    const records: CellRecord[] = core.evaluateGrid(grid, opts);
    const ctx: Ctx2D = {
      get fillStyle() {
        return "";
      },
      set fillStyle(_v: string) {},
      fillRect() {},
    };
    core.renderCanvas(ctx, grid, records, 10, 10);
    expect(records).toHaveLength(1);
  });

  it("renders a 2x2 grid end to end through the public API", () => {
    const grid = core.createSquareGrid(2, 2);
    const records = core.evaluateGrid(grid, { formulas: { fillHue: "x * 90 + y * 10" }, seed: 1 });
    const calls: { style: unknown; rect: number[] }[] = [];
    let style = "";
    const ctx: Ctx2D = {
      get fillStyle() {
        return style;
      },
      set fillStyle(v: string) {
        style = v;
      },
      fillRect(x, y, w, h) {
        calls.push({ style, rect: [x, y, w, h] });
      },
    };
    core.renderCanvas(ctx, grid, records, 100, 100);
    expect(calls).toEqual([
      { style: "hsl(0 70% 50%)", rect: [0, 0, 50, 50] },
      { style: "hsl(90 70% 50%)", rect: [50, 0, 50, 50] },
      { style: "hsl(10 70% 50%)", rect: [0, 50, 50, 50] },
      { style: "hsl(100 70% 50%)", rect: [50, 50, 50, 50] },
    ]);
  });
});
