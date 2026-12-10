import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { SHIPPED_PRESETS } from "@gcc/core";
import { computeFrame } from "../evaluate";
import { frameForExport } from "../export/frameForExport";
import { useFrameInput, useFrameState } from "../useFrame";
import { diffContent } from "./diffContent";
import { initialState, parseSceneJson, reducer, spotlightIndexes, toSceneSpec, type EditorState } from "./editorState";
import { toPreset } from "./toPreset";

const three = (): EditorState => reducer(initialState(), { type: "addLayer" }); // 3 layers
const ids = (s: EditorState) => s.layers.map((l) => l.id);
const drawn = (r: ReturnType<typeof computeFrame>) => (r.ok ? r.frame.scene.layers.map((l) => l.drawn) : null);

describe("setLayerHidden", () => {
  it("sets hidden (only true is stored), bumps the revision and records the source", () => {
    const a = three();
    const b = reducer(a, { type: "setLayerHidden", index: 1, hidden: true });
    expect(b.layers[1].hidden).toBe(true);
    expect(b.revision).toBe(a.revision + 1);
    expect(b.lastSource).toBe("user");
    const c = reducer(b, { type: "setLayerHidden", index: 1, hidden: false });
    expect("hidden" in c.layers[1]).toBe(false);
    expect(c.revision).toBe(b.revision + 1);
  });
  it("is a no-op for the same value or a missing layer (no revision bump)", () => {
    const a = three();
    expect(reducer(a, { type: "setLayerHidden", index: 0, hidden: false })).toBe(a);
    expect(reducer(a, { type: "setLayerHidden", index: 9, hidden: true })).toBe(a);
  });
  it("is saved in toPreset and Scene JSON only when true, and read back", () => {
    const a = reducer(three(), { type: "setLayerHidden", index: 1, hidden: true });
    const p = toPreset(a);
    expect(p.ok && p.preset.layers.map((l) => l.hidden)).toEqual([undefined, true, undefined]);
    const spec = toSceneSpec(a);
    expect(spec.layers.map((l) => "hidden" in l)).toEqual([false, true, false]);
    const parsed = parseSceneJson(JSON.stringify(spec));
    expect(parsed.ok && parsed.scene.layers.map((l) => l.hidden)).toEqual([undefined, true, undefined]);
    const loaded = reducer(a, { type: "loadScene", scene: parsed.ok ? parsed.scene : (null as never) });
    expect(loaded.layers.map((l) => l.hidden)).toEqual([undefined, true, undefined]);
  });
  it("rejects a non-boolean hidden in Scene JSON", () => {
    expect(parseSceneJson('{"layers":[{"shape":"circle","hidden":"yes"}]}').ok).toBe(false);
  });
  it("loadPreset carries hidden from a preset", () => {
    const preset = toPreset(reducer(three(), { type: "setLayerHidden", index: 2, hidden: true }));
    if (!preset.ok) throw new Error("preset");
    expect(reducer(initialState(), { type: "loadPreset", preset: preset.preset }).layers.map((l) => l.hidden)).toEqual([undefined, undefined, true]);
  });
  it("a hidden layer is not drawn in the frame but keeps its index", () => {
    const a = reducer(three(), { type: "setLayerHidden", index: 1, hidden: true });
    expect(drawn(computeFrame(a))).toEqual([true, false, true]);
  });
  it("a hidden layer's formula error is still reported with its layer", () => {
    let a = reducer(three(), { type: "setFormula", index: 1, property: "size", text: "1 +" });
    a = reducer(a, { type: "setLayerHidden", index: 1, hidden: true });
    const r = computeFrame(a);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.layerIndex).toBe(1);
  });
});

describe("diffContent for hidden", () => {
  it("reports Layer N · hidden no -> yes and back", () => {
    const a = three();
    const b = reducer(a, { type: "setLayerHidden", index: 1, hidden: true });
    expect(diffContent(a, b)).toEqual([{ label: "Layer 2 · hidden", before: "no", after: "yes" }]);
    expect(diffContent(b, a)).toEqual([{ label: "Layer 2 · hidden", before: "yes", after: "no" }]);
  });
});

describe("spotlight state", () => {
  it("starts empty", () => {
    expect(initialState().spotlight).toEqual([]);
    expect(spotlightIndexes(initialState())).toBeUndefined();
  });
  it("toggles by layer id, is not content (no revision bump, same layers) and clears", () => {
    const a = three();
    const b = reducer(a, { type: "toggleSpotlight", index: 2 });
    expect(b.spotlight).toEqual([ids(a)[2]]);
    expect(b.revision).toBe(a.revision);
    expect(b.layers).toBe(a.layers);
    expect(b.lastSource).toBe(a.lastSource);
    const c = reducer(b, { type: "toggleSpotlight", index: 0 });
    expect(spotlightIndexes(c)).toEqual([0, 2]);
    expect(reducer(c, { type: "toggleSpotlight", index: 2 }).spotlight).toEqual([ids(a)[0]]);
    const d = reducer(c, { type: "clearSpotlight" });
    expect(d.spotlight).toEqual([]);
    expect(d.revision).toBe(a.revision);
    expect(reducer(a, { type: "clearSpotlight" })).toBe(a);
    expect(reducer(a, { type: "toggleSpotlight", index: 9 })).toBe(a);
  });
  it("follows layer moves", () => {
    let a = reducer(three(), { type: "toggleSpotlight", index: 0 });
    a = reducer(a, { type: "moveLayer", index: 0, delta: 1 });
    expect(spotlightIndexes(a)).toEqual([1]);
  });
  it("drops a removed layer and keeps the others", () => {
    let a = three();
    a = reducer(reducer(a, { type: "toggleSpotlight", index: 0 }), { type: "toggleSpotlight", index: 1 });
    a = reducer(a, { type: "removeLayer", index: 0 });
    expect(a.spotlight).toHaveLength(1);
    expect(spotlightIndexes(a)).toEqual([0]);
    a = reducer(a, { type: "removeLayer", index: 0 });
    expect(a.spotlight).toEqual([]);
  });
  it("is cleared by loadPreset and loadScene", () => {
    const a = reducer(three(), { type: "toggleSpotlight", index: 0 });
    expect(reducer(a, { type: "loadPreset", preset: SHIPPED_PRESETS[1] }).spotlight).toEqual([]);
    expect(reducer(a, { type: "loadScene", scene: { background: { hue: 0, saturation: 0, lightness: 0 }, layers: [{ shape: "circle" }] } }).spotlight).toEqual([]);
  });
  it("is cleared by an agent preset and pruned by agent edits and agent undo", () => {
    const a = reducer(three(), { type: "toggleSpotlight", index: 2 });
    expect(reducer(a, { type: "applyAgentPreset", requestId: "r", preset: SHIPPED_PRESETS[1] }).spotlight).toEqual([]);
    const removed = reducer(a, { type: "applyAgentEdits", requestId: "r", edits: [{ op: "removeLayer", layer: 2 }] });
    expect(removed.spotlight).toEqual([]);
    const undone = reducer(removed, { type: "undoAgent" });
    expect(undone.layers).toHaveLength(3);
    expect(undone.spotlight).toEqual([]);
  });
  it("an agent edit that does not touch layers keeps the spotlight", () => {
    const a = reducer(three(), { type: "toggleSpotlight", index: 1 });
    const b = reducer(a, { type: "applyAgentEdits", requestId: "r", edits: [{ op: "setSeed", seed: 4 }] });
    expect(b.spotlight).toEqual(a.spotlight);
  });
  it("is not in toPreset, Scene JSON or the content diff", () => {
    const a = three();
    const b = reducer(a, { type: "toggleSpotlight", index: 1 });
    expect(JSON.stringify(toPreset(b))).toBe(JSON.stringify(toPreset(a)));
    expect(JSON.stringify(toSceneSpec(b))).toBe(JSON.stringify(toSceneSpec(a)));
    expect(JSON.stringify(toSceneSpec(b))).not.toMatch(/spotlight/i);
  });
  it("spotlightIndexes ignores unknown ids and sorts", () => {
    const a = three();
    expect(spotlightIndexes({ layers: a.layers, spotlight: [ids(a)[2], 999, ids(a)[0]] })).toEqual([0, 2]);
    expect(spotlightIndexes({ layers: a.layers, spotlight: [999] })).toBeUndefined();
  });
});

describe("spotlight and the frame", () => {
  const hiddenAndSpot = () => {
    let a = three();
    a = reducer(a, { type: "setLayerHidden", index: 1, hidden: true });
    return reducer(a, { type: "toggleSpotlight", index: 1 });
  };
  it("computeFrame draws exactly the filter, even a hidden layer, and records it on the frame", () => {
    const a = hiddenAndSpot();
    const r = computeFrame(a, 600, spotlightIndexes(a));
    expect(drawn(r)).toEqual([false, true, false]);
    expect(r.ok && r.frame.viewLayers).toEqual([1]);
    const plain = computeFrame(a);
    expect(drawn(plain)).toEqual([true, false, true]);
    expect(plain.ok && plain.frame.viewLayers).toBeUndefined();
  });
  it("useFrameState (the canvas path) applies the spotlight; useFrameInput does not carry it", () => {
    const a = hiddenAndSpot();
    const canvas = renderHook(() => useFrameState(a, 0));
    expect(drawn(canvas.result.current.result)).toEqual([false, true, false]);
    const input = renderHook(() => useFrameInput(a)).result.current;
    expect(Object.keys(input)).not.toContain("spotlight");
    expect(drawn(computeFrame(input))).toEqual([true, false, true]);
  });
  it("useFrameState follows a spotlight change at once and drops it when cleared", () => {
    const a = three();
    const { result, rerender } = renderHook(({ s }) => useFrameState(s, 0), { initialProps: { s: a } });
    expect(drawn(result.current.result)).toEqual([true, true, true]);
    rerender({ s: reducer(a, { type: "toggleSpotlight", index: 2 }) });
    expect(drawn(result.current.result)).toEqual([false, false, true]);
    rerender({ s: a });
    expect(drawn(result.current.result)).toEqual([true, true, true]);
  });
  it("frameForExport never hands out the spotlighted frame: it evaluates the full input instead", () => {
    const a = hiddenAndSpot();
    const filtered = computeFrame(a, 600, spotlightIndexes(a));
    const out = frameForExport(a, filtered, false);
    expect(out).not.toBe(filtered);
    expect(drawn(out)).toEqual([true, false, true]);
    const unfiltered = computeFrame(a);
    expect(frameForExport(a, unfiltered, false)).toBe(unfiltered);
  });
});
