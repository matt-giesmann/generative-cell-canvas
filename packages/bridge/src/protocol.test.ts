import { describe, expect, it } from "vitest";
import {
  BRIDGE_PATH,
  CLOSE_CODES,
  ERROR_CODES,
  METHODS,
  MUTATING,
  PARAMS,
  PROTOCOL_VERSION,
  RESULTS,
  eventSchema,
  helloSchema,
  requestSchema,
  responseSchema,
  screenshotParamsSchema,
  screenshotResultSchema,
  setPresetParamsSchema,
  stateResultSchema,
  welcomeSchema,
} from "./protocol";

const hello = { type: "hello", protocol: 1, token: "t", client: { app: "gcc-web", version: "0.0.0" } };
const frameOk = { ok: true, cols: 4, rows: 3, cellLayers: 12, warnings: [] };
const state = { revision: 0, paused: false, name: null, preset: null, presetErrors: ["x"], frame: frameOk, pending: false, undoAvailable: false };

describe("constants", () => {
  it("pins version, path, methods, mutating set, codes", () => {
    expect(PROTOCOL_VERSION).toBe(1);
    expect(BRIDGE_PATH).toBe("/gcc-bridge");
    expect([...METHODS]).toEqual(["get_state", "screenshot", "set_preset", "apply_edits"]);
    expect([...MUTATING]).toEqual(["set_preset", "apply_edits"]);
    expect([...ERROR_CODES]).toEqual([
      "no_tab", "busy", "timeout", "paused", "stale_revision", "invalid_edit", "invalid_preset",
      "formula_error", "too_large", "rate_limited", "unknown_method", "bad_request", "export_failed", "internal",
    ]);
    expect(CLOSE_CODES).toEqual({ normal: 1000, goingAway: 1001, protocol: 4400, badToken: 4401, helloTimeout: 4408, anotherTab: 4409, renewed: 4410, tooMany: 4429 });
  });

  it("has params and result schemas for every method", () => {
    for (const m of METHODS) {
      expect(PARAMS[m]).toBeDefined();
      expect(RESULTS[m]).toBeDefined();
    }
  });
});

describe("hello", () => {
  it("accepts a valid hello, also with another protocol number (the server decides)", () => {
    expect(helloSchema.safeParse(hello).success).toBe(true);
    expect(helloSchema.safeParse({ ...hello, protocol: 2 }).success).toBe(true);
  });
  it("rejects extra fields, missing token, wrong app", () => {
    expect(helloSchema.safeParse({ ...hello, extra: 1 }).success).toBe(false);
    expect(helloSchema.safeParse({ ...hello, token: undefined }).success).toBe(false);
    expect(helloSchema.safeParse({ ...hello, client: { app: "other", version: "1" } }).success).toBe(false);
    expect(helloSchema.safeParse({ ...hello, client: { app: "gcc-web", version: "1", x: 1 } }).success).toBe(false);
    expect(helloSchema.safeParse({ ...hello, token: "x".repeat(201) }).success).toBe(false);
  });
});

describe("welcome, request, event", () => {
  it("parses a welcome and only protocol 1", () => {
    const w = { type: "welcome", protocol: 1, server: { name: "n", version: "v" }, limits: { screenshotMaxWidth: 1600, screenshotMaxBytes: 2_000_000, maxPresetChars: 1_000_000 } };
    expect(welcomeSchema.safeParse(w).success).toBe(true);
    expect(welcomeSchema.safeParse({ ...w, protocol: 2 }).success).toBe(false);
  });
  it("parses a request and rejects unknown fields and long ids", () => {
    expect(requestSchema.safeParse({ type: "request", id: "r1", method: "get_state", params: {} }).success).toBe(true);
    expect(requestSchema.safeParse({ type: "request", id: "r1", method: "get_state", params: {}, x: 1 }).success).toBe(false);
    expect(requestSchema.safeParse({ type: "request", id: "r".repeat(21), method: "get_state", params: {} }).success).toBe(false);
  });
  it("parses the paused event only", () => {
    expect(eventSchema.safeParse({ type: "event", name: "paused", paused: true }).success).toBe(true);
    expect(eventSchema.safeParse({ type: "event", name: "other", paused: true }).success).toBe(false);
    expect(eventSchema.safeParse({ type: "event", name: "paused", paused: "yes" }).success).toBe(false);
  });
});

describe("response", () => {
  it("is a union of ok and error", () => {
    expect(responseSchema.safeParse({ type: "response", id: "r1", ok: true, result: { a: 1 } }).success).toBe(true);
    expect(responseSchema.safeParse({ type: "response", id: "r1", ok: false, error: { code: "busy", message: "m" } }).success).toBe(true);
    expect(responseSchema.safeParse({ type: "response", id: "r1", ok: false, error: { code: "stale_revision", message: "m", data: { currentRevision: 3 } } }).success).toBe(true);
  });
  it("rejects an unknown code, a mixed shape and extra fields", () => {
    expect(responseSchema.safeParse({ type: "response", id: "r1", ok: false, error: { code: "nope", message: "m" } }).success).toBe(false);
    expect(responseSchema.safeParse({ type: "response", id: "r1", ok: true, error: { code: "busy", message: "m" } }).success).toBe(false);
    expect(responseSchema.safeParse({ type: "response", id: "r1", ok: false, result: 1 }).success).toBe(false);
    expect(responseSchema.safeParse({ type: "response", id: "r1", ok: false, error: { code: "busy", message: "m", extra: 1 } }).success).toBe(false);
  });
});

describe("method schemas", () => {
  it("get_state params are empty, result is the state", () => {
    expect(PARAMS.get_state.safeParse({}).success).toBe(true);
    expect(PARAMS.get_state.safeParse({ a: 1 }).success).toBe(false);
    expect(stateResultSchema.safeParse(state).success).toBe(true);
    expect(stateResultSchema.safeParse({ ...state, revision: -1 }).success).toBe(false);
    const err = { ok: false, error: "boom", layerIndex: 0, property: "size", start: 1, end: 3 };
    expect(stateResultSchema.safeParse({ ...state, frame: err }).success).toBe(true);
    expect(stateResultSchema.safeParse({ ...state, frame: { ok: false } }).success).toBe(false);
  });

  it("screenshot params and result honour the limits", () => {
    expect(screenshotParamsSchema.safeParse({}).success).toBe(true);
    expect(screenshotParamsSchema.safeParse({ width: 16, transparent: true }).success).toBe(true);
    expect(screenshotParamsSchema.safeParse({ width: 15 }).success).toBe(false);
    expect(screenshotParamsSchema.safeParse({ width: 1601 }).success).toBe(false);
    expect(screenshotParamsSchema.safeParse({ width: 100.5 }).success).toBe(false);
    const res = { mimeType: "image/png", data: "AAAA", width: 10, height: 10, bytes: 3, revision: 1 };
    expect(screenshotResultSchema.safeParse(res).success).toBe(true);
    expect(screenshotResultSchema.safeParse({ ...res, bytes: 2_000_001 }).success).toBe(false);
    expect(screenshotResultSchema.safeParse({ ...res, data: "A".repeat(3_000_000) }).success).toBe(false);
    expect(screenshotResultSchema.safeParse({ ...res, mimeType: "image/jpeg" }).success).toBe(false);
  });

  it("set_preset params and result", () => {
    expect(setPresetParamsSchema.safeParse({ preset: { a: 1 } }).success).toBe(true);
    expect(setPresetParamsSchema.safeParse({ preset: { a: 1 }, baseRevision: 0 }).success).toBe(true);
    expect(setPresetParamsSchema.safeParse({ preset: [] }).success).toBe(false);
    expect(setPresetParamsSchema.safeParse({ preset: {}, baseRevision: -1 }).success).toBe(false);
    expect(RESULTS.set_preset.safeParse({ revision: 2, warnings: [], frame: frameOk }).success).toBe(true);
    expect(RESULTS.set_preset.safeParse({ revision: 2, warnings: [] }).success).toBe(false);
  });
});
