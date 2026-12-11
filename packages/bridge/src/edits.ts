import { z } from "zod";
import { PATH_LIMITS, PRESET_LIMITS } from "@gcc/core";
import { BRIDGE_LIMITS as L } from "./limits";

/**
 * The typed edit operations of `apply_edits` (Phase 5c-2). Schemas only: whether a layer index exists, a
 * property name is known or a slider range is valid depends on the scene and is decided in the web app, which
 * applies a batch atomically. `layer` is the 0-based index into `preset.layers`; sliders, equations, polygons and guides are addressed by name.
 *
 * This file must not import `protocol.ts` (which imports it).
 */

export const EDIT_OPS = [
  "setFormula", "setShape", "setLayerName", "setLayerHidden", "addLayer", "removeLayer", "moveLayer",
  "addSlider", "setSlider", "removeSlider", "addEquation", "setEquation", "removeEquation",
  "addPolygon", "setPolygon", "removePolygon", "addGuide", "setGuide", "removeGuide", "setGrid", "setSeed", "setBackground",
] as const;
export type EditOp = (typeof EDIT_OPS)[number];

const NAME_MAX = 64;
const layerIndex = z.number().int().min(0);
const name = z.string().min(1).max(NAME_MAX);
const text = z.string().max(PRESET_LIMITS.formulaLength, `is too long (the limit is ${PRESET_LIMITS.formulaLength} characters)`);
const layerName = z.string().max(PRESET_LIMITS.layerNameLength, `is too long (the limit is ${PRESET_LIMITS.layerNameLength} characters)`);
const polygonName = z.string().max(PRESET_LIMITS.polygonNameLength, `is too long (the limit is ${PRESET_LIMITS.polygonNameLength} characters)`);
const points = z
  .array(z.tuple([z.number(), z.number()]))
  .min(3, "needs at least 3 points")
  .max(PRESET_LIMITS.polygonPoints, `has too many points (the limit is ${PRESET_LIMITS.polygonPoints})`);
const pathData = z.string().max(PATH_LIMITS.length, `is too long (the limit is ${PATH_LIMITS.length} characters)`);
const fillRule = z.enum(["nonzero", "evenodd"]);
const side = z.number().int().min(1, "must be at least 1").max(L.maxGridSide, `must be at most ${L.maxGridSide}`);
const formulaMap = z
  .record(z.string().min(1).max(NAME_MAX), text)
  .refine((m) => Object.keys(m).length <= 64, "has too many properties");

const needsOne = (keys: readonly string[]) => (o: Record<string, unknown>) => keys.some((k) => o[k] !== undefined);
const NOTHING = "nothing to change: give at least one of";

export const setFormulaSchema = z.strictObject({
  op: z.literal("setFormula"),
  layer: layerIndex.describe("0-based layer index (layer 1 in the app is index 0)"),
  property: name.describe("Layer property name, for example size or rotation"),
  formula: text.describe('Formula text; "" clears the property to its default'),
});
export const setShapeSchema = z.strictObject({
  op: z.literal("setShape"),
  layer: layerIndex,
  shape: name,
  polygon: name.optional().describe("Polygon to draw: required with shape custom, not allowed otherwise"),
});
export const setLayerNameSchema = z.strictObject({
  op: z.literal("setLayerName"),
  layer: layerIndex,
  name: layerName.describe('Layer name shown in the app and saved in the preset; "" clears it'),
});
export const setLayerHiddenSchema = z.strictObject({ op: z.literal("setLayerHidden"), layer: layerIndex, hidden: z.boolean() });
export const addLayerSchema = z.strictObject({
  op: z.literal("addLayer"),
  shape: name.optional(),
  formulas: formulaMap.optional(),
  at: layerIndex.optional(),
  name: layerName.optional().describe("Optional layer name"),
});
export const removeLayerSchema = z.strictObject({ op: z.literal("removeLayer"), layer: layerIndex });
export const moveLayerSchema = z.strictObject({ op: z.literal("moveLayer"), layer: layerIndex, to: layerIndex });
export const addSliderSchema = z.strictObject({
  op: z.literal("addSlider"),
  name,
  value: z.number().optional(),
  min: z.number().optional(),
  max: z.number().optional(),
  step: z.number().optional(),
});
export const setSliderSchema = z
  .strictObject({
    op: z.literal("setSlider"),
    name,
    newName: name.optional(),
    value: z.number().optional(),
    min: z.number().optional(),
    max: z.number().optional(),
    step: z.number().optional(),
  })
  .refine(needsOne(["newName", "value", "min", "max", "step"]), `${NOTHING} newName, value, min, max, step`);
export const removeSliderSchema = z.strictObject({ op: z.literal("removeSlider"), name });
export const addEquationSchema = z.strictObject({
  op: z.literal("addEquation"),
  name: name.describe("Equation name: a variable layer formulas and other equations can use"),
  formula: text.describe("The equation's formula"),
});
export const setEquationSchema = z
  .strictObject({ op: z.literal("setEquation"), name, newName: name.optional().describe("Rename; uses in formulas are rewritten"), formula: text.optional() })
  .refine(needsOne(["newName", "formula"]), `${NOTHING} newName, formula`);
export const removeEquationSchema = z.strictObject({ op: z.literal("removeEquation"), name });
const EITHER = "give either points or path, not both";
export const addPolygonSchema = z
  .strictObject({
    op: z.literal("addPolygon"),
    name: polygonName.describe("Polygon name, 1 to 40 characters; layers use it with shape custom"),
    points: points.optional().describe("[x, y] pairs around the cell centre, y down; about -1 to 1 fills the cell"),
    path: pathData.optional().describe("SVG path data, one outline, instead of points"),
    fillRule: fillRule.optional().describe("nonzero (default) or evenodd"),
  })
  .refine((o) => o.points === undefined || o.path === undefined, EITHER)
  .refine((o) => o.points !== undefined || o.path !== undefined, "give points or path");
export const setPolygonSchema = z
  .strictObject({
    op: z.literal("setPolygon"),
    name,
    newName: polygonName.optional().describe("Rename; layers that use it follow"),
    points: points.optional(),
    path: pathData.optional(),
    fillRule: fillRule.optional(),
  })
  .refine((o) => o.points === undefined || o.path === undefined, EITHER)
  .refine(needsOne(["newName", "points", "path", "fillRule"]), `${NOTHING} newName, points, path, fillRule`);
export const removePolygonSchema = z.strictObject({ op: z.literal("removePolygon"), name });
const guidePath = z.string().max(PRESET_LIMITS.guidePathLength, `is too long (the limit is ${PRESET_LIMITS.guidePathLength} characters)`);
export const addGuideSchema = z.strictObject({
  op: z.literal("addGuide"),
  name: name.describe("Gives formulas name_d (distance, negative inside a closed path), name_t (0 to 1 along), name_a (direction)"),
  path: guidePath.describe("SVG path data, picture coordinates 0 to 1, y down; Z closes"),
});
export const setGuideSchema = z
  .strictObject({ op: z.literal("setGuide"), name, newName: name.optional().describe("Rename; uses in formulas follow"), path: guidePath.optional() })
  .refine(needsOne(["newName", "path"]), `${NOTHING} newName, path`);
export const removeGuideSchema = z.strictObject({ op: z.literal("removeGuide"), name });
export const setGridSchema = z
  .strictObject({
    op: z.literal("setGrid"),
    kind: z.enum(["square", "hex-flat", "hex-pointy"]).optional(),
    cols: side.optional(),
    rows: side.optional(),
  })
  .refine(needsOne(["kind", "cols", "rows"]), `${NOTHING} kind, cols, rows`);
export const setSeedSchema = z.strictObject({
  op: z.literal("setSeed"),
  seed: z.number().int().min(L.minSeed).max(L.maxSeed),
});
export const setBackgroundSchema = z
  .strictObject({
    op: z.literal("setBackground"),
    hue: z.number().optional(),
    saturation: z.number().optional(),
    lightness: z.number().optional(),
  })
  .refine(needsOne(["hue", "saturation", "lightness"]), `${NOTHING} hue, saturation, lightness`);

export const editSchema = z.discriminatedUnion(
  "op",
  [
    setFormulaSchema, setShapeSchema, setLayerNameSchema, setLayerHiddenSchema, addLayerSchema, removeLayerSchema, moveLayerSchema, addSliderSchema,
    setSliderSchema, removeSliderSchema, addEquationSchema, setEquationSchema, removeEquationSchema, addPolygonSchema, setPolygonSchema, removePolygonSchema, addGuideSchema, setGuideSchema, removeGuideSchema, setGridSchema, setSeedSchema, setBackgroundSchema,
  ],
  { error: (issue) => `unknown or missing "op" (${JSON.stringify(issue.input === undefined ? null : (issue.input as { op?: unknown })?.op ?? null)}); the valid ops are ${EDIT_OPS.join(", ")}` },
);
export type Edit = z.infer<typeof editSchema>;

export const applyEditsParamsSchema = z.strictObject({
  edits: z.array(editSchema).min(1).max(L.maxEditsPerBatch),
  baseRevision: z.number().int().min(0).optional(),
});
export type ApplyEditsParams = z.infer<typeof applyEditsParamsSchema>;
