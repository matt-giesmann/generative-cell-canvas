import { z } from "zod";
import { PRESET_LIMITS } from "@gcc/core";
import { BRIDGE_LIMITS as L } from "./limits";

/**
 * The typed edit operations of `apply_edits` (Phase 5c-2). Schemas only: whether a layer index exists, a
 * property name is known or a slider range is valid depends on the scene and is decided in the web app, which
 * applies a batch atomically. `layer` is the 0-based index into `preset.layers`; sliders and equations are addressed by name.
 *
 * This file must not import `protocol.ts` (which imports it).
 */

export const EDIT_OPS = [
  "setFormula", "setShape", "setLayerName", "addLayer", "removeLayer", "moveLayer",
  "addSlider", "setSlider", "removeSlider", "addEquation", "setEquation", "removeEquation", "setGrid", "setSeed", "setBackground",
] as const;
export type EditOp = (typeof EDIT_OPS)[number];

const NAME_MAX = 64;
const layerIndex = z.number().int().min(0);
const name = z.string().min(1).max(NAME_MAX);
const text = z.string().max(PRESET_LIMITS.formulaLength, `is too long (the limit is ${PRESET_LIMITS.formulaLength} characters)`);
const layerName = z.string().max(PRESET_LIMITS.layerNameLength, `is too long (the limit is ${PRESET_LIMITS.layerNameLength} characters)`);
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
export const setShapeSchema = z.strictObject({ op: z.literal("setShape"), layer: layerIndex, shape: name });
export const setLayerNameSchema = z.strictObject({
  op: z.literal("setLayerName"),
  layer: layerIndex,
  name: layerName.describe('Layer name shown in the app and saved in the preset; "" clears it'),
});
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
    setFormulaSchema, setShapeSchema, setLayerNameSchema, addLayerSchema, removeLayerSchema, moveLayerSchema, addSliderSchema,
    setSliderSchema, removeSliderSchema, addEquationSchema, setEquationSchema, removeEquationSchema, setGridSchema, setSeedSchema, setBackgroundSchema,
  ],
  { error: (issue) => `unknown or missing "op" (${JSON.stringify(issue.input === undefined ? null : (issue.input as { op?: unknown })?.op ?? null)}); the valid ops are ${EDIT_OPS.join(", ")}` },
);
export type Edit = z.infer<typeof editSchema>;

export const applyEditsParamsSchema = z.strictObject({
  edits: z.array(editSchema).min(1).max(L.maxEditsPerBatch),
  baseRevision: z.number().int().min(0).optional(),
});
export type ApplyEditsParams = z.infer<typeof applyEditsParamsSchema>;
