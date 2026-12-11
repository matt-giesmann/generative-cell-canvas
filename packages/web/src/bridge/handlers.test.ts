import { describe, expect, it, vi } from "vitest";
import { BRIDGE_LIMITS, RESULTS } from "@gcc/bridge";
import { SHIPPED_PRESETS } from "@gcc/core";
import { MAX_DIM } from "../evaluate";
import { initialState, reducer, type Action, type EditorState } from "../state/editorState";
import { canvasBehavior, contextOf } from "../test/fakeCanvas";
import { BridgeFailure } from "./client";
import { createHandlers, type BridgeApi } from "./handlers";

type AgentRequest = Parameters<BridgeApi["runAgent"]>[0];

function harness(start: EditorState = initialState(), opts: { pending?: boolean } = {}) {
  let state = start;
  let name = "";
  let paused = false;
  let now = 1000;
  let n = 0;
  const calls: AgentRequest[] = [];
  const api: BridgeApi = {
    snapshot: () => {
      const input = {
        gridKind: state.gridKind, colsText: state.colsText, rowsText: state.rowsText, seed: state.seed,
        background: state.background, layers: state.layers, sliders: state.sliders, equations: state.equations, polygons: state.polygons, guides: state.guides,
      };
      return { state, input, pending: opts.pending ?? false, name };
    },
    paused: () => paused,
    runAgent: vi.fn(async (req: AgentRequest) => {
      calls.push(req);
      state = reducer(state, { ...req, requestId: `t${++n}` } as Action);
      return state.agentOutcome!;
    }),
    now: () => now,
  };
  const handler = createHandlers(api);
  return {
    handler,
    api,
    calls,
    get state() { return state; },
    set state(s: EditorState) { state = s; },
    setName: (v: string) => { name = v; },
    setPaused: (v: boolean) => { paused = v; },
    advance: (ms: number) => { now += ms; },
  };
}
const withFormula = (s: EditorState, text: string) => reducer(s, { type: "setFormula", index: 0, property: "size", text });
const failure = async (p: Promise<unknown>): Promise<BridgeFailure> => {
  try {
    await p;
  } catch (e) {
    expect(e).toBeInstanceOf(BridgeFailure);
    return e as BridgeFailure;
  }
  throw new Error("expected a BridgeFailure");
};
const plainPreset = (i = 1) => JSON.parse(JSON.stringify(SHIPPED_PRESETS[i])) as Record<string, unknown>;

describe("limits tie-in", () => {
  it("the bridge's grid cap is the editor's MAX_DIM", () => {
    expect(BRIDGE_LIMITS.maxGridSide).toBe(MAX_DIM);
  });
});

describe("get_state", () => {
  it("describes a valid scene and matches the protocol's result schema", async () => {
    const h = harness();
    const r = (await h.handler("get_state", {})) as Record<string, unknown>;
    expect(RESULTS.get_state.safeParse(r).success).toBe(true);
    expect(r).toMatchObject({ revision: 0, paused: false, name: null, presetErrors: [], pending: false, undoAvailable: false });
    expect(r.frame).toMatchObject({ ok: true, cols: 20, rows: 20 });
    expect((r.preset as { grid: { cols: number } }).grid.cols).toBe(20);
  });

  it("counts cell-layers as cells x layers", async () => {
    const h = harness();
    const r = (await h.handler("get_state", {})) as { frame: { cellLayers: number } };
    expect(r.frame.cellLayers).toBe(20 * 20 * h.state.layers.length);
  });

  it("reports the trimmed preset name, or null when blank", async () => {
    const h = harness();
    h.setName("  My scene ");
    expect(await h.handler("get_state", {})).toMatchObject({ name: "My scene", preset: { name: "My scene" } });
    h.setName("   ");
    expect(await h.handler("get_state", {})).toMatchObject({ name: null });
  });

  it("reports a formula error with the 0-based layer, property and character range, and still gives the preset", async () => {
    const h = harness(withFormula(initialState(), "nope("));
    const r = (await h.handler("get_state", {})) as { frame: Record<string, unknown>; preset: unknown };
    expect(RESULTS.get_state.safeParse(r).success).toBe(true);
    expect(r.frame).toMatchObject({ ok: false, layerIndex: 0, property: "size" });
    expect(typeof r.frame.start).toBe("number");
    expect(typeof r.frame.end).toBe("number");
    expect(r.preset).not.toBeNull();
  });

  it("gives preset null and the errors when the columns box is not a number", async () => {
    const h = harness(reducer(initialState(), { type: "setCols", text: "" }));
    const r = (await h.handler("get_state", {})) as { preset: unknown; presetErrors: string[]; frame: { ok: boolean } };
    expect(r.preset).toBeNull();
    expect(r.presetErrors.join(" ")).toMatch(/Columns/);
    expect(r.frame.ok).toBe(false);
  });

  it("with a large-grid recompute pending, evaluates the CURRENT input (not the stale result) and says pending", async () => {
    const shown = initialState();
    const edited = reducer(reducer(withFormula(shown, "1"), { type: "setCols", text: "30" }), { type: "setRows", text: "30" });
    const h = harness(edited, { pending: true });
    const r = (await h.handler("get_state", {})) as { frame: { cols: number }; pending: boolean };
    expect(r.pending).toBe(true);
    expect(r.frame.cols).toBe(30);
  });

  it("with a pending edit that is an error, reports the error, not the last good frame", async () => {
    const shown = initialState();
    const h = harness(withFormula(shown, "nope("), { pending: true });
    const r = (await h.handler("get_state", {})) as { frame: { ok: boolean } };
    expect(r.frame.ok).toBe(false);
  });

  it("works while paused and reports paused and undoAvailable", async () => {
    const h = harness();
    h.setPaused(true);
    expect(await h.handler("get_state", {})).toMatchObject({ paused: true });
    h.setPaused(false);
    h.setName("");
    await h.handler("set_preset", { preset: plainPreset() });
    expect(await h.handler("get_state", {})).toMatchObject({ undoAvailable: true, revision: 1 });
  });
});

describe("screenshot", () => {
  it("renders at the default width 800 and returns base64 data plus the revision", async () => {
    const h = harness();
    const r = (await h.handler("screenshot", {})) as { data: string; width: number; height: number; bytes: number; mimeType: string; revision: number };
    expect(r.mimeType).toBe("image/png");
    expect(r.width).toBe(800);
    expect(r.height).toBe(800);
    expect(Buffer.from(r.data, "base64").toString()).toBe("fake-png 800x800 image/png");
    expect(r.bytes).toBe(Buffer.from(r.data, "base64").length);
    expect(r.revision).toBe(0);
    expect(RESULTS.screenshot.safeParse(r).success).toBe(true);
  });

  it("uses the requested width, and transparency skips the background fill", async () => {
    const fills = async (transparent: boolean) => {
      const canvases: HTMLCanvasElement[] = [];
      const handler = createHandlers({
        ...harness().api,
        createCanvas: () => {
          const c = document.createElement("canvas");
          canvases.push(c);
          return c;
        },
      });
      const r = (await handler("screenshot", { width: 64, transparent })) as { width: number };
      expect(r.width).toBe(64);
      return contextOf(canvases[0]).fillRect.mock.calls.length;
    };
    expect(await fills(true)).toBeLessThan(await fills(false));
  });

  it("refuses with formula_error (the error text) when the current scene cannot be drawn", async () => {
    const h = harness(withFormula(initialState(), "nope("));
    const f = await failure(h.handler("screenshot", {}));
    expect(f.code).toBe("formula_error");
    expect(f.message).toMatch(/layer 1/);
    expect(f.message).not.toMatch(/cannot be drawn/); // the server adds that sentence; the tab sends only the error
  });

  it("evaluates the current input when a recompute is pending", async () => {
    const shown = initialState();
    const h = harness(withFormula(shown, "nope("), { pending: true });
    expect((await failure(h.handler("screenshot", {}))).code).toBe("formula_error");
  });

  it("refuses a picture over the byte limit with too_large and a hint", async () => {
    const big = new Blob([new Uint8Array(BRIDGE_LIMITS.screenshot.maxBytes + 1)]);
    const api = harness().api;
    const handler = createHandlers({
      ...api,
      createCanvas: () => {
        const c = document.createElement("canvas");
        c.toBlob = (cb: BlobCallback) => cb(big);
        return c;
      },
    });
    const f = await failure(handler("screenshot", {}));
    expect(f.code).toBe("too_large");
    expect(f.message).toContain("2,000,001");
    expect(f.message).toMatch(/smaller width/);
  });

  it("accepts a picture of exactly the limit", async () => {
    const edge = new Blob([new Uint8Array(BRIDGE_LIMITS.screenshot.maxBytes)]);
    const handler = createHandlers({
      ...harness().api,
      createCanvas: () => {
        const c = document.createElement("canvas");
        c.toBlob = (cb: BlobCallback) => cb(edge);
        return c;
      },
    });
    expect(((await handler("screenshot", {})) as { bytes: number }).bytes).toBe(BRIDGE_LIMITS.screenshot.maxBytes);
  });

  it.each([["toBlobNull"], ["noContext"], ["deadCanvas"]] as const)("maps an export failure (%s) to export_failed", async (flag) => {
    canvasBehavior[flag] = true;
    const f = await failure(harness().handler("screenshot", {}));
    expect(f.code).toBe("export_failed");
  });

  it("works while paused", async () => {
    const h = harness();
    h.setPaused(true);
    await expect(h.handler("screenshot", {})).resolves.toBeTruthy();
  });
});

describe("set_preset", () => {
  it("dispatches one applyAgentPreset with the parsed preset and replies with the new revision and frame", async () => {
    const h = harness();
    const r = (await h.handler("set_preset", { preset: plainPreset(1) })) as { revision: number; warnings: string[]; frame: { ok: boolean } };
    expect(h.api.runAgent).toHaveBeenCalledTimes(1);
    expect(h.calls[0]).toMatchObject({ type: "applyAgentPreset" });
    expect(h.calls[0].baseRevision).toBeUndefined();
    expect(r).toMatchObject({ revision: 1, warnings: [] });
    expect(r.frame.ok).toBe(true);
    expect(RESULTS.set_preset.safeParse(r).success).toBe(true);
    expect(h.state.seed).toBe(SHIPPED_PRESETS[1].seed);
  });

  it("passes baseRevision through", async () => {
    const h = harness();
    await h.handler("set_preset", { preset: plainPreset(), baseRevision: 0 });
    expect(h.calls[0].baseRevision).toBe(0);
  });

  it("an invalid preset is invalid_preset with the errors, and nothing is dispatched", async () => {
    const h = harness();
    const f = await failure(h.handler("set_preset", { preset: { version: 1, layers: "nope" } }));
    expect(f.code).toBe("invalid_preset");
    expect(f.message.length).toBeGreaterThan(10);
    expect(h.api.runAgent).not.toHaveBeenCalled();
    expect(h.state.revision).toBe(0);
  });

  it("a preset whose JSON is over the size limit is too_large, nothing dispatched", async () => {
    const h = harness();
    const preset = { ...plainPreset(), name: "x".repeat(BRIDGE_LIMITS.maxPresetChars) };
    const f = await failure(h.handler("set_preset", { preset }));
    expect(f.code).toBe("too_large");
    expect(h.api.runAgent).not.toHaveBeenCalled();
  });

  it("while paused: error 'paused', nothing dispatched", async () => {
    const h = harness();
    h.setPaused(true);
    const f = await failure(h.handler("set_preset", { preset: plainPreset() }));
    expect(f.code).toBe("paused");
    expect(f.message).toMatch(/Resume/);
    expect(h.api.runAgent).not.toHaveBeenCalled();
  });

  it("a stale baseRevision is stale_revision with currentRevision, and the scene is unchanged", async () => {
    const h = harness(reducer(initialState(), { type: "setSeed", seed: 5 }));
    const before = h.state;
    const f = await failure(h.handler("set_preset", { preset: plainPreset(), baseRevision: 0 }));
    expect(f.code).toBe("stale_revision");
    expect(f.data).toEqual({ currentRevision: 1 });
    expect(h.state.layers).toBe(before.layers);
    expect(h.state.revision).toBe(1);
  });

  it("carries the large-scene warning in the frame of a set_preset reply, and not for a small scene", async () => {
    const h = harness();
    const small = (await h.handler("set_preset", { preset: plainPreset(0) })) as { frame: { warnings: string[] } };
    expect(small.frame.warnings.some((w) => w.startsWith("Large scene"))).toBe(false);
    const big = { ...plainPreset(0), grid: { kind: "square", cols: 150, rows: 100 }, layers: (plainPreset(0).layers as unknown[]).slice(0, 1) };
    const r = (await h.handler("set_preset", { preset: big })) as { frame: { warnings: string[] } };
    expect(r.frame.warnings).toContain("Large scene: 15,000 cell-layers (150 x 100 cells x 1 layer); drawing may take several seconds.");
  });

  it("refuses a preset over the editor's cell-layer ceiling (the format allows more), changing nothing", async () => {
    const h = harness();
    const before = h.state.revision;
    const big = { ...plainPreset(0), grid: { kind: "square", cols: 1000, rows: 1000 }, layers: (plainPreset(0).layers as unknown[]).slice(0, 2) };
    const f = await failure(h.handler("set_preset", { preset: big }));
    expect(f.code).toBe("invalid_preset");
    expect(f.message).toContain("2,000,000 cell-layers; the limit is 1,500,000");
    expect(h.state.revision).toBe(before);
  });

  it("takes a grid over 100 x 100 as it is", async () => {
    const h = harness();
    const preset = { ...plainPreset(0), grid: { kind: "square", cols: 150, rows: 10 } };
    const r = (await h.handler("set_preset", { preset })) as { warnings: string[]; frame: { cols: number } };
    expect(r.warnings).toEqual([]);
    expect(r.frame.cols).toBe(150);
  });

  it("replies with the error of the pushed scene when its formula does not compile", async () => {
    const h = harness();
    const preset = plainPreset();
    (preset.layers as { shape: string; formulas: Record<string, string> }[])[0] = { shape: "polygon", formulas: { size: "nope(" } };
    const r = (await h.handler("set_preset", { preset })) as { frame: { ok: boolean; layerIndex?: number } };
    expect(r.frame).toMatchObject({ ok: false, layerIndex: 0, property: "size" });
  });

  it("replies from the committed state: evaluates the CURRENT input even if the shown result is stale", async () => {
    const h = harness(initialState(), { pending: true });
    const preset = { ...plainPreset(0), grid: { kind: "square", cols: 7, rows: 9 } };
    const r = (await h.handler("set_preset", { preset })) as { frame: { cols: number; rows: number } };
    expect([r.frame.cols, r.frame.rows]).toEqual([7, 9]);
  });

  it("accepts 10 mutating requests in a second, refuses the 11th with rate_limited and retryAfterMs, and accepts again after the window", async () => {
    const h = harness();
    for (let i = 0; i < BRIDGE_LIMITS.tabMutationsPerSecond; i++) {
      await h.handler("set_preset", { preset: plainPreset() });
      h.advance(10);
    }
    const f = await failure(h.handler("set_preset", { preset: plainPreset() }));
    expect(f.code).toBe("rate_limited");
    expect(f.data?.retryAfterMs).toBeGreaterThan(0);
    expect(f.data?.retryAfterMs).toBeLessThanOrEqual(1000);
    expect(h.api.runAgent).toHaveBeenCalledTimes(BRIDGE_LIMITS.tabMutationsPerSecond);
    h.advance(1000);
    await expect(h.handler("set_preset", { preset: plainPreset() })).resolves.toBeTruthy();
  });

  it("reads do not count towards the mutation rate limit", async () => {
    const h = harness();
    for (let i = 0; i < 30; i++) await h.handler("get_state", {});
    await expect(h.handler("set_preset", { preset: plainPreset() })).resolves.toBeTruthy();
  });

});

describe("apply_edits", () => {
  const setSize = (layer: number, formula: string) => ({ op: "setFormula" as const, layer, property: "size", formula });

  it("dispatches one applyAgentEdits and replies with revision, applied, warnings and the frame of the committed scene", async () => {
    const h = harness();
    const r = (await h.handler("apply_edits", { edits: [setSize(0, "0.5"), { op: "setSeed", seed: 7 }] })) as {
      revision: number; applied: number; warnings: string[]; frame: { ok: boolean };
    };
    expect(h.api.runAgent).toHaveBeenCalledTimes(1);
    expect(h.calls[0]).toMatchObject({ type: "applyAgentEdits" });
    expect(h.calls[0].baseRevision).toBeUndefined();
    expect(r).toMatchObject({ revision: 1, applied: 2, warnings: [] });
    expect(r.frame.ok).toBe(true);
    expect(RESULTS.apply_edits.safeParse(r).success).toBe(true);
    expect(h.state.seed).toBe(7);
    expect(h.state.layers[0].formulas.size).toBe("0.5");
  });

  it("passes baseRevision through", async () => {
    const h = harness();
    await h.handler("apply_edits", { edits: [{ op: "setSeed", seed: 3 }], baseRevision: 0 });
    expect(h.calls[0].baseRevision).toBe(0);
  });

  it("while paused: error 'paused', nothing dispatched", async () => {
    const h = harness();
    h.setPaused(true);
    const f = await failure(h.handler("apply_edits", { edits: [{ op: "setSeed", seed: 3 }] }));
    expect(f.code).toBe("paused");
    expect(h.api.runAgent).not.toHaveBeenCalled();
    expect(h.state.seed).toBe(1);
  });

  it("is rate limited together with set_preset: the 11th mutating request in a second is refused", async () => {
    const h = harness();
    for (let i = 0; i < BRIDGE_LIMITS.tabMutationsPerSecond; i++) {
      await h.handler(i % 2 ? "apply_edits" : "set_preset", i % 2 ? { edits: [{ op: "setSeed", seed: i }] } : { preset: plainPreset() });
      h.advance(10);
    }
    const f = await failure(h.handler("apply_edits", { edits: [{ op: "setSeed", seed: 99 }] }));
    expect(f.code).toBe("rate_limited");
    expect(f.data?.retryAfterMs).toBeGreaterThan(0);
    expect(h.api.runAgent).toHaveBeenCalledTimes(BRIDGE_LIMITS.tabMutationsPerSecond);
  });

  it("a stale baseRevision is stale_revision with currentRevision and the scene is unchanged", async () => {
    const h = harness(reducer(initialState(), { type: "setSeed", seed: 5 }));
    const before = h.state;
    const f = await failure(h.handler("apply_edits", { edits: [{ op: "setSeed", seed: 9 }], baseRevision: 0 }));
    expect(f.code).toBe("stale_revision");
    expect(f.data).toEqual({ currentRevision: 1 });
    expect(h.state.layers).toBe(before.layers);
    expect(h.state.seed).toBe(5);
  });

  it("an invalid operation is invalid_edit, names the operation (1-based) and its kind, and nothing is applied", async () => {
    const h = harness();
    const layers = h.state.layers;
    const f = await failure(h.handler("apply_edits", { edits: [{ op: "setSeed", seed: 3 }, setSize(9, "1"), { op: "setSeed", seed: 4 }] }));
    expect(f.code).toBe("invalid_edit");
    expect(f.message).toMatch(/^Operation 2 of 3 \(setFormula\): layer 9 does not exist/);
    expect(f.message).not.toMatch(/Operation 1/);
    expect(h.state.seed).toBe(1);
    expect(h.state.layers).toBe(layers);
    expect(h.state.revision).toBe(0);
  });

  it("an error that belongs to the whole result (index -1) is told as such, without an operation number", async () => {
    const h = harness(reducer(initialState(), { type: "setCols", text: "" }));
    const f = await failure(h.handler("apply_edits", { edits: [{ op: "setSeed", seed: 3 }] }));
    expect(f.code).toBe("invalid_edit");
    expect(f.message).toMatch(/^The scene after these edits is not valid: .*Columns/);
    expect(f.message).not.toMatch(/Operation/);
  });

  it("a formula that does not compile is applied: reply ok with applied n and frame.ok false with layer, property and range", async () => {
    const h = harness();
    const r = (await h.handler("apply_edits", { edits: [setSize(1, "nope("), { op: "setSeed", seed: 2 }] })) as {
      applied: number; frame: { ok: boolean; layerIndex?: number; property?: string; start?: number; end?: number };
    };
    expect(r.applied).toBe(2);
    expect(r.frame).toMatchObject({ ok: false, layerIndex: 1, property: "size" });
    expect(typeof r.frame.start).toBe("number");
    expect(typeof r.frame.end).toBe("number");
    expect(RESULTS.apply_edits.safeParse(r).success).toBe(true);
    expect(h.state.layers[1].formulas.size).toBe("nope(");
  });

  it("replies from the committed state: evaluates the CURRENT input even if the shown result is stale", async () => {
    const h = harness(initialState(), { pending: true });
    const r = (await h.handler("apply_edits", { edits: [{ op: "setGrid", cols: 7, rows: 9 }] })) as { frame: { cols: number; rows: number } };
    expect([r.frame.cols, r.frame.rows]).toEqual([7, 9]);
  });

  it("a batch of 100 operations works", async () => {
    const h = harness();
    const edits = Array.from({ length: 100 }, (_, i) => ({ op: "setSeed" as const, seed: i + 10 }));
    const r = (await h.handler("apply_edits", { edits })) as { applied: number };
    expect(r.applied).toBe(100);
    expect(h.state.seed).toBe(109);
    expect(h.state.revision).toBe(1);
  });

  it("a batch that changes nothing is a success with the 'changed nothing' warning and no new revision", async () => {
    const h = harness();
    const r = (await h.handler("apply_edits", { edits: [{ op: "setSeed", seed: h.state.seed }] })) as { revision: number; warnings: string[] };
    expect(r.revision).toBe(0);
    expect(r.warnings.join(" ")).toMatch(/changed nothing/);
  });

  it("applies setLayerName and a named addLayer, and get_state shows the names", async () => {
    const h = harness();
    const r = (await h.handler("apply_edits", { edits: [{ op: "setLayerName", layer: 0, name: "Base" }, { op: "addLayer", name: "Eyes" }] })) as { applied: number };
    expect(r.applied).toBe(2);
    expect(h.state.layers[0].name).toBe("Base");
    expect(h.state.layers[h.state.layers.length - 1].name).toBe("Eyes");
    const st = (await h.handler("get_state", {})) as { preset: { layers: { name?: string }[] } };
    expect(st.preset.layers[0].name).toBe("Base");
    expect(st.preset.layers[st.preset.layers.length - 1].name).toBe("Eyes");
  });

  it("applies setLayerHidden: the state and get_state show hidden, a repeat changes nothing", async () => {
    const h = harness();
    const r = (await h.handler("apply_edits", { edits: [{ op: "setLayerHidden", layer: 0, hidden: true }] })) as { applied: number; revision: number };
    expect(r.applied).toBe(1);
    expect(r.revision).toBe(1);
    expect(h.state.layers[0].hidden).toBe(true);
    const st = (await h.handler("get_state", {})) as { preset: { layers: { hidden?: boolean }[] } };
    expect(st.preset.layers[0].hidden).toBe(true);
    const again = (await h.handler("apply_edits", { edits: [{ op: "setLayerHidden", layer: 0, hidden: true }] })) as { revision: number; warnings: string[] };
    expect(again.revision).toBe(1);
    expect(again.warnings.join(" ")).toMatch(/changed nothing/);
    const f = await failure(h.handler("apply_edits", { edits: [{ op: "setLayerHidden", layer: 99, hidden: true }] }));
    expect(f.message).toContain("Operation 1 of 1 (setLayerHidden)");
    expect(f.message).toContain("layer 99 does not exist");
  });

  it("applies the equation operations, get_state shows them, and an error names the op index", async () => {
    const h = harness();
    const r = (await h.handler("apply_edits", {
      edits: [{ op: "addEquation", name: "n", formula: "sin(x)" }, { op: "setFormula", layer: 0, property: "size", formula: "n" }, { op: "setEquation", name: "n", newName: "wave" }],
    })) as { applied: number };
    expect(r.applied).toBe(3);
    expect(h.state.equations.map((e) => e.name)).toEqual(["wave"]);
    expect(h.state.layers[0].formulas.size).toBe("wave");
    const st = (await h.handler("get_state", {})) as { preset: { equations?: { name: string }[] } };
    expect(st.preset.equations?.map((e) => e.name)).toEqual(["wave"]);
    const f = await failure(h.handler("apply_edits", { edits: [{ op: "setSeed", seed: 3 }, { op: "removeEquation", name: "zz" }] }));
    expect(f.code).toBe("invalid_edit");
    expect(f.message).toContain("Operation 2 of 2 (removeEquation)");
    expect(f.message).toContain("no equation named 'zz'");
  });

  it("applies the polygon operations, get_state shows the polygons and the layer, the frame draws, and an error names the op index", async () => {
    const h = harness();
    const r = (await h.handler("apply_edits", {
      edits: [
        { op: "addPolygon", name: "Tri", points: [[0, -1], [0.9, 0.7], [-0.9, 0.7]] },
        { op: "setShape", layer: 0, shape: "custom", polygon: "Tri" },
        { op: "setPolygon", name: "Tri", newName: "Star", fillRule: "evenodd" },
      ],
    })) as { applied: number; frame: { ok: boolean } };
    expect(r.applied).toBe(3);
    expect(r.frame.ok).toBe(true);
    expect(h.state.layers[0]).toMatchObject({ shape: "custom", polygon: "Star" });
    const st = (await h.handler("get_state", {})) as { preset: { polygons?: { name: string; fillRule?: string }[]; layers: { shape: string; polygon?: string }[] } };
    expect(st.preset.polygons).toMatchObject([{ name: "Star", fillRule: "evenodd" }]);
    expect(st.preset.layers[0]).toMatchObject({ shape: "custom", polygon: "Star" });
    const f = await failure(h.handler("apply_edits", { edits: [{ op: "setSeed", seed: 3 }, { op: "removePolygon", name: "Star" }] }));
    expect(f.code).toBe("invalid_edit");
    expect(f.message).toContain("Operation 2 of 2 (removePolygon)");
    expect(f.message).toContain("polygon 'Star' is used by layer 0");
    expect(h.state.polygons).toHaveLength(1);
  });

  it("refuses a too long layer name with a normal edit error", async () => {
    const f = await failure(harness().handler("apply_edits", { edits: [{ op: "setLayerName", layer: 0, name: "x".repeat(41) }] }));
    expect(f.code).toBe("invalid_edit");
  });

  it("does not move the selected layer tab", async () => {
    const h = harness();
    const selected = h.state.selected;
    await h.handler("apply_edits", { edits: [{ op: "addLayer" }] });
    expect(h.state.selected).toBe(selected);
  });
});

describe("unknown methods", () => {
  it("throws unknown_method", async () => {
    const f = await failure(harness().handler("delete_everything", {}));
    expect(f.code).toBe("unknown_method");
  });
});

describe("spotlight is invisible to the agent", () => {
  it("get_state and screenshot are the same with a spotlight set in the editor state", async () => {
    const base = harness();
    const spotlit = reducer(base.state, { type: "toggleSpotlight", index: 0 });
    expect(spotlit.spotlight).not.toEqual(base.state.spotlight);
    const run = async (state: EditorState) => {
      const canvases: HTMLCanvasElement[] = [];
      const api: BridgeApi = {
        ...base.api,
        snapshot: () => ({ ...base.api.snapshot(), state }),
        createCanvas: () => { const c = document.createElement("canvas"); canvases.push(c); return c; },
      };
      const handler = createHandlers(api);
      const st = await handler("get_state", {});
      await handler("screenshot", { width: 64 });
      return { st, arcs: contextOf(canvases[0]).arc.mock.calls.length + contextOf(canvases[0]).lineTo.mock.calls.length };
    };
    const plain = await run(base.state);
    const withSpot = await run(spotlit);
    expect(withSpot.arcs).toBe(plain.arcs);
    expect(withSpot.arcs).toBeGreaterThan(0);
    expect(withSpot.st).toEqual(plain.st);
    expect(JSON.stringify(withSpot.st)).not.toMatch(/spotlight/i);
  });
});
