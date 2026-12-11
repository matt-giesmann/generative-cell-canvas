import { describe, expect, it } from "vitest";
import { MAX_SIDE, PRESET_LIMITS } from "@gcc/core";
import { BRIDGE_LIMITS } from "./limits";
import { applyEditsParamsSchema, EDIT_OPS, editSchema } from "./edits";
import { applyEditsResultSchema, METHODS, MUTATING, PARAMS, RESULTS } from "./protocol";

const valid: Record<string, unknown> = {
  setFormula: { op: "setFormula", layer: 0, property: "size", formula: "0.4 + 0.3 * sin(x)" },
  setShape: { op: "setShape", layer: 1, shape: "circle" },
  setLayerName: { op: "setLayerName", layer: 1, name: "Eyes" },
  setLayerHidden: { op: "setLayerHidden", layer: 1, hidden: true },
  addLayer: { op: "addLayer", shape: "circle", formulas: { size: "0.5" }, at: 0, name: "Eyes" },
  removeLayer: { op: "removeLayer", layer: 2 },
  moveLayer: { op: "moveLayer", layer: 0, to: 3 },
  addSlider: { op: "addSlider", name: "k1", value: 0.5, min: 0, max: 1, step: 0.01 },
  setSlider: { op: "setSlider", name: "k1", newName: "k2", value: 0.2, min: 0, max: 2, step: 0.1 },
  removeSlider: { op: "removeSlider", name: "k1" },
  addEquation: { op: "addEquation", name: "n", formula: "noise(u * 4, v * 4)" },
  setEquation: { op: "setEquation", name: "n", newName: "wave", formula: "sin(x)" },
  removeEquation: { op: "removeEquation", name: "n" },
  addPolygon: { op: "addPolygon", name: "Star", points: [[0, -1], [0.9, 0.7], [-0.9, 0.7]], fillRule: "evenodd" },
  setPolygon: { op: "setPolygon", name: "Star", newName: "Star 2", points: [[0, -1], [1, 1], [-1, 1], [0, 0]], fillRule: "nonzero" },
  removePolygon: { op: "removePolygon", name: "Star" },
  addGuide: { op: "addGuide", name: "river", path: "M0 0.5 C0.3 0 0.7 1 1 0.5" },
  setGuide: { op: "setGuide", name: "river", newName: "creek", path: "M0 0.2 L1 0.8" },
  removeGuide: { op: "removeGuide", name: "river" },
  setGrid: { op: "setGrid", kind: "hex-flat", cols: 10, rows: 12 },
  setSeed: { op: "setSeed", seed: 7 },
  setBackground: { op: "setBackground", hue: 200, saturation: 0.5, lightness: 0.2 },
};

const messageOf = (value: unknown): string => {
  const r = editSchema.safeParse(value);
  if (r.success) throw new Error("expected a failure");
  return r.error.issues.map((i) => i.message).join(" | ");
};

describe("edit operations", () => {
  it("lists exactly the twenty-two operations", () => {
    expect([...EDIT_OPS]).toEqual(Object.keys(valid));
  });

  it.each(Object.keys(valid))("%s: a valid example parses", (op) => {
    expect(editSchema.safeParse(valid[op]).success).toBe(true);
  });

  it("accepts the minimal forms of the optional-field operations", () => {
    expect(editSchema.safeParse({ op: "addLayer" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "addSlider", name: "k" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "setGrid", cols: 3 }).success).toBe(true);
    expect(editSchema.safeParse({ op: "setBackground", hue: 1 }).success).toBe(true);
    expect(editSchema.safeParse({ op: "setSlider", name: "k", max: 2 }).success).toBe(true);
  });

  it.each([
    ["setFormula", "layer"], ["setFormula", "property"], ["setFormula", "formula"],
    ["setShape", "layer"], ["setShape", "shape"], ["setLayerName", "layer"], ["setLayerName", "name"], ["setLayerHidden", "layer"], ["setLayerHidden", "hidden"],
    ["removeLayer", "layer"], ["moveLayer", "layer"], ["moveLayer", "to"],
    ["addSlider", "name"], ["setSlider", "name"], ["removeSlider", "name"], ["setSeed", "seed"],
    ["addEquation", "name"], ["addEquation", "formula"], ["setEquation", "name"], ["removeEquation", "name"],
    ["addPolygon", "name"], ["addPolygon", "points"], ["setPolygon", "name"], ["removePolygon", "name"],
    ["addGuide", "name"], ["addGuide", "path"], ["setGuide", "name"], ["removeGuide", "name"],
  ])("%s without %s fails", (op, field) => {
    const { [field]: _omitted, ...rest } = valid[op] as Record<string, unknown>;
    void _omitted;
    expect(editSchema.safeParse(rest).success).toBe(false);
  });

  it.each(Object.keys(valid))("%s: an extra field is rejected (strict)", (op) => {
    expect(editSchema.safeParse({ ...(valid[op] as object), extra: 1 }).success).toBe(false);
  });

  it("an unknown op fails with a message that lists the valid ops", () => {
    const m = messageOf({ op: "explode" });
    for (const op of EDIT_OPS) expect(m).toContain(op);
    expect(m).toContain("explode");
    // not an object, or no op at all
    expect(editSchema.safeParse("setSeed").success).toBe(false);
    expect(messageOf({ seed: 1 })).toContain("setSeed");
  });

  it("setEquation needs at least one of newName and formula; the others accept their minimal forms", () => {
    expect(editSchema.safeParse({ op: "setEquation", name: "n" }).success).toBe(false);
    expect(messageOf({ op: "setEquation", name: "n" })).toContain("newName, formula");
    expect(editSchema.safeParse({ op: "setEquation", name: "n", formula: "" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "setEquation", name: "n", newName: "m" }).success).toBe(true);
  });

  it("equation names and formulas are bounded like slider names and layer formulas", () => {
    for (const op of ["addEquation", "setEquation", "removeEquation"]) expect(editSchema.safeParse({ op, name: "", formula: "1" }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addEquation", name: "x".repeat(65), formula: "1" }).success).toBe(false);
    expect(editSchema.safeParse({ op: "setEquation", name: "n", newName: "x".repeat(65) }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addEquation", name: "n", formula: "x".repeat(PRESET_LIMITS.formulaLength) }).success).toBe(true);
    expect(messageOf({ op: "addEquation", name: "n", formula: "x".repeat(PRESET_LIMITS.formulaLength + 1) })).toContain(`the limit is ${PRESET_LIMITS.formulaLength} characters`);
    expect(editSchema.safeParse({ op: "setEquation", name: "n", formula: "x".repeat(PRESET_LIMITS.formulaLength + 1) }).success).toBe(false);
  });

  it("setPolygon needs at least one of newName, points, path and fillRule; the others accept their minimal forms", () => {
    expect(editSchema.safeParse({ op: "setPolygon", name: "p" }).success).toBe(false);
    expect(messageOf({ op: "setPolygon", name: "p" })).toContain("newName, points, path, fillRule");
    expect(editSchema.safeParse({ op: "setPolygon", name: "p", fillRule: "evenodd" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "setPolygon", name: "p", newName: "q" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "addPolygon", name: "p", points: [[0, 0], [1, 0], [0, 1]] }).success).toBe(true);
  });

  it("setGuide needs at least one of newName and path; addGuide needs both; paths are limited in length", () => {
    expect(editSchema.safeParse({ op: "setGuide", name: "g" }).success).toBe(false);
    expect(messageOf({ op: "setGuide", name: "g" })).toContain("newName, path");
    expect(editSchema.safeParse({ op: "setGuide", name: "g", newName: "h" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "setGuide", name: "g", path: "M0 0 L1 1" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "addGuide", name: "g" }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addGuide", name: "g", path: "x".repeat(PRESET_LIMITS.guidePathLength + 1) }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addGuide", name: "g", path: "x".repeat(PRESET_LIMITS.guidePathLength) }).success).toBe(true);
  });

  it("polygon points: 3 to the limit, each a pair of finite numbers; names at most the limit; fillRule one of the two rules", () => {
    const pts = (n: number) => Array.from({ length: n }, (_, i) => [i / 1000, 0]);
    const add = (points: unknown) => editSchema.safeParse({ op: "addPolygon", name: "p", points });
    expect(add(pts(3)).success).toBe(true);
    expect(add(pts(PRESET_LIMITS.polygonPoints)).success).toBe(true);
    expect(add(pts(2)).success).toBe(false);
    expect(add(pts(PRESET_LIMITS.polygonPoints + 1)).success).toBe(false);
    expect(add([[0, 0], [1, 0], [0, 1, 2]]).success).toBe(false);
    expect(add([[0, 0], [1, 0], ["a", 1]]).success).toBe(false);
    expect(add([[0, 0], [1, 0], [null, 1]]).success).toBe(false);
    expect(editSchema.safeParse({ op: "setPolygon", name: "p", points: pts(2) }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addPolygon", name: "p", points: pts(3), fillRule: "both" }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addPolygon", name: "x".repeat(PRESET_LIMITS.polygonNameLength), points: pts(3) }).success).toBe(true);
    expect(messageOf({ op: "addPolygon", name: "x".repeat(PRESET_LIMITS.polygonNameLength + 1), points: pts(3) })).toContain(`the limit is ${PRESET_LIMITS.polygonNameLength} characters`);
    expect(editSchema.safeParse({ op: "setPolygon", name: "p", newName: "x".repeat(PRESET_LIMITS.polygonNameLength + 1) }).success).toBe(false);
    expect(editSchema.safeParse({ op: "removePolygon", name: "" }).success).toBe(false);
  });

  it("setLayerHidden needs a boolean hidden and a non-negative whole layer", () => {
    expect(editSchema.safeParse({ op: "setLayerHidden", layer: 0, hidden: false }).success).toBe(true);
    expect(editSchema.safeParse({ op: "setLayerHidden", layer: 0, hidden: "yes" }).success).toBe(false);
    expect(editSchema.safeParse({ op: "setLayerHidden", layer: -1, hidden: true }).success).toBe(false);
    expect(editSchema.safeParse({ op: "setLayerHidden", layer: 0, hidden: true, extra: 1 }).success).toBe(false);
  });

  it("setShape takes an optional polygon name", () => {
    expect(editSchema.safeParse({ op: "setShape", layer: 0, shape: "custom", polygon: "Star" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "setShape", layer: 0, shape: "custom", polygon: 5 }).success).toBe(false);
  });

  it("setLayerName accepts an empty name (clears) and one of exactly the limit, and rejects a longer one", () => {
    const parse = (name: string) => editSchema.safeParse({ op: "setLayerName", layer: 0, name });
    expect(parse("").success).toBe(true);
    expect(parse("x".repeat(PRESET_LIMITS.layerNameLength)).success).toBe(true);
    expect(parse("x".repeat(PRESET_LIMITS.layerNameLength + 1)).success).toBe(false);
    expect(messageOf({ op: "setLayerName", layer: 0, name: "x".repeat(PRESET_LIMITS.layerNameLength + 1) })).toContain(`the limit is ${PRESET_LIMITS.layerNameLength} characters`);
    expect(editSchema.safeParse({ op: "setLayerName", layer: 0, name: 5 }).success).toBe(false);
  });

  it("setLayerName needs a whole layer index from 0", () => {
    for (const layer of [-1, 1.5, "0", null]) expect(editSchema.safeParse({ op: "setLayerName", layer, name: "a" }).success).toBe(false);
  });

  it("addLayer takes an optional name with the same limit", () => {
    expect(editSchema.safeParse({ op: "addLayer", name: "Eyes" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "addLayer", name: "" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "addLayer", name: "x".repeat(PRESET_LIMITS.layerNameLength + 1) }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addLayer", name: 3 }).success).toBe(false);
  });

  it("layer indices must be whole numbers from 0", () => {
    for (const layer of [-1, 1.5, "0", null, Number.NaN, Infinity]) {
      expect(editSchema.safeParse({ op: "removeLayer", layer }).success).toBe(false);
    }
    expect(editSchema.safeParse({ op: "removeLayer", layer: 0 }).success).toBe(true);
    expect(editSchema.safeParse({ op: "moveLayer", layer: 0, to: -1 }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addLayer", at: -1 }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addLayer", at: 1.2 }).success).toBe(false);
  });

  it("a formula may be empty and at most the preset formula limit", () => {
    const f = (formula: string) => ({ op: "setFormula", layer: 0, property: "size", formula });
    expect(editSchema.safeParse(f("")).success).toBe(true);
    expect(editSchema.safeParse(f("x".repeat(PRESET_LIMITS.formulaLength))).success).toBe(true);
    expect(editSchema.safeParse(f("x".repeat(PRESET_LIMITS.formulaLength + 1))).success).toBe(false);
    expect(editSchema.safeParse({ op: "addLayer", formulas: { size: "x".repeat(PRESET_LIMITS.formulaLength + 1) } }).success).toBe(false);
  });

  it("names are bounded text", () => {
    expect(editSchema.safeParse({ op: "addSlider", name: "" }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addSlider", name: "k".repeat(65) }).success).toBe(false);
    expect(editSchema.safeParse({ op: "setFormula", layer: 0, property: "p".repeat(65), formula: "" }).success).toBe(false);
    expect(editSchema.safeParse({ op: "setShape", layer: 0, shape: "s".repeat(65) }).success).toBe(false);
    expect(editSchema.safeParse({ op: "setSlider", name: "k", newName: "" }).success).toBe(false);
  });

  it("setSlider needs at least one change", () => {
    expect(messageOf({ op: "setSlider", name: "k" })).toContain("nothing to change");
  });
  it("setGrid needs at least one of kind, cols, rows", () => {
    expect(messageOf({ op: "setGrid" })).toContain("nothing to change");
  });
  it("setBackground needs at least one of hue, saturation, lightness", () => {
    expect(messageOf({ op: "setBackground" })).toContain("nothing to change");
  });

  it("setGrid: the side is a whole number from 1 to the sanity bound, decided here once", () => {
    expect(BRIDGE_LIMITS.maxGridSide).toBe(10_000);
    expect(BRIDGE_LIMITS.maxGridSide).toBe(MAX_SIDE);
    for (const key of ["cols", "rows"]) {
      expect(editSchema.safeParse({ op: "setGrid", [key]: 10_000 }).success).toBe(true);
      expect(editSchema.safeParse({ op: "setGrid", [key]: 1 }).success).toBe(true);
      expect(messageOf({ op: "setGrid", [key]: 10_001 })).toContain("at most 10000");
      expect(messageOf({ op: "setGrid", [key]: 0 })).toContain("at least 1");
      expect(editSchema.safeParse({ op: "setGrid", [key]: 1.5 }).success).toBe(false);
      expect(editSchema.safeParse({ op: "setGrid", [key]: "7" }).success).toBe(false);
    }
    expect(editSchema.safeParse({ op: "setGrid", kind: "triangle" }).success).toBe(false);
    for (const kind of ["square", "hex-flat", "hex-pointy"]) expect(editSchema.safeParse({ op: "setGrid", kind }).success).toBe(true);
  });

  it("setSeed: a whole number in the 32-bit range", () => {
    expect(editSchema.safeParse({ op: "setSeed", seed: BRIDGE_LIMITS.minSeed }).success).toBe(true);
    expect(editSchema.safeParse({ op: "setSeed", seed: BRIDGE_LIMITS.maxSeed }).success).toBe(true);
    expect(editSchema.safeParse({ op: "setSeed", seed: 3_000_000_000 }).success).toBe(false);
    expect(editSchema.safeParse({ op: "setSeed", seed: BRIDGE_LIMITS.minSeed - 1 }).success).toBe(false);
    expect(editSchema.safeParse({ op: "setSeed", seed: 1.5 }).success).toBe(false);
  });

  it("numbers must be finite", () => {
    for (const bad of [Number.NaN, Infinity, -Infinity]) {
      expect(editSchema.safeParse({ op: "addSlider", name: "k", value: bad }).success).toBe(false);
      expect(editSchema.safeParse({ op: "setSlider", name: "k", min: bad }).success).toBe(false);
      expect(editSchema.safeParse({ op: "setBackground", hue: bad }).success).toBe(false);
      expect(editSchema.safeParse({ op: "setSeed", seed: bad }).success).toBe(false);
    }
  });
});

describe("apply_edits params and result", () => {
  const one = valid.setSeed;

  it("takes 1 to 100 edits and an optional baseRevision", () => {
    expect(BRIDGE_LIMITS.maxEditsPerBatch).toBe(100);
    expect(applyEditsParamsSchema.safeParse({ edits: [one] }).success).toBe(true);
    expect(applyEditsParamsSchema.safeParse({ edits: [one], baseRevision: 12 }).success).toBe(true);
    expect(applyEditsParamsSchema.safeParse({ edits: Array(100).fill(one) }).success).toBe(true);
    expect(applyEditsParamsSchema.safeParse({ edits: Array(101).fill(one) }).success).toBe(false);
    expect(applyEditsParamsSchema.safeParse({ edits: [] }).success).toBe(false);
    expect(applyEditsParamsSchema.safeParse({}).success).toBe(false);
  });

  it("rejects extra fields and a bad baseRevision", () => {
    expect(applyEditsParamsSchema.safeParse({ edits: [one], extra: 1 }).success).toBe(false);
    expect(applyEditsParamsSchema.safeParse({ edits: [one], baseRevision: -1 }).success).toBe(false);
    expect(applyEditsParamsSchema.safeParse({ edits: [one], baseRevision: 1.5 }).success).toBe(false);
  });

  it("an invalid edit inside a batch fails the batch and the path names its index", () => {
    const r = applyEditsParamsSchema.safeParse({ edits: [one, one, { op: "setSeed", seed: 1e10 }] });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].path.slice(0, 2)).toEqual(["edits", 2]);
  });

  it("the result carries revision, applied, warnings and the frame", () => {
    const ok = { revision: 3, applied: 2, warnings: [], frame: { ok: true, cols: 2, rows: 2, cellLayers: 4, warnings: [] } };
    expect(applyEditsResultSchema.safeParse(ok).success).toBe(true);
    expect(applyEditsResultSchema.safeParse({ ...ok, extra: 1 }).success).toBe(false);
    expect(applyEditsResultSchema.safeParse({ ...ok, applied: undefined }).success).toBe(false);
    expect(applyEditsResultSchema.safeParse({ ...ok, frame: { ok: false, error: "x", layerIndex: 0, property: "size", start: 1, end: 2 } }).success).toBe(true);
  });

  it("is wired into the protocol as a mutating method", () => {
    expect(METHODS).toContain("apply_edits");
    expect(MUTATING.has("apply_edits")).toBe(true);
    expect(PARAMS.apply_edits).toBe(applyEditsParamsSchema);
    expect(RESULTS.apply_edits).toBe(applyEditsResultSchema);
  });
});

describe("polygon path", () => {
  const PATH = "M0 0 H10 V10 H0 Z";
  it("addPolygon takes points or a path, exactly one", () => {
    expect(editSchema.safeParse({ op: "addPolygon", name: "p", path: PATH }).success).toBe(true);
    expect(editSchema.safeParse({ op: "addPolygon", name: "p", path: PATH, fillRule: "evenodd" }).success).toBe(true);
    expect(messageOf({ op: "addPolygon", name: "p", path: PATH, points: [[0, 0], [1, 0], [0, 1]] })).toContain("either points or path");
    expect(messageOf({ op: "addPolygon", name: "p" })).toContain("points or path");
  });
  it("setPolygon accepts path as a change, but not with points", () => {
    expect(editSchema.safeParse({ op: "setPolygon", name: "p", path: PATH }).success).toBe(true);
    expect(messageOf({ op: "setPolygon", name: "p", path: PATH, points: [[0, 0], [1, 0], [0, 1]] })).toContain("either points or path");
    expect(messageOf({ op: "setPolygon", name: "p" })).toContain("newName, points, path, fillRule");
  });
  it("the path is text of at most 4000 characters", () => {
    expect(editSchema.safeParse({ op: "addPolygon", name: "p", path: "M" + " ".repeat(3998) + "Z" }).success).toBe(true);
    expect(editSchema.safeParse({ op: "addPolygon", name: "p", path: "x".repeat(4001) }).success).toBe(false);
    expect(editSchema.safeParse({ op: "addPolygon", name: "p", path: 5 }).success).toBe(false);
  });
});
