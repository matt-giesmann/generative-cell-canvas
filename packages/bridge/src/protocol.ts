import { z } from "zod";
import { BRIDGE_LIMITS as L } from "./limits";
import { applyEditsParamsSchema } from "./edits";

export const PROTOCOL_VERSION = 1;
export const BRIDGE_PATH = "/gcc-bridge";
export const METHODS = ["get_state", "screenshot", "set_preset", "apply_edits"] as const;
export type Method = (typeof METHODS)[number];
export const MUTATING: ReadonlySet<Method> = new Set<Method>(["set_preset", "apply_edits"]);

export const ERROR_CODES = [
  "no_tab", "busy", "timeout", "paused", "stale_revision", "invalid_edit", "invalid_preset",
  "formula_error", "too_large", "rate_limited", "unknown_method", "bad_request", "export_failed", "internal",
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];
export const CLOSE_CODES = {
  normal: 1000, goingAway: 1001, protocol: 4400, badToken: 4401, helloTimeout: 4408, anotherTab: 4409, renewed: 4410, tooMany: 4429,
} as const;

export const helloSchema = z.strictObject({
  type: z.literal("hello"),
  protocol: z.number().int(),
  token: z.string().min(1).max(200),
  client: z.strictObject({ app: z.literal("gcc-web"), version: z.string().max(40) }),
});
export const welcomeSchema = z.strictObject({
  type: z.literal("welcome"),
  protocol: z.literal(PROTOCOL_VERSION),
  server: z.strictObject({ name: z.string(), version: z.string() }),
  limits: z.strictObject({ screenshotMaxWidth: z.number(), screenshotMaxBytes: z.number(), maxPresetChars: z.number() }),
});
export const requestSchema = z.strictObject({ type: z.literal("request"), id: z.string().max(20), method: z.string(), params: z.unknown() });
export const errorBodySchema = z.strictObject({
  code: z.enum(ERROR_CODES),
  message: z.string().max(4000),
  data: z.strictObject({ currentRevision: z.number().int().optional(), retryAfterMs: z.number().optional() }).optional(),
});
export const responseSchema = z.union([
  z.strictObject({ type: z.literal("response"), id: z.string(), ok: z.literal(true), result: z.unknown() }),
  z.strictObject({ type: z.literal("response"), id: z.string(), ok: z.literal(false), error: errorBodySchema }),
]);
export const eventSchema = z.strictObject({ type: z.literal("event"), name: z.literal("paused"), paused: z.boolean() });

export const frameInfoSchema = z.union([
  z.strictObject({ ok: z.literal(true), cols: z.number().int(), rows: z.number().int(), cellLayers: z.number().int(), warnings: z.array(z.string()) }),
  z.strictObject({
    ok: z.literal(false),
    error: z.string(),
    layerIndex: z.number().int().optional(),
    property: z.string().optional(),
    start: z.number().int().optional(),
    end: z.number().int().optional(),
  }),
]);
export const stateResultSchema = z.strictObject({
  revision: z.number().int().min(0),
  paused: z.boolean(),
  name: z.string().nullable(),
  preset: z.record(z.string(), z.unknown()).nullable(),
  presetErrors: z.array(z.string()),
  frame: frameInfoSchema,
  pending: z.boolean(),
  undoAvailable: z.boolean(),
});
export const screenshotParamsSchema = z.strictObject({
  width: z.number().int().min(L.screenshot.minWidth).max(L.screenshot.maxWidth).optional(),
  transparent: z.boolean().optional(),
});
export const screenshotResultSchema = z.strictObject({
  mimeType: z.literal("image/png"),
  data: z.string().max(Math.ceil((L.screenshot.maxBytes * 4) / 3) + 8),
  width: z.number().int(),
  height: z.number().int(),
  bytes: z.number().int().max(L.screenshot.maxBytes),
  revision: z.number().int(),
});
export const setPresetParamsSchema = z.strictObject({
  preset: z.record(z.string(), z.unknown()),
  baseRevision: z.number().int().min(0).optional(),
});
export const setPresetResultSchema = z.strictObject({ revision: z.number().int(), warnings: z.array(z.string()), frame: frameInfoSchema });
export const applyEditsResultSchema = z.strictObject({
  revision: z.number().int(),
  applied: z.number().int().min(0),
  warnings: z.array(z.string()),
  frame: frameInfoSchema,
});

/** Per method: params and result schemas, so both sides validate with the same objects. */
export const PARAMS: Record<Method, z.ZodType> = {
  get_state: z.strictObject({}),
  screenshot: screenshotParamsSchema,
  set_preset: setPresetParamsSchema,
  apply_edits: applyEditsParamsSchema,
};
export const RESULTS: Record<Method, z.ZodType> = {
  get_state: stateResultSchema,
  screenshot: screenshotResultSchema,
  set_preset: setPresetResultSchema,
  apply_edits: applyEditsResultSchema,
};

export type Hello = z.infer<typeof helloSchema>;
export type Welcome = z.infer<typeof welcomeSchema>;
export type BridgeRequest = z.infer<typeof requestSchema>;
export type BridgeResponse = z.infer<typeof responseSchema>;
export type BridgeEvent = z.infer<typeof eventSchema>;
export type ErrorBody = z.infer<typeof errorBodySchema>;
export type FrameInfo = z.infer<typeof frameInfoSchema>;
export type StateResult = z.infer<typeof stateResultSchema>;
export type ScreenshotParams = z.infer<typeof screenshotParamsSchema>;
export type ScreenshotResult = z.infer<typeof screenshotResultSchema>;
export type SetPresetParams = z.infer<typeof setPresetParamsSchema>;
export type SetPresetResult = z.infer<typeof setPresetResultSchema>;
export type ApplyEditsResult = z.infer<typeof applyEditsResultSchema>;
export type BridgeReply<T> = { ok: true; result: T } | { ok: false; error: ErrorBody };
