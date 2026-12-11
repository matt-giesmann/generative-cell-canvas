import { describe, expect, it } from "vitest";
import { parsePreset, PRESET_LIMITS, type Preset } from "@gcc/core";
import { initialState, parseSceneJson, reducer, step, toSceneSpec, validatePolygonName, type EditorState } from "./editorState";
import { toPreset } from "./toPreset";
import { computeFrame } from "../evaluate";
import { applyEdits } from "./agentEdits";

const start = (): EditorState => initialState();
const SQUARE: [number, number][] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const withPoly = (s: EditorState, name: string, points: [number, number][] = SQUARE): EditorState => {
  const a = reducer(s, { type: "addPolygon" });
  const id = a.polygons[a.polygons.length - 1].id;
  return reducer(reducer(a, { type: "setPolygonPoints", id, points }), { type: "renamePolygon", id, name });
};
const used = (s: EditorState, name: string, index = 0): EditorState => reducer(s, { type: "setLayerPolygon", index, polygon: name });

describe("polygon actions", () => {
  it("starts with none", () => expect(start().polygons).toEqual([]));

  it("addPolygon adds a triangle with a unique name and counts a revision", () => {
    let s = reducer(start(), { type: "addPolygon" });
    expect(s.polygons).toEqual([{ id: expect.any(Number), name: "Polygon 1", points: [[0, -1], [0.866, 0.5], [-0.866, 0.5]], fillRule: "nonzero" }]);
    expect(s.revision).toBe(start().revision + 1);
    expect(s.lastSource).toBe("user");
    s = reducer(s, { type: "addPolygon" });
    expect(s.polygons.map((p) => p.name)).toEqual(["Polygon 1", "Polygon 2"]);
    expect(new Set(s.polygons.map((p) => p.id)).size).toBe(2);
    expect(s.polygons[0].points).not.toBe(s.polygons[1].points);
  });

  it("the default name skips taken names", () => {
    let s = withPoly(start(), "Polygon 1");
    s = withPoly(s, "Polygon 3");
    s = reducer(s, { type: "addPolygon" });
    expect(s.polygons[2].name).toBe("Polygon 2");
  });

  it("addPolygon does nothing at the limit", () => {
    let s = start();
    for (let i = 0; i < PRESET_LIMITS.polygons; i++) s = reducer(s, { type: "addPolygon" });
    expect(s.polygons).toHaveLength(PRESET_LIMITS.polygons);
    expect(reducer(s, { type: "addPolygon" })).toBe(s);
  });

  it("updatePolygon edits fill rule and name; no change or unknown id returns the same state", () => {
    const s = withPoly(start(), "A");
    const id = s.polygons[0].id;
    const t = reducer(s, { type: "updatePolygon", id, patch: { fillRule: "evenodd" } });
    expect(t.polygons[0].fillRule).toBe("evenodd");
    expect(t.revision).toBe(s.revision + 1);
    expect(reducer(s, { type: "updatePolygon", id, patch: { fillRule: "nonzero", name: "A" } })).toBe(s);
    expect(reducer(s, { type: "updatePolygon", id: 9999, patch: { fillRule: "evenodd" } })).toBe(s);
    expect(reducer(s, { type: "updatePolygon", id, patch: {} })).toBe(s);
  });

  it("setPolygonPoints replaces the points, copying them", () => {
    const s = withPoly(start(), "A");
    const id = s.polygons[0].id;
    const pts: [number, number][] = [[0, 0], [1, 0], [0, 1], [-1, 1], [4, -4]];
    const t = reducer(s, { type: "setPolygonPoints", id, points: pts });
    expect(t.polygons[0].points).toEqual(pts);
    expect(t.polygons[0].points).not.toBe(pts);
    expect(t.polygons[0].points[0]).not.toBe(pts[0]);
    expect(t.revision).toBe(s.revision + 1);
  });

  it("setPolygonPoints returns the same state when invalid or unchanged", () => {
    const s = withPoly(start(), "A");
    const id = s.polygons[0].id;
    const bad: unknown[] = [
      [[0, 0], [1, 1]],
      Array.from({ length: PRESET_LIMITS.polygonPoints + 1 }, () => [0, 0]),
      [[0, 0], [1, 0], [4.01, 1]],
      [[0, 0], [1, 0], [1, -4.01]],
      [[0, 0], [1, 0], [NaN, 1]],
      [[0, 0], [1, 0], [Infinity, 1]],
      [[0, 0], [1, 0], [1]],
      [[0, 0], [1, 0], "ab"],
      "nope",
    ];
    for (const points of bad) expect(reducer(s, { type: "setPolygonPoints", id, points: points as [number, number][] })).toBe(s);
    expect(reducer(s, { type: "setPolygonPoints", id, points: SQUARE.map(([x, y]) => [x, y]) })).toBe(s);
    expect(reducer(s, { type: "setPolygonPoints", id: 9999, points: SQUARE })).toBe(s);
    const max = Array.from({ length: PRESET_LIMITS.polygonPoints }, (_, i) => [i / 100, 0] as [number, number]);
    expect(reducer(s, { type: "setPolygonPoints", id, points: max }).polygons[0].points).toHaveLength(PRESET_LIMITS.polygonPoints);
  });

  it("removePolygon removes by id and leaves layer references (the frame reports them)", () => {
    let s = used(withPoly(start(), "A"), "A");
    const t = reducer(s, { type: "removePolygon", id: s.polygons[0].id });
    expect(t.polygons).toEqual([]);
    expect(t.layers[0].polygon).toBe("A");
    expect(t.revision).toBe(s.revision + 1);
    expect(reducer(t, { type: "removePolygon", id: 1234 })).toBe(t);
    const r = computeFrame(t);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toBe("Layer 1: unknown polygon 'A'");
      expect(r.layerIndex).toBe(0);
    }
  });
});

describe("setLayerPolygon and setShape", () => {
  it("setLayerPolygon sets the shape to custom and the polygon name", () => {
    const s = withPoly(start(), "A");
    const t = reducer(s, { type: "setLayerPolygon", index: 1, polygon: "A" });
    expect(t.layers[1]).toMatchObject({ shape: "custom", polygon: "A" });
    expect(t.layers[0]).toBe(s.layers[0]);
    expect(t.revision).toBe(s.revision + 1);
    expect(reducer(t, { type: "setLayerPolygon", index: 1, polygon: "A" })).toBe(t);
    expect(reducer(s, { type: "setLayerPolygon", index: 99, polygon: "A" })).toBe(s);
  });

  it("switching away keeps the polygon so switching back restores it; outputs only carry it for custom", () => {
    const s = used(withPoly(start(), "A"), "A");
    const away = reducer(s, { type: "setShape", index: 0, shape: "circle" });
    expect(away.layers[0].polygon).toBe("A");
    expect(toSceneSpec(away).layers[0]).not.toHaveProperty("polygon");
    const p = toPreset(away);
    expect(p.ok && p.preset.layers[0]).not.toHaveProperty("polygon");
    const back = reducer(away, { type: "setShape", index: 0, shape: "custom" });
    expect(back.layers[0].polygon).toBe("A");
    expect(computeFrame(back).ok).toBe(true);
  });

  it("a custom layer without a polygon is a frame error naming the layer", () => {
    const s = reducer(start(), { type: "setShape", index: 0, shape: "custom" });
    const r = computeFrame(s);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error).toBe("Layer 1: shape 'custom' needs a polygon");
      expect(r.layerIndex).toBe(0);
    }
  });
});

describe("renamePolygon and validatePolygonName", () => {
  it("renames and rewrites layer references in one action", () => {
    let s = withPoly(start(), "A");
    s = withPoly(s, "B");
    s = used(used(s, "A", 0), "B", 1);
    const t = reducer(s, { type: "renamePolygon", id: s.polygons[0].id, name: "  Star  " });
    expect(t.polygons.map((p) => p.name)).toEqual(["Star", "B"]);
    expect(t.layers[0].polygon).toBe("Star");
    expect(t.layers[1]).toBe(s.layers[1]);
    expect(t.revision).toBe(s.revision + 1);
    expect(t.lastSource).toBe("user");
    const a = computeFrame(s);
    const b = computeFrame(t);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(b.frame.scene.layers.map((l) => l.polygon?.points)).toEqual(a.frame.scene.layers.map((l) => l.polygon?.points));
  });

  it("also rewrites the reference of a layer that is not custom at the moment", () => {
    let s = used(withPoly(start(), "A"), "A");
    s = reducer(s, { type: "setShape", index: 0, shape: "circle" });
    const t = reducer(s, { type: "renamePolygon", id: s.polygons[0].id, name: "Z" });
    expect(t.layers[0].polygon).toBe("Z");
  });

  it("returns the same state when invalid or unchanged", () => {
    let s = withPoly(start(), "A");
    s = withPoly(s, "B");
    const id = s.polygons[0].id;
    for (const name of ["", "   ", "B", "x".repeat(41), "A"]) expect(reducer(s, { type: "renamePolygon", id, name })).toBe(s);
    expect(reducer(s, { type: "renamePolygon", id: 9999, name: "Q" })).toBe(s);
    expect(reducer(s, { type: "renamePolygon", id, name: "x".repeat(40) }).polygons[0].name).toHaveLength(40);
  });

  it("validatePolygonName gives a message or null", () => {
    let s = withPoly(start(), "A");
    s = withPoly(s, "B");
    const id = s.polygons[0].id;
    expect(validatePolygonName(s, id, "Q")).toBeNull();
    expect(validatePolygonName(s, id, "A")).toBeNull();
    expect(validatePolygonName(s, id, " A ")).toBeNull();
    expect(validatePolygonName(s, id, "B")).toMatch(/already/i);
    expect(validatePolygonName(s, id, "  ")).toMatch(/empty/i);
    expect(validatePolygonName(s, id, "x".repeat(41))).toMatch(/40/);
    expect(validatePolygonName(s, 9999, "Q")).not.toBeNull();
  });
});

describe("polygons in the scene, preset and frame", () => {
  it("toSceneSpec carries polygons and the layer polygon for custom layers, omitting an empty list", () => {
    expect(toSceneSpec(start()).polygons).toBeUndefined();
    const s = used(withPoly(start(), "A"), "A");
    const spec = toSceneSpec(s);
    expect(spec.polygons).toEqual([{ name: "A", points: SQUARE, fillRule: "nonzero" }]);
    expect(spec.layers[0]).toMatchObject({ shape: "custom", polygon: "A" });
  });

  it("toPreset carries polygons and omits the empty list; evenodd survives", () => {
    const plain = toPreset(start());
    expect(plain.ok && "polygons" in plain.preset).toBe(false);
    let s = used(withPoly(start(), "A"), "A");
    s = reducer(s, { type: "updatePolygon", id: s.polygons[0].id, patch: { fillRule: "evenodd" } });
    const r = toPreset(s);
    expect(r.ok && r.preset.polygons).toEqual([{ name: "A", points: SQUARE, fillRule: "evenodd" }]);
    expect(r.ok && r.preset.layers[0].polygon).toBe("A");
  });

  it("toPreset reports an unknown polygon as an error", () => {
    const s = used(withPoly(start(), "A"), "A");
    const r = toPreset(reducer(s, { type: "removePolygon", id: s.polygons[0].id }));
    expect(r.ok).toBe(false);
  });

  it("loadPreset takes polygons with new ids, defaults the fill rule, and clearing works", () => {
    const base = toPreset(used(withPoly(start(), "A"), "A"));
    if (!base.ok) throw new Error("preset");
    const s = reducer(start(), { type: "loadPreset", preset: base.preset });
    expect(s.polygons).toEqual([{ id: expect.any(Number), name: "A", points: SQUARE, fillRule: "nonzero" }]);
    expect(s.layers[0]).toMatchObject({ shape: "custom", polygon: "A" });
    const ids = [...s.layers.map((l) => l.id), ...s.sliders.map((x) => x.id), ...s.equations.map((x) => x.id), s.polygons[0].id];
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.every((i) => i < s.nextId)).toBe(true);
    const cleared = reducer(s, { type: "loadPreset", preset: { ...base.preset, polygons: undefined, layers: [{ shape: "circle", formulas: {} }] } as Preset });
    expect(cleared.polygons).toEqual([]);
  });

  it("loadScene takes the scene's polygons and clears them when absent", () => {
    const s0 = withPoly(start(), "old");
    const parsed = parseSceneJson(JSON.stringify({ layers: [{ shape: "custom", polygon: "A" }], polygons: [{ name: "A", points: SQUARE, fillRule: "evenodd" }] }));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    const s = reducer(s0, { type: "loadScene", scene: parsed.scene });
    expect(s.polygons).toEqual([{ id: expect.any(Number), name: "A", points: SQUARE, fillRule: "evenodd" }]);
    expect(s.layers[0]).toMatchObject({ shape: "custom", polygon: "A" });
    expect(s.polygons[0].id).toBeLessThan(s.nextId);
    const none = reducer(s, { type: "loadScene", scene: { background: s.background, layers: [] } });
    expect(none.polygons).toEqual([]);
  });

  it("a polygon changes the frame; the same name in two layers and a rule change redraw", () => {
    let s = used(withPoly(start(), "A"), "A");
    const a = computeFrame(s);
    s = reducer(s, { type: "updatePolygon", id: s.polygons[0].id, patch: { fillRule: "evenodd" } });
    const b = computeFrame(s);
    expect(a.ok && b.ok).toBe(true);
    if (a.ok && b.ok) expect(b.frame.scene.layers[0].polygon?.fillRule).toBe("evenodd");
  });

  it("bad polygon content from the editor is a frame error, not a throw", () => {
    let s = used(withPoly(start(), "A"), "A");
    s = withPoly(s, "B");
    const dup = reducer(s, { type: "updatePolygon", id: s.polygons[1].id, patch: { name: "A" } });
    const r = computeFrame(dup);
    expect(r.ok).toBe(false);
  });
});

describe("parseSceneJson polygons", () => {
  const parse = (polygons: unknown) => parseSceneJson(JSON.stringify({ layers: [], polygons }));
  it("accepts a list of name, points and optional fill rule", () => {
    const r = parse([{ name: "A", points: SQUARE }, { name: "B", points: SQUARE, fillRule: "evenodd" }]);
    expect(r.ok && r.scene.polygons).toEqual([{ name: "A", points: SQUARE }, { name: "B", points: SQUARE, fillRule: "evenodd" }]);
  });
  it("rejects bad shapes with a clear message", () => {
    expect(parse("x")).toEqual({ ok: false, error: "Scene 'polygons' must be a list of { name, points }" });
    expect(parse([5])).toEqual({ ok: false, error: "Polygon 1 must be an object" });
    expect(parse([{ name: 1, points: SQUARE }])).toEqual({ ok: false, error: "Polygon 1: name must be text" });
    expect(parse([{ name: "A" }])).toEqual({ ok: false, error: "Polygon 1: points must be a list of [x, y] pairs" });
    expect(parse([{ name: "A", points: [[1]] }])).toEqual({ ok: false, error: "Polygon 1: point 1 must be a pair of numbers [x, y]" });
    expect(parse([{ name: "A", points: [[1, "a"]] }])).toEqual({ ok: false, error: "Polygon 1: point 1 must be a pair of numbers [x, y]" });
    expect(parse([{ name: "A", points: SQUARE, fillRule: "odd" }])).toEqual({ ok: false, error: "Polygon 1: fillRule must be \"nonzero\" or \"evenodd\"" });
  });
  it("layer polygon must be text", () => {
    expect(parseSceneJson(JSON.stringify({ layers: [{ shape: "custom", polygon: 3 }] }))).toEqual({ ok: false, error: "Layer 1: polygon must be text" });
  });
  it("round-trips through toSceneSpec", () => {
    const s = used(withPoly(start(), "A"), "A");
    const r = parseSceneJson(JSON.stringify(toSceneSpec(s)));
    expect(r.ok && r.scene.polygons).toEqual([{ name: "A", points: SQUARE, fillRule: "nonzero" }]);
    expect(r.ok && r.scene.layers[0]).toMatchObject({ shape: "custom", polygon: "A" });
  });
});

describe("agent undo and no-op detection", () => {
  it("undo restores polygons", () => {
    const s = withPoly(start(), "A");
    const preset = toPreset(start());
    if (!preset.ok) throw new Error("p");
    const a = reducer(s, { type: "applyAgentPreset", requestId: "r", preset: preset.preset });
    expect(a.polygons).toEqual([]);
    const u = reducer(a, { type: "undoAgent" });
    expect(u.polygons).toEqual(s.polygons);
  });

  it("applyEdits sees a polygon or layer polygon difference as a change", () => {
    const s = used(withPoly(withPoly(start(), "A"), "B"), "A");
    const changed = (working: EditorState) => applyEdits(s, [{ op: "setSeed", seed: 1 } as never], (st, a) => (a.type === "setSeed" ? working : step(st, a)));
    const pts = changed({ ...s, polygons: s.polygons.map((p) => ({ ...p, points: [[0, 0], [1, 0], [0, 1]] as [number, number][] })) });
    expect(pts.ok && pts.state !== s).toBe(true);
    const rule = changed({ ...s, polygons: s.polygons.map((p) => ({ ...p, fillRule: "evenodd" as const })) });
    expect(rule.ok && rule.state !== s).toBe(true);
    const layer = changed({ ...s, layers: s.layers.map((l) => ({ ...l, polygon: "B" })) });
    expect(layer.ok && layer.state !== s).toBe(true);
    const same = changed({ ...s, polygons: s.polygons.map((p) => ({ ...p, points: p.points.map(([x, y]) => [x, y] as [number, number]) })) });
    expect(same.ok && same.state === s).toBe(true);
  });
});

describe("polygon paths in the editor state", () => {
  const PATH = "M0 0 H10 V10 H0 Z";
  it("setPolygonPath stores the path and the flattened outline, and ignores a path that does not work", () => {
    const a = reducer(start(), { type: "addPolygon" });
    const id = a.polygons[0].id;
    const b = reducer(a, { type: "setPolygonPath", id, path: PATH });
    expect(b.polygons[0]).toMatchObject({ path: PATH, points: SQUARE });
    expect(reducer(b, { type: "setPolygonPath", id, path: "M0 0 L" })).toBe(b);
    expect(reducer(b, { type: "setPolygonPath", id, path: PATH })).toBe(b);
    expect(reducer(b, { type: "setPolygonPath", id: 9999, path: PATH })).toBe(b);
  });
  it("setPolygonPoints turns a path polygon back into a points polygon", () => {
    let s = reducer(start(), { type: "addPolygon" });
    s = reducer(s, { type: "setPolygonPath", id: s.polygons[0].id, path: PATH });
    const e = reducer(s, { type: "setPolygonPoints", id: s.polygons[0].id, points: SQUARE });
    expect("path" in e.polygons[0]).toBe(false);
    expect(e.polygons[0].points).toEqual(SQUARE);
  });
  it("evaluation and the preset use the path; a scene file with a path loads", () => {
    let s = reducer(start(), { type: "addPolygon" });
    s = reducer(s, { type: "setPolygonPath", id: s.polygons[0].id, path: PATH });
    expect(toSceneSpec(s).polygons).toEqual([{ name: "Polygon 1", path: PATH, fillRule: "nonzero" }]);
    const p = toPreset(s);
    expect(p.ok && p.preset.polygons).toEqual([{ name: "Polygon 1", path: PATH, fillRule: "nonzero" }]);
    const parsed = parseSceneJson(JSON.stringify({ background: { hue: 0, saturation: 0, lightness: 0 }, layers: [{ shape: "custom", polygon: "B" }], polygons: [{ name: "B", path: PATH }] }));
    if (!parsed.ok) throw new Error(parsed.error);
    const loaded = reducer(start(), { type: "loadScene", scene: parsed.scene });
    expect(loaded.polygons[0]).toMatchObject({ name: "B", path: PATH, points: SQUARE, fillRule: "nonzero" });
    expect(parseSceneJson(JSON.stringify({ background: { hue: 0, saturation: 0, lightness: 0 }, layers: [], polygons: [{ name: "B", path: "M0 0 L" }] })).ok).toBe(false);
    expect(parseSceneJson(JSON.stringify({ background: { hue: 0, saturation: 0, lightness: 0 }, layers: [], polygons: [{ name: "B", path: PATH, points: [[0, 0], [1, 0], [0, 1]] }] })).ok).toBe(false);
  });
  it("loading a preset with a path polygon fills in the outline", () => {
    const preset = parsePreset({ version: 1, grid: { kind: "square", cols: 2, rows: 2 }, seed: 1, background: { hue: 0, saturation: 0, lightness: 0 }, layers: [{ shape: "custom", polygon: "B" }], sliders: [], polygons: [{ name: "B", path: PATH }] });
    if (!preset.ok) throw new Error(preset.errors.join());
    const loaded = reducer(start(), { type: "loadScene", scene: preset.preset });
    expect(loaded.polygons[0]).toMatchObject({ path: PATH, points: SQUARE });
  });
});
