import { z } from "zod";
import { checkDimensions, MAX_CELLS } from "../grid/dims";
import { checkEquationName, checkGuideName, checkSliders, PipelineError, PROPERTY_DEFAULTS } from "../pipeline";
import { guideVariableNames } from "../formula/names";
import { GUIDE_LIMITS, parseGuidePath } from "../guides";
import { pathToPoints } from "../path";
import { getShape, listShapes } from "../registry/shapes";
import type { Background, FillRule } from "../scene";

/** The only preset version this build writes and reads without migrating. */
export const PRESET_VERSION = 1 as const;

/** Upper bounds that keep a hand-edited or generated file from being absurd. */
export const PRESET_LIMITS = Object.freeze({ nameLength: 80, layers: 32, sliders: 32, equations: 32, formulaLength: 2000, layerNameLength: 40, polygons: 16, polygonPoints: 256, polygonNameLength: 40, polygonCoordinate: 4, guides: GUIDE_LIMITS.count, guidePathLength: GUIDE_LIMITS.length, cellLayers: 1_500_000 });

export type PresetGridKind = "square" | "hex-flat" | "hex-pointy";
const GRID_KINDS = ["square", "hex-flat", "hex-pointy"] as const;

export interface PresetLayer {
  shape: string;
  /** Optional display name (1 to `PRESET_LIMITS.layerNameLength` characters). Ignored by rendering. */
  name?: string;
  /** For shape "custom": the name of one of the preset's polygons. Not allowed for other shapes. */
  polygon?: string;
  /** True to skip the layer when drawing (it is still validated). Saved only when true. */
  hidden?: boolean;
  /** Property name to formula text. Missing or blank means the property default. */
  formulas: Record<string, string>;
}

export interface PresetEquation {
  name: string;
  formula: string;
}

/**
 * A custom shape: EITHER `points` (about -1..1 around the cell centre, y down, at most `PRESET_LIMITS.polygonPoints`)
 * OR `path` (SVG path data, a single outline; flattened and fitted to the unit box when the scene is built).
 */
export interface PresetPolygon {
  name: string;
  points?: [number, number][];
  path?: string;
  /** Default "nonzero". */
  fillRule?: FillRule;
}

/** A named curve in the picture (SVG path data in picture coordinates, 0 to 1 across, y down) that formulas measure against through `<name>_d`, `<name>_t` and `<name>_a`. */
export interface PresetGuide {
  name: string;
  path: string;
}

export interface PresetSlider {
  name: string;
  value: number;
  min: number;
  max: number;
  step: number;
}

/** A complete, shareable scene: everything needed to reproduce an image. */
export interface Preset {
  version: typeof PRESET_VERSION;
  name?: string;
  grid: { kind: PresetGridKind; cols: number; rows: number };
  seed: number;
  background: Background;
  layers: PresetLayer[];
  sliders: PresetSlider[];
  /** Optional named shared formulas (at most `PRESET_LIMITS.equations`). Absent in presets written before they existed. */
  equations?: PresetEquation[];
  /** Optional polygons for `custom` layers (at most `PRESET_LIMITS.polygons`). Absent in presets written before they existed. */
  polygons?: PresetPolygon[];
  /** Optional guide paths (at most `PRESET_LIMITS.guides`). Absent in presets written before they existed. */
  guides?: PresetGuide[];
}

export type ParsePresetResult = { ok: true; preset: Preset } | { ok: false; errors: string[] };

const num = z.number("must be a number");
const dim = z.number("must be a number").int("must be a whole number").min(1, "must be at least 1");

const gridSchema = z
  .strictObject({
    kind: z.enum(GRID_KINDS, 'must be "square", "hex-flat" or "hex-pointy"'),
    cols: dim,
    rows: dim,
  })
  .superRefine((g, ctx) => {
    if (!Number.isInteger(g.cols) || !Number.isInteger(g.rows) || g.cols < 1 || g.rows < 1) return; // already reported by the field checks
    try {
      checkDimensions(g.cols, g.rows);
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
      ctx.addIssue({ code: "custom", path: ["cols"], message: err.message });
    }
  });

/**
 * Checked by hand rather than with z.record: a record drops a `__proto__` key without a word, and every key
 * here must be a known property name anyway.
 */
const formulasSchema = z.unknown().optional().transform((value, ctx): Record<string, string> => {
  if (value === undefined) return {};
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    ctx.addIssue({ code: "custom", message: "must be an object of property name to formula text" });
    return z.NEVER;
  }
  const out: Record<string, string> = {};
  for (const [name, text] of Object.entries(value)) {
    if (!Object.hasOwn(PROPERTY_DEFAULTS, name)) {
      ctx.addIssue({ code: "custom", path: [name], message: `unknown property '${name}'` });
    } else if (typeof text !== "string") {
      ctx.addIssue({ code: "custom", path: [name], message: "must be text" });
    } else if (text.length > PRESET_LIMITS.formulaLength) {
      ctx.addIssue({ code: "custom", path: [name], message: `is too long (the limit is ${PRESET_LIMITS.formulaLength} characters)` });
    } else {
      out[name] = text;
    }
  }
  return out;
});

const layerSchema = z.strictObject({
  shape: z.string("must be text").refine((s) => getShape(s) !== undefined, {
    error: (issue) => `unknown shape '${String(issue.input)}' (known: ${listShapes().map((s) => s.name).join(", ")})`,
  }),
  name: z
    .string("must be text")
    .trim()
    .min(1, "must not be empty")
    .max(PRESET_LIMITS.layerNameLength, `is too long (the limit is ${PRESET_LIMITS.layerNameLength} characters)`)
    .optional(),
  polygon: z
    .string("must be text")
    .trim()
    .min(1, "must not be empty")
    .max(PRESET_LIMITS.polygonNameLength, `is too long (the limit is ${PRESET_LIMITS.polygonNameLength} characters)`)
    .optional(),
  hidden: z.boolean("must be true or false").optional(),
  formulas: formulasSchema,
});

const sliderSchema = z
  .strictObject({ name: z.string("must be text"), value: num, min: num, max: num, step: num })
  .superRefine((s, ctx) => {
    try {
      checkSliders({ [s.name]: s.value }); // the pipeline's own rules: identifier regex and reserved names
    } catch (err) {
      if (!(err instanceof PipelineError)) throw err;
      ctx.addIssue({ code: "custom", path: ["name"], message: err.message });
    }
    if (!(s.min < s.max)) ctx.addIssue({ code: "custom", path: ["max"], message: "must be greater than min" });
    if (!(s.step > 0)) ctx.addIssue({ code: "custom", path: ["step"], message: "must be greater than 0" });
    if (s.value < s.min || s.value > s.max) ctx.addIssue({ code: "custom", path: ["value"], message: "must be between min and max" });
  });

const equationSchema = z
  .strictObject({
    name: z.string("must be text"),
    formula: z.string("must be text").max(PRESET_LIMITS.formulaLength, `is too long (the limit is ${PRESET_LIMITS.formulaLength} characters)`),
  })
  .superRefine((eq, ctx) => {
    try {
      checkEquationName(eq.name); // the pipeline's own rules: identifier regex and reserved names
    } catch (err) {
      if (!(err instanceof PipelineError)) throw err;
      ctx.addIssue({ code: "custom", path: ["name"], message: err.message });
    }
  });

const guideSchema = z
  .strictObject({
    name: z.string("must be text"),
    path: z.string("must be text").max(PRESET_LIMITS.guidePathLength, `is too long (the limit is ${PRESET_LIMITS.guidePathLength} characters)`),
  })
  .superRefine((g, ctx) => {
    try {
      checkGuideName(g.name); // the pipeline's own rules: identifier regex and reserved names
    } catch (err) {
      if (!(err instanceof PipelineError)) throw err;
      ctx.addIssue({ code: "custom", path: ["name"], message: err.message });
    }
    if (g.path.length <= PRESET_LIMITS.guidePathLength) {
      const r = parseGuidePath(g.path);
      if (!r.ok) ctx.addIssue({ code: "custom", path: ["path"], message: r.message });
    }
  });

const coordinate = z
  .number("must be a number")
  .min(-PRESET_LIMITS.polygonCoordinate, `must be between -${PRESET_LIMITS.polygonCoordinate} and ${PRESET_LIMITS.polygonCoordinate}`)
  .max(PRESET_LIMITS.polygonCoordinate, `must be between -${PRESET_LIMITS.polygonCoordinate} and ${PRESET_LIMITS.polygonCoordinate}`);

const polygonSchema = z.strictObject({
  name: z
    .string("must be text")
    .trim()
    .min(1, "must not be empty")
    .max(PRESET_LIMITS.polygonNameLength, `is too long (the limit is ${PRESET_LIMITS.polygonNameLength} characters)`),
  points: z
    .array(z.tuple([coordinate, coordinate], "must be a point [x, y]"), "must be a list of [x, y] points")
    .min(3, "must have at least 3 points")
    .max(PRESET_LIMITS.polygonPoints, `must have at most ${PRESET_LIMITS.polygonPoints} points`)
    .optional(),
  path: z.string("must be text").optional(),
  fillRule: z.enum(["nonzero", "evenodd"], 'must be "nonzero" or "evenodd"').optional(),
}).superRefine((poly, ctx) => {
  if (poly.points !== undefined && poly.path !== undefined) ctx.addIssue({ code: "custom", message: "give either points or a path, not both" });
  else if (poly.points === undefined && poly.path === undefined) ctx.addIssue({ code: "custom", message: "give points or a path" });
  else if (poly.path !== undefined) {
    const r = pathToPoints(poly.path, PRESET_LIMITS.polygonPoints);
    if (!r.ok) ctx.addIssue({ code: "custom", path: ["path"], message: r.message });
  }
});

const presetSchema = z
  .strictObject({
    version: z.literal(PRESET_VERSION),
    name: z
      .string("must be text")
      .trim()
      .min(1, "must not be empty")
      .max(PRESET_LIMITS.nameLength, `is too long (the limit is ${PRESET_LIMITS.nameLength} characters)`)
      .optional(),
    grid: gridSchema,
    seed: num,
    background: z.strictObject({ hue: num, saturation: num, lightness: num }),
    layers: z.array(layerSchema, "must be a list").max(PRESET_LIMITS.layers, `must have at most ${PRESET_LIMITS.layers} layers`),
    sliders: z.array(sliderSchema, "must be a list").max(PRESET_LIMITS.sliders, `must have at most ${PRESET_LIMITS.sliders} sliders`),
    equations: z
      .array(equationSchema, "must be a list")
      .max(PRESET_LIMITS.equations, `must have at most ${PRESET_LIMITS.equations} equations`)
      .optional(),
    polygons: z
      .array(polygonSchema, "must be a list")
      .max(PRESET_LIMITS.polygons, `must have at most ${PRESET_LIMITS.polygons} polygons`)
      .optional(),
    guides: z
      .array(guideSchema, "must be a list")
      .max(PRESET_LIMITS.guides, `must have at most ${PRESET_LIMITS.guides} guides`)
      .optional(),
  })
  .superRefine((p, ctx) => {
    const cells = p.grid.cols * p.grid.rows;
    if (cells <= MAX_CELLS && cells * p.layers.length > PRESET_LIMITS.cellLayers) {
      ctx.addIssue({
        code: "custom",
        path: ["layers"],
        message: `Too much work: ${cells} cells x ${p.layers.length} layers; limit is ${PRESET_LIMITS.cellLayers} cell-layers`,
      });
    }
    const seen = new Set<string>();
    p.sliders.forEach((s, i) => {
      if (seen.has(s.name)) ctx.addIssue({ code: "custom", path: ["sliders", i, "name"], message: `duplicate slider name '${s.name}'` });
      seen.add(s.name);
    });
    const equationNames = new Set<string>();
    (p.equations ?? []).forEach((eq, i) => {
      if (equationNames.has(eq.name)) ctx.addIssue({ code: "custom", path: ["equations", i, "name"], message: `duplicate equation name '${eq.name}'` });
      else if (seen.has(eq.name)) ctx.addIssue({ code: "custom", path: ["equations", i, "name"], message: `equation name '${eq.name}' is already used by a slider` });
      equationNames.add(eq.name);
    });
    const guideNames = new Set<string>();
    const generated = new Map<string, string>();
    (p.guides ?? []).forEach((g, i) => {
      if (guideNames.has(g.name)) ctx.addIssue({ code: "custom", path: ["guides", i, "name"], message: `duplicate guide name '${g.name}'` });
      else if (seen.has(g.name)) ctx.addIssue({ code: "custom", path: ["guides", i, "name"], message: `guide name '${g.name}' is already used by a slider` });
      else if (equationNames.has(g.name)) ctx.addIssue({ code: "custom", path: ["guides", i, "name"], message: `guide name '${g.name}' is already used by an equation` });
      guideNames.add(g.name);
      for (const v of guideVariableNames(g.name)) generated.set(v, g.name);
    });
    p.sliders.forEach((s, i) => {
      const owner = generated.get(s.name);
      if (owner !== undefined) ctx.addIssue({ code: "custom", path: ["sliders", i, "name"], message: `slider name '${s.name}' is already used by guide '${owner}' (it supplies ${guideVariableNames(owner).join(", ")})` });
    });
    (p.equations ?? []).forEach((eq, i) => {
      const owner = generated.get(eq.name);
      if (owner !== undefined) ctx.addIssue({ code: "custom", path: ["equations", i, "name"], message: `equation name '${eq.name}' is already used by guide '${owner}' (it supplies ${guideVariableNames(owner).join(", ")})` });
    });
    const polygonNames = new Set<string>();
    (p.polygons ?? []).forEach((poly, i) => {
      if (polygonNames.has(poly.name)) ctx.addIssue({ code: "custom", path: ["polygons", i, "name"], message: `duplicate polygon name '${poly.name}'` });
      polygonNames.add(poly.name);
    });
    p.layers.forEach((l, i) => {
      if (l.shape === "custom") {
        if (l.polygon === undefined) ctx.addIssue({ code: "custom", path: ["layers", i, "polygon"], message: "required when the shape is 'custom'" });
        else if (!polygonNames.has(l.polygon)) ctx.addIssue({ code: "custom", path: ["layers", i, "polygon"], message: `unknown polygon '${l.polygon}'` });
      } else if (l.polygon !== undefined) {
        ctx.addIssue({ code: "custom", path: ["layers", i, "polygon"], message: "only applies to the 'custom' shape" });
      }
    });
  });

// Compile-time check that what the schema produces is the public Preset type.
const outputIsPreset = (p: z.output<typeof presetSchema>): Preset => p;
void outputIsPreset;

export type Migration = (data: Record<string, unknown>) => Record<string, unknown>;

/** Upgrade steps, keyed by the version they upgrade FROM (the step for version N produces version N + 1). Empty while only version 1 exists. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

/**
 * Check the version of a raw preset and run the upgrade steps up to `target`.
 * Rejects a missing, malformed or newer version with a message that says what to do.
 */
export function migratePreset(
  input: unknown,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  target: number = PRESET_VERSION,
): { ok: true; data: Record<string, unknown> } | { ok: false; errors: string[] } {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: ["Preset must be a JSON object"] };
  }
  let data = input as Record<string, unknown>;
  let version = data.version;
  if (version === undefined) return { ok: false, errors: ["Missing 'version' (this app writes version 1)"] };
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { ok: false, errors: ["'version' must be a whole number from 1"] };
  }
  if (version > target) {
    return {
      ok: false,
      errors: [`This preset has version ${version}, but this app only understands versions up to ${target}. Update the app to open it.`],
    };
  }
  while (version < target) {
    const step = migrations[version];
    if (!step) return { ok: false, errors: [`Cannot upgrade a version ${version} preset: no migration to version ${version + 1}`] };
    version += 1;
    data = { ...step(data), version };
  }
  return { ok: true, data };
}

function formatPath(path: readonly PropertyKey[]): string {
  let out = "";
  for (const segment of path) {
    if (typeof segment === "number") out += `[${segment}]`;
    else out += out === "" ? String(segment) : `.${String(segment)}`;
  }
  return out;
}

const MAX_REPORTED = 20;

/**
 * Validate unknown data (usually `JSON.parse` output) as a preset. Never throws: problems come back as
 * readable messages that start with the path of the field, for example `sliders[1].name: Invalid slider name 'a b'`.
 */
export function parsePreset(input: unknown): ParsePresetResult {
  const migrated = migratePreset(input);
  if (!migrated.ok) return migrated;
  const parsed = presetSchema.safeParse(migrated.data);
  if (parsed.success) return { ok: true, preset: parsed.data };
  const lines = parsed.error.issues.map((issue) => {
    const path = formatPath(issue.path);
    return path === "" ? issue.message : `${path}: ${issue.message}`;
  });
  const errors = lines.slice(0, MAX_REPORTED);
  if (lines.length > MAX_REPORTED) errors.push(`...and ${lines.length - MAX_REPORTED} more problems`);
  return { ok: false, errors };
}

/** The preset as pretty JSON with a fixed key order and a trailing newline: stable for diffs and files. */
export function serializePreset(preset: Preset): string {
  const ordered = {
    version: preset.version,
    ...(preset.name !== undefined ? { name: preset.name } : {}),
    grid: { kind: preset.grid.kind, cols: preset.grid.cols, rows: preset.grid.rows },
    seed: preset.seed,
    background: {
      hue: preset.background.hue,
      saturation: preset.background.saturation,
      lightness: preset.background.lightness,
    },
    layers: preset.layers.map((l) => ({ shape: l.shape, ...(l.polygon !== undefined ? { polygon: l.polygon } : {}), ...(l.name !== undefined ? { name: l.name } : {}), ...(l.hidden === true ? { hidden: true } : {}), formulas: { ...l.formulas } })),
    sliders: preset.sliders.map((s) => ({ name: s.name, value: s.value, min: s.min, max: s.max, step: s.step })),
    ...(preset.equations && preset.equations.length > 0
      ? { equations: preset.equations.map((e) => ({ name: e.name, formula: e.formula })) }
      : {}),
    ...(preset.polygons && preset.polygons.length > 0
      ? {
          polygons: preset.polygons.map((poly) => ({
            name: poly.name,
            ...(poly.path !== undefined ? { path: poly.path } : { points: (poly.points ?? []).map(([x, y]) => [x, y]) }),
            ...(poly.fillRule === "evenodd" ? { fillRule: poly.fillRule } : {}),
          })),
        }
      : {}),
    ...(preset.guides && preset.guides.length > 0 ? { guides: preset.guides.map((g) => ({ name: g.name, path: g.path })) } : {}),
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}
