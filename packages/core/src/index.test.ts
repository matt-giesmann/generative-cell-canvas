import { describe, it, expect } from "vitest";
import * as core from "./index";
import type { Grid, GridKind, HexOrientation, CellRecord, Ctx2D, PipelineOptions, SceneSpec, EvaluatedScene, ShapeCtx2D, PropertyDef } from "./index";

describe("core public API", () => {
  it("exports the Phase 1 surface", () => {
    expect(typeof core.compileFormula).toBe("function");
    expect(typeof core.createFunctions).toBe("function");
    expect(typeof core.createSquareGrid).toBe("function");
    expect(typeof core.createHexGrid).toBe("function");
    expect(typeof core.evaluateGrid).toBe("function");
    expect(typeof core.FormulaError).toBe("function");
  });

  it("exports the remaining runtime values", () => {
    expect(typeof core.FUNCTION_ARITY).toBe("object");
    expect(core.MAX_CELLS).toBe(2_000_000);
    expect(core.MAX_SIDE).toBe(10_000);
    expect(core.MAX_EXPORT_SIDE).toBe(16384);
    expect(core.SVG_MAX_BYTES).toBe(200_000_000);
    expect(typeof core.PipelineError).toBe("function");
    expect(Object.isFrozen(core.PROPERTY_DEFAULTS)).toBe(true);
    expect(typeof core.createNoise).toBe("function");
  });

  it("exports the scene API", () => {
    for (const name of [
      "evaluateScene", "renderScene", "renderSceneToSvg", "resolveGeometry", "polygonVertices", "hsla",
      "listProperties", "getProperty", "listShapes", "getShape",
    ] as const) {
      expect(typeof core[name]).toBe("function");
    }
    expect(Object.isFrozen(core.DEFAULT_BACKGROUND)).toBe(true);
  });

  it("exports exactly the intended runtime set", () => {
    expect(Object.keys(core).sort()).toEqual([
      "BUILTIN_VARIABLES",
      "CONSTANT_DOCS",
      "CONSTANT_VALUES",
      "DEFAULT_BACKGROUND",
      "EXPORT_WIDTH_PRESETS",
      "FUNCTION_ARITY",
      "FUNCTION_DOCS",
      "FormulaError",
      "GUIDE_LIMITS",
      "HEX_VARIABLES",
      "MAX_CELLS",
      "MAX_EXPORT_AREA",
      "MAX_EXPORT_SIDE",
      "MAX_EXPORT_WIDTH",
      "MAX_SIDE",
      "MIN_EXPORT_WIDTH",
      "PATH_LIMITS",
      "PRESET_LIMITS",
      "PRESET_VERSION",
      "PROPERTY_DEFAULTS",
      "PipelineError",
      "SAFE_EXPORT_AREA",
      "SHIPPED_PRESETS",
      "SVG_COMFORT_CELLS",
      "SVG_MAX_BYTES",
      "SVG_WARN_BYTES",
      "VARIABLE_DOCS",
      "checkEquationName",
      "checkGuideName",
      "compileFormula",
      "computeGuideField",
      "createFunctions",
      "createHexGrid",
      "createNoise",
      "createSquareGrid",
      "describeExportRisk",
      "describeSvgRisk",
      "estimateSvgBytes",
      "evaluateGrid",
      "evaluateScene",
      "exportSize",
      "findIdentifiers",
      "flattenPath",
      "getProperty",
      "getShape",
      "guideVariableDocs",
      "guideVariableNames",
      "hsla",
      "listProperties",
      "listShapes",
      "parseExportWidth",
      "parseGuidePath",
      "parsePath",
      "parsePreset",
      "pathToPoints",
      "polygonVertices",
      "renameVariable",
      "renderScene",
      "renderSceneToSvg",
      "resolveGeometry",
      "serializePreset",
    ]);
  });

  it("exports usable types (checked by typecheck)", () => {
    const grid: Grid = core.createSquareGrid(1, 1);
    const orientation: HexOrientation = "pointy";
    const hex: Grid = core.createHexGrid(2, 2, orientation);
    const kind: GridKind = hex.kind;
    const opts: PipelineOptions = { formulas: {}, seed: 1 };
    const records: CellRecord[] = core.evaluateGrid(grid, opts);
    const ctx = {
      get fillStyle() {
        return "";
      },
      set fillStyle(_v: string) {},
      fillRect() {},
    } satisfies Ctx2D;
    const asShapeCtx = (c: ShapeCtx2D): Ctx2D => c; // ShapeCtx2D extends Ctx2D
    expect(typeof asShapeCtx).toBe("function");
    expect(ctx.fillStyle).toBe("");
    const spec: SceneSpec = { layers: [{ shape: "polygon" }] };
    const scene: EvaluatedScene = core.evaluateScene(grid, spec, { seed: 1 });
    const props: readonly PropertyDef[] = core.listProperties();
    expect(kind).toBe("hex");
    expect(records).toHaveLength(1);
    expect(scene.layers).toHaveLength(1);
    expect(props.length).toBeGreaterThan(0);
  });

  it("renders a 2x2 grid end to end through the public API", () => {
    const grid = core.createSquareGrid(2, 2);
    const scene = core.evaluateScene(
      grid,
      { layers: [{ shape: "polygon", formulas: { sides: "6", size: "0.5", fillHue: "x * 90 + y * 10" } }] },
      { seed: 1 }
    );
    const ops: { op: string; style: unknown; args?: number[] }[] = [];
    let fillStyle = "";
    const noop = () => {};
    const ctx: ShapeCtx2D = {
      get fillStyle() { return fillStyle; },
      set fillStyle(v: string) { fillStyle = v; },
      get strokeStyle() { return ""; },
      set strokeStyle(_v: string) {},
      lineWidth: 1,
      lineJoin: "miter",
      miterLimit: 10,
      fillRect(x, y, w, h) { ops.push({ op: "fillRect", style: fillStyle, args: [x, y, w, h] }); },
      save: noop, restore: noop, translate: noop, rotate: noop, beginPath: noop,
      moveTo: noop, lineTo: noop, closePath: noop, arc: noop, stroke: noop,
      fill() { ops.push({ op: "fill", style: fillStyle }); },
    };
    core.renderScene(ctx, grid, scene, 100, 100);
    expect(ops[0]).toEqual({ op: "fillRect", style: "hsl(0 0% 7% / 1)", args: [0, 0, 100, 100] });
    const fills = ops.filter((o) => o.op === "fill");
    expect(fills).toHaveLength(4);
    const hues = fills.map((f) => (f.style as string).match(/^hsl\((\S+) /)![1]);
    expect(hues).toEqual(["0", "90", "10", "100"]);
  });
});
