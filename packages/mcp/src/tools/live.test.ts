import { applyEditsParamsSchema, describeEditOp, BRIDGE_LIMITS, ERROR_CODES, type BridgeReply, type ErrorBody, type Method } from "@gcc/bridge";
import { MAX_SEED, MIN_SEED, renderPresetToPng } from "@gcc/node";
import { makePreset } from "@gcc/node/testing";
import { describe, expect, it } from "vitest";
import { LiveDisabledError, type BridgeLike, type BridgeStatus, type LinkInfo } from "../bridge/live";
import { MCP_DEFAULT_WIDTH, MCP_MAX_PNG_BYTES, MCP_MAX_PRESET_CHARS, MCP_MAX_WIDTH } from "../limits";
import { describeBridgeError, handleConnectLink, handleLiveApplyEdits, handleLiveScreenshot, handleLiveSetPreset, handleLiveState, NO_TAB_TEXT } from "./live";

class FakeBridge implements BridgeLike {
  started: Array<{ renew?: boolean } | undefined> = [];
  requests: Array<{ method: Method; params: unknown }> = [];
  disabled = false;
  state: BridgeStatus = { enabled: true, listening: true, connected: true, paused: false, port: 5555 };
  reply: BridgeReply<unknown> | (() => BridgeReply<unknown>) = noTab();
  status(): BridgeStatus {
    return this.state;
  }
  async ensureStarted(opts?: { renew?: boolean }): Promise<LinkInfo> {
    this.started.push(opts);
    if (this.disabled) throw new LiveDisabledError();
    return { link: "http://localhost:5173/#bridge=5555&token=TOKEN_TOKEN_TOKEN_1234567890", port: 5555, webUrl: "http://localhost:5173/" };
  }
  async request(method: Method, params: unknown): Promise<BridgeReply<unknown>> {
    this.requests.push({ method, params });
    return typeof this.reply === "function" ? this.reply() : this.reply;
  }
}

function noTab(): BridgeReply<unknown> {
  return { ok: false, error: { code: "no_tab", message: "no tab" } };
}
const fail = (code: ErrorBody["code"], message = "m", data?: ErrorBody["data"]): BridgeReply<unknown> => ({ ok: false, error: { code, message, ...(data ? { data } : {}) } });
const ok = (result: unknown): BridgeReply<unknown> => ({ ok: true, result });
const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");

const okFrame = { ok: true as const, cols: 2, rows: 2, cellLayers: 4, warnings: [] as string[] };
const stateReply = (over: Record<string, unknown> = {}) => ({
  revision: 7, paused: false, name: "Mine", preset: { version: 1, name: "Mine" }, presetErrors: [] as string[], frame: okFrame, pending: false, undoAvailable: false, ...over,
});

async function realPng(width = 64) {
  const r = await renderPresetToPng(makePreset({}), { width });
  if (!r.ok) throw new Error("render failed");
  return { mimeType: "image/png" as const, data: Buffer.from(r.data).toString("base64"), width: r.width, height: r.height, bytes: r.data.length, revision: 3 };
}

describe("handleConnectLink", () => {
  it("starts the bridge, returns the link and what to tell the user, and the status", async () => {
    const b = new FakeBridge();
    b.state = { enabled: true, listening: true, connected: false, paused: false, port: 5555 };
    const r = await handleConnectLink({}, { bridge: b });
    expect(b.started).toHaveLength(1);
    expect(r.isError).toBeUndefined();
    expect(text(r)).toContain("http://localhost:5173/#bridge=5555&token=TOKEN_TOKEN_TOKEN_1234567890");
    expect(text(r)).toMatch(/open this link in (their|your) browser, then press Connect in the Agent panel/i);
    expect(text(r)).toMatch(/nothing connects until they do/i);
    expect(text(r)).toMatch(/no tab is connected/i);
    expect(r.structuredContent).toEqual({
      link: "http://localhost:5173/#bridge=5555&token=TOKEN_TOKEN_TOKEN_1234567890", port: 5555, webUrl: "http://localhost:5173/", connected: false, paused: false, listening: true,
    });
  });

  it("says whether a tab is connected and whether it is paused", async () => {
    const b = new FakeBridge();
    b.state = { ...b.state, connected: true, paused: true };
    const r = await handleConnectLink({}, { bridge: b });
    expect(text(r)).toMatch(/a tab is connected/i);
    expect(text(r)).toMatch(/paused/i);
  });

  it("passes renew through and says the old link is dead and the tab was dropped", async () => {
    const b = new FakeBridge();
    const r = await handleConnectLink({ renew: true }, { bridge: b });
    expect(b.started).toEqual([{ renew: true }]);
    expect(text(r)).toMatch(/old link no longer works/i);
    expect(text(r)).toMatch(/disconnected/i);
  });

  it("turns LiveDisabledError into the switched-off error", async () => {
    const b = new FakeBridge();
    b.disabled = true;
    const r = await handleConnectLink({}, { bridge: b });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe("The live link is switched off on this server (started with --no-live).");
  });
});

describe("no tab connected", () => {
  it("live_get_state, live_screenshot and live_set_preset answer with the design sentence", async () => {
    const b = new FakeBridge();
    const results = [await handleLiveState({}, { bridge: b }), await handleLiveScreenshot({}, { bridge: b }), await handleLiveSetPreset({ shipped: "noise-field" }, { bridge: b })];
    for (const r of results) {
      expect(r.isError).toBe(true);
      expect(text(r)).toBe(
        "No browser tab is connected to the agent link. Call live_connect_link, show the link it returns to the user, and ask them to open it in their browser and press Connect in the Agent panel. Then call this tool again."
      );
    }
    expect(NO_TAB_TEXT).toBe(text(results[0]));
  });

  it("says the feature is off when the bridge is disabled", async () => {
    const b = new FakeBridge();
    b.state = { enabled: false, listening: false, connected: false, paused: false };
    for (const r of [await handleLiveState({}, { bridge: b }), await handleLiveScreenshot({}, { bridge: b })]) {
      expect(r.isError).toBe(true);
      expect(text(r)).toBe("The live link is switched off on this server (started with --no-live).");
    }
    expect(b.requests).toEqual([]);
  });
});

describe("handleLiveState", () => {
  it("prints revision, status, the preset JSON and the baseRevision reminder; structuredContent is the reply", async () => {
    const b = new FakeBridge();
    const reply = stateReply();
    b.reply = ok(reply);
    const r = await handleLiveState({}, { bridge: b });
    expect(b.requests).toEqual([{ method: "get_state", params: {} }]);
    expect(r.isError).toBeUndefined();
    const t = text(r);
    expect(t).toContain("revision 7");
    expect(t).toMatch(/not paused|running/i);
    expect(t).toContain(JSON.stringify(reply.preset, null, 2));
    expect(t).toContain("pass revision 7 as baseRevision to live_set_preset");
    expect(r.structuredContent).toEqual(reply);
  });

  it("prints the formula error with both layer numbers and the character range", async () => {
    const b = new FakeBridge();
    b.reply = ok(stateReply({ frame: { ok: false, error: "layer 1: size: unknown name", layerIndex: 0, property: "size", start: 6, end: 10 } }));
    const t = text(await handleLiveState({}, { bridge: b }));
    expect(t).toContain("layer index 0 (layer 1 in the app), property size");
    expect(t).toContain("characters 6-10");
    expect(t).toContain("layer 1: size: unknown name");
  });

  it("with preset null prints the errors, says the user is probably editing, and is not an error", async () => {
    const b = new FakeBridge();
    b.reply = ok(stateReply({ preset: null, presetErrors: ["grid.cols: must be at least 1"] }));
    const r = await handleLiveState({}, { bridge: b });
    expect(r.isError).toBeUndefined();
    expect(text(r)).toContain("grid.cols: must be at least 1");
    expect(text(r)).toMatch(/probably editing/i);
  });

  it("is an error when the preset JSON would be over the size limit", async () => {
    const b = new FakeBridge();
    b.reply = ok(stateReply({ preset: { big: "x".repeat(MCP_MAX_PRESET_CHARS) } }));
    const r = await handleLiveState({}, { bridge: b });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/too large|over/i);
  });
});

describe("handleLiveScreenshot", () => {
  it("returns the image block unchanged then a text line; structuredContent has no data", async () => {
    const b = new FakeBridge();
    const png = await realPng();
    b.reply = ok(png);
    const r = await handleLiveScreenshot({ width: 64, transparent: true }, { bridge: b });
    expect(b.requests).toEqual([{ method: "screenshot", params: { width: 64, transparent: true } }]);
    expect(r.isError).toBeUndefined();
    expect(r.content[0]).toEqual({ type: "image", data: png.data, mimeType: "image/png" });
    expect(r.content[1].type).toBe("text");
    expect(text(r)).toContain(`${png.width} x ${png.height}`);
    expect(text(r)).toContain(`${png.bytes} bytes`);
    expect(text(r)).toContain("revision 3");
    expect(r.structuredContent).toEqual({ width: png.width, height: png.height, bytes: png.bytes, revision: 3 });
    expect(r.structuredContent).not.toHaveProperty("data");
  });

  it("sends no params the caller did not give", async () => {
    const b = new FakeBridge();
    b.reply = ok(await realPng());
    await handleLiveScreenshot({}, { bridge: b });
    expect(b.requests[0].params).toEqual({});
  });

  it("refuses bytes that are not a PNG, a wrong header size, or a wrong byte count", async () => {
    const png = await realPng();
    const cases: Record<string, unknown> = {
      "not a png": { ...png, data: Buffer.from("this is not a png at all, just some text bytes").toString("base64"), bytes: 46 },
      "width differs": { ...png, width: png.width + 1 },
      "height differs": { ...png, height: png.height + 1 },
      "byte count differs": { ...png, bytes: png.bytes + 1 },
    };
    for (const [label, reply] of Object.entries(cases)) {
      const b = new FakeBridge();
      b.reply = ok(reply);
      const r = await handleLiveScreenshot({}, { bridge: b });
      expect(r.isError, label).toBe(true);
      expect(text(r), label).toContain("the tab sent an image that is not a valid PNG");
      expect(r.content.some((c) => c.type === "image"), label).toBe(false);
    }
  });

  it("maps formula_error, too_large and timeout to plain sentences with the remedy", async () => {
    const b = new FakeBridge();
    b.reply = fail("formula_error", "layer 1: size: unknown name");
    expect(text(await handleLiveScreenshot({}, { bridge: b }))).toMatch(/cannot be drawn.*layer 1: size: unknown name.*live_get_state/s);
    expect((text(await handleLiveScreenshot({}, { bridge: b })).match(/cannot be drawn/g) ?? []).length).toBe(1);
    b.reply = fail("too_large", "2,100,000 bytes");
    expect(text(await handleLiveScreenshot({}, { bridge: b }))).toMatch(/too large.*smaller width/is);
    b.reply = fail("timeout", "x");
    expect(text(await handleLiveScreenshot({}, { bridge: b }))).toBe("The tab did not answer in time; the page may be busy or in a background tab. Try again.");
  });
});

describe("handleLiveSetPreset", () => {
  const preset = () => JSON.parse(JSON.stringify(makePreset({ name: "Pushed" }))) as Record<string, unknown>;

  it("sends the parsed preset and baseRevision, and reports the new revision", async () => {
    const b = new FakeBridge();
    b.reply = ok({ revision: 9, warnings: [], frame: okFrame });
    const r = await handleLiveSetPreset({ preset: preset(), baseRevision: 8 }, { bridge: b });
    expect(b.requests).toHaveLength(1);
    expect(b.requests[0].method).toBe("set_preset");
    expect(b.requests[0].params).toMatchObject({ baseRevision: 8, preset: { name: "Pushed" } });
    expect(r.isError).toBeUndefined();
    expect(text(r)).toContain("revision 9");
    expect(r.structuredContent).toMatchObject({ revision: 9, warnings: [] });
  });

  it("accepts JSON text and a shipped name, and omits baseRevision when none is given", async () => {
    const b = new FakeBridge();
    b.reply = ok({ revision: 1, warnings: [], frame: okFrame });
    await handleLiveSetPreset({ preset: JSON.stringify(preset()) }, { bridge: b });
    await handleLiveSetPreset({ shipped: "noise-field" }, { bridge: b });
    expect(b.requests).toHaveLength(2);
    for (const q of b.requests) expect(q.params).not.toHaveProperty("baseRevision");
    expect((b.requests[1].params as { preset: { version: number } }).preset.version).toBe(1);
  });

  it("sends no request when neither or both sources are given, or the preset is invalid", async () => {
    const b = new FakeBridge();
    for (const args of [{}, { shipped: "noise-field", preset: preset() }, { preset: { version: 1, grid: { kind: "square", cols: 0, rows: 1 } } }, { shipped: "nope" }]) {
      const r = await handleLiveSetPreset(args, { bridge: b });
      expect(r.isError, JSON.stringify(args)).toBe(true);
    }
    expect(b.requests).toEqual([]);
  });

  it("maps stale_revision, paused and invalid_preset", async () => {
    const b = new FakeBridge();
    b.reply = fail("stale_revision", "x", { currentRevision: 12 });
    const stale = await handleLiveSetPreset({ shipped: "noise-field", baseRevision: 3 }, { bridge: b });
    expect(stale.isError).toBe(true);
    expect(text(stale)).toMatch(/changed since/i);
    expect(text(stale)).toContain("revision 12");
    b.reply = fail("paused", "x");
    expect(text(await handleLiveSetPreset({ shipped: "noise-field" }, { bridge: b }))).toContain("the user has paused agent control; ask them to press Resume");
    b.reply = fail("invalid_preset", "grid.cols: must be at least 1");
    expect(text(await handleLiveSetPreset({ shipped: "noise-field" }, { bridge: b }))).toContain("grid.cols: must be at least 1");
  });

  it("says 'applied, but' with the formula error when the pushed preset does not draw, and prints warnings", async () => {
    const b = new FakeBridge();
    b.reply = ok({
      revision: 2, warnings: ["The editor shows grids up to 100 x 100, so the grid is drawn at that size."],
      frame: { ok: false, error: "layer 2: hue: unknown name", layerIndex: 1, property: "hue", start: 0, end: 3 },
    });
    const t = text(await handleLiveSetPreset({ shipped: "noise-field" }, { bridge: b }));
    expect(t).toMatch(/applied, but/i);
    expect(t).toContain("layer index 1 (layer 2 in the app)");
    expect(t).toContain("up to 100 x 100");
  });
});

describe("handleLiveApplyEdits", () => {
  const edits = [
    { op: "setFormula", layer: 0, property: "size", formula: "0.4" },
    { op: "setSeed", seed: 7 },
  ];
  const applied = (over: Record<string, unknown> = {}) => ({ revision: 13, applied: 2, warnings: [] as string[], frame: okFrame, ...over });

  it("forwards edits and baseRevision unchanged and reports the count and the new revision", async () => {
    const b = new FakeBridge();
    b.reply = ok(applied());
    const r = await handleLiveApplyEdits({ edits, baseRevision: 12 }, { bridge: b });
    expect(b.requests).toEqual([{ method: "apply_edits", params: { edits, baseRevision: 12 } }]);
    expect(r.isError).toBeUndefined();
    expect(text(r)).toContain("Applied 2 edits. Revision 13.");
    expect(r.structuredContent).toMatchObject({ revision: 13, applied: 2, warnings: [], frame: { ok: true } });
  });

  it("omits baseRevision when none is given, and says 1 edit for one", async () => {
    const b = new FakeBridge();
    b.reply = ok(applied({ applied: 1 }));
    const r = await handleLiveApplyEdits({ edits: [edits[1]] }, { bridge: b });
    expect(b.requests[0].params).toEqual({ edits: [edits[1]] });
    expect(text(r)).toContain("Applied 1 edit. Revision 13.");
  });

  it("prints warnings and tells the agent to chain with the new revision", async () => {
    const b = new FakeBridge();
    b.reply = ok(applied({ warnings: ["Slider k: the value was moved into the new range."] }));
    const t = text(await handleLiveApplyEdits({ edits }, { bridge: b }));
    expect(t).toContain("Slider k: the value was moved into the new range.");
    expect(t).toContain("revision 13 as baseRevision");
  });

  it("a formula error after the edits is a LOUD paragraph but NOT an error (the edits are applied)", async () => {
    const b = new FakeBridge();
    const frame = { ok: false as const, error: "Unexpected end of expression", layerIndex: 0, property: "size", start: 3, end: 8 };
    b.reply = ok(applied({ frame }));
    const r = await handleLiveApplyEdits({ edits }, { bridge: b });
    expect(r.isError).toBeUndefined();
    expect(text(r)).toContain(
      "The scene now has a formula error: layer index 0 (layer 1 in the app), property size: Unexpected end of expression (characters 3-8). The canvas still shows the last good picture; fix the formula with another edit."
    );
    expect(r.structuredContent).toMatchObject({ frame });
  });

  it("does not repeat the location when the engine message already names it", async () => {
    const b = new FakeBridge();
    const frame = { ok: false as const, error: "Unexpected end of expression (at char 5)", layerIndex: 2, property: "size", start: 5, end: 5 };
    b.reply = ok(applied({ frame }));
    const t = text(await handleLiveApplyEdits({ edits }, { bridge: b }));
    expect(t).toContain("property size: Unexpected end of expression (at char 5). The canvas");
    expect(t).not.toContain("characters 5-5");
  });

  it("a formula error without a location is still told", async () => {
    const b = new FakeBridge();
    b.reply = ok(applied({ frame: { ok: false, error: "Columns must be a number" } }));
    expect(text(await handleLiveApplyEdits({ edits }, { bridge: b }))).toContain("The scene now has a formula error: Columns must be a number");
  });

  it.each([
    ["no edits", { edits: [] }],
    ["101 edits", { edits: Array.from({ length: BRIDGE_LIMITS.maxEditsPerBatch + 1 }, () => ({ op: "setSeed", seed: 1 })) }],
    ["an unknown op", { edits: [{ op: "explode" }] }],
    ["an extra field", { edits: [{ op: "setSeed", seed: 1, extra: true }] }],
    ["seed 3000000000", { edits: [{ op: "setSeed", seed: 3000000000 }] }],
    ["cols 10001", { edits: [{ op: "setGrid", cols: 10_001 }] }],
    ["a negative layer", { edits: [{ op: "removeLayer", layer: -1 }] }],
    ["missing edits", {}],
    ["baseRevision -1", { edits, baseRevision: -1 }],
    ["not an object", "oops"],
  ])("refuses %s before anything is sent", async (_name, args) => {
    const b = new FakeBridge();
    const r = await handleLiveApplyEdits(args, { bridge: b });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/^Nothing was sent to the browser/);
    expect(b.requests).toEqual([]);
  });

  it("names the path of the problem in the refusal text", async () => {
    const b = new FakeBridge();
    const t = text(await handleLiveApplyEdits({ edits: [{ op: "setSeed", seed: 1 }, { op: "setGrid", cols: 10_001 }] }, { bridge: b }));
    expect(t).toContain("edits[1].cols");
    expect(t).toContain("at most 10000");
  });

  it("when live is switched off, says so and sends nothing", async () => {
    const b = new FakeBridge();
    b.state = { ...b.state, enabled: false };
    const r = await handleLiveApplyEdits({ edits }, { bridge: b });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("switched off");
    expect(b.requests).toEqual([]);
  });

  it("invalid_edit says nothing was applied and carries the tab's Operation text", async () => {
    const b = new FakeBridge();
    b.reply = fail("invalid_edit", "Operation 2 of 2 (setFormula): layer 5 does not exist; the scene has 3 layers (0 to 2)");
    const r = await handleLiveApplyEdits({ edits }, { bridge: b });
    expect(r.isError).toBe(true);
    expect(text(r)).toBe("Nothing was applied. Operation 2 of 2 (setFormula): layer 5 does not exist; the scene has 3 layers (0 to 2)");
  });

  it("maps stale_revision, paused, rate_limited, busy, timeout and no_tab to their sentences", async () => {
    const b = new FakeBridge();
    const run = async (reply: BridgeReply<unknown>) => {
      b.reply = reply;
      const r = await handleLiveApplyEdits({ edits }, { bridge: b });
      expect(r.isError).toBe(true);
      return text(r);
    };
    expect(await run(fail("stale_revision", "x", { currentRevision: 21 }))).toContain("revision 21 now");
    expect(await run(fail("paused", "x"))).toContain("the user has paused agent control; ask them to press Resume");
    expect(await run(fail("rate_limited", "x", { retryAfterMs: 400 }))).toContain("wait 400 ms");
    expect(await run(fail("busy", "x"))).toMatch(/busy/);
    expect(await run(fail("timeout", "x"))).toContain("did not answer in time");
    expect(await run(fail("no_tab", "x"))).toBe(NO_TAB_TEXT);
  });
});

describe("describeBridgeError", () => {
  it("has a non-empty, distinct sentence for every error code", () => {
    const seen = new Set<string>();
    for (const code of ERROR_CODES) {
      const s = describeBridgeError({ code, message: "DETAIL", data: { currentRevision: 4, retryAfterMs: 250 } });
      expect(s.length, code).toBeGreaterThan(20);
      seen.add(s);
    }
    expect(seen.size).toBe(ERROR_CODES.length);
  });

  it.each([
    ["no_tab", NO_TAB_TEXT],
    ["busy", /busy|another request/i],
    ["timeout", /did not answer in time/],
    ["paused", /ask them to press Resume/],
    ["stale_revision", /revision 4/],
    ["rate_limited", /250 ms/],
    ["unknown_method", /update/i],
  ] as const)("%s", (code, expected) => {
    const s = describeBridgeError({ code, message: "DETAIL", data: { currentRevision: 4, retryAfterMs: 250 } });
    if (typeof expected === "string") expect(s).toBe(expected);
    else expect(s).toMatch(expected);
  });

  it("invalid_edit says nothing was applied", () => {
    expect(describeBridgeError({ code: "invalid_edit", message: "DETAIL" })).toBe("Nothing was applied. DETAIL");
  });

  it.each(["invalid_preset", "invalid_edit", "formula_error", "bad_request", "export_failed", "internal", "too_large"] as const)("%s carries the tab's message", (code) => {
    expect(describeBridgeError({ code, message: "DETAIL" })).toContain("DETAIL");
  });
});

describe("limits tie to the bridge package (drift guards)", () => {
  it("screenshot and preset limits are equal on both sides", () => {
    expect(BRIDGE_LIMITS.screenshot.maxWidth).toBe(MCP_MAX_WIDTH);
    expect(BRIDGE_LIMITS.screenshot.defaultWidth).toBe(MCP_DEFAULT_WIDTH);
    expect(BRIDGE_LIMITS.screenshot.maxBytes).toBe(MCP_MAX_PNG_BYTES);
    expect(BRIDGE_LIMITS.maxPresetChars).toBe(MCP_MAX_PRESET_CHARS);
    expect(BRIDGE_LIMITS.minSeed).toBe(MIN_SEED);
    expect(BRIDGE_LIMITS.maxSeed).toBe(MAX_SEED);
  });

  it("the edit batch and grid limits are the ones the schema enforces", () => {
    expect(BRIDGE_LIMITS.maxEditsPerBatch).toBe(100);
    expect(BRIDGE_LIMITS.maxGridSide).toBe(10_000);
    const batch = (n: number) => ({ edits: Array.from({ length: n }, () => ({ op: "setSeed", seed: 1 })) });
    expect(applyEditsParamsSchema.safeParse(batch(BRIDGE_LIMITS.maxEditsPerBatch)).success).toBe(true);
    expect(applyEditsParamsSchema.safeParse(batch(BRIDGE_LIMITS.maxEditsPerBatch + 1)).success).toBe(false);
  });
});

describe("handleLiveApplyEdits: usage in refusals", () => {
  it("includes the usage of the failing op, once per op", async () => {
    const b = new FakeBridge();
    const t = text(await handleLiveApplyEdits({ edits: [{ op: "setGrid", cols: 10_001 }, { op: "setGrid", rows: 0 }, { op: "setSeed", seed: 1.5 }] }, { bridge: b }));
    expect(t).toContain(describeEditOp("setGrid"));
    expect(t).toContain(describeEditOp("setSeed"));
    expect(t.split(describeEditOp("setGrid")).length).toBe(2);
    expect(t).toContain("get_edit_reference");
    expect(b.requests).toEqual([]);
  });

  it("an unknown op lists the valid ops instead", async () => {
    const t = text(await handleLiveApplyEdits({ edits: [{ op: "explode" }] }, { bridge: new FakeBridge() }));
    expect(t).toContain("explode");
    expect(t).toContain("setFormula");
  });
});
