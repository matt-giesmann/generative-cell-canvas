import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { useFrame, useFrameInput, useFrameState } from "./useFrame";
import { initialState, reducer } from "./state/editorState";

describe("useFrame", () => {
  it("returns the same result object when only the selected layer changes", () => {
    const a = initialState();
    const b = reducer(a, { type: "selectLayer", index: 1 });
    expect(b.selected).not.toBe(a.selected);
    const { result, rerender } = renderHook(({ s }) => useFrame(s), { initialProps: { s: a } });
    const first = result.current;
    rerender({ s: b });
    expect(result.current).toBe(first);
  });

  it("recomputes when an image-affecting field changes", () => {
    const a = initialState();
    const { result, rerender } = renderHook(({ s }) => useFrame(s), { initialProps: { s: a } });
    const first = result.current;
    rerender({ s: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(result.current).not.toBe(first);
  });
});

describe("layer names and the frame", () => {
  const renamed = (a: ReturnType<typeof initialState>, name: string) => reducer(a, { type: "setLayerName", index: 0, name });

  it("a rename does not recompute the picture or make it pending", () => {
    const a = initialState();
    const { result, rerender } = renderHook(({ s }) => useFrameState(s), { initialProps: { s: a } });
    const first = result.current.result;
    rerender({ s: renamed(a, "Eyes") });
    expect(result.current.result).toBe(first);
    expect(result.current.pending).toBe(false);
    rerender({ s: renamed(a, "Nose") });
    expect(result.current.result).toBe(first);
  });

  it("a rename does not recompute a large grid that is waiting either", () => {
    let a = reducer(initialState(), { type: "setCols", text: "60" });
    a = reducer(a, { type: "setRows", text: "60" });
    const { result, rerender } = renderHook(({ s }) => useFrameState(s, 120), { initialProps: { s: a } });
    const first = result.current.result;
    rerender({ s: renamed(a, "Eyes") });
    expect(result.current.result).toBe(first);
    expect(result.current.pending).toBe(false);
  });

  it("still recomputes when something else changes along with the name", () => {
    const a = initialState();
    const { result, rerender } = renderHook(({ s }) => useFrameState(s), { initialProps: { s: a } });
    const first = result.current.result;
    rerender({ s: reducer(renamed(a, "Eyes"), { type: "setFormula", index: 0, property: "size", text: "0.2" }) });
    expect(result.current.result).not.toBe(first);
  });

  it("the frame input still carries the name (the preset and Scene JSON keep it)", () => {
    const { result } = renderHook(() => useFrameInput(renamed(initialState(), "Eyes")));
    expect(result.current.layers[0].name).toBe("Eyes");
  });
});

describe("equations and the frame", () => {
  it("the frame input carries the equations", () => {
    const s = reducer(initialState(), { type: "addEquation" });
    const { result } = renderHook(() => useFrameInput(s));
    expect(result.current.equations).toBe(s.equations);
  });

  it("an equation edit recomputes the picture (unlike a layer name)", () => {
    let a = reducer(initialState(), { type: "addEquation" });
    a = reducer(a, { type: "updateEquation", id: a.equations[0].id, patch: { name: "n", formula: "0.5" } });
    a = reducer(a, { type: "setFormula", index: 0, property: "size", text: "n" });
    const { result, rerender } = renderHook(({ s }) => useFrameState(s), { initialProps: { s: a } });
    const first = result.current.result;
    rerender({ s: reducer(a, { type: "updateEquation", id: a.equations[0].id, patch: { formula: "0.7" } }) });
    expect(result.current.result).not.toBe(first);
    const second = result.current.result;
    rerender({ s: reducer(a, { type: "updateEquation", id: a.equations[0].id, patch: { formula: "0.7" } }) });
    expect(result.current.result).toBe(second);
  });
});

describe("polygons and the frame", () => {
  it("the frame input carries the polygons", () => {
    const s = reducer(initialState(), { type: "addPolygon" });
    const { result } = renderHook(() => useFrameInput(s));
    expect(result.current.polygons).toBe(s.polygons);
  });

  it("a polygon edit recomputes the picture", () => {
    let a = reducer(initialState(), { type: "addPolygon" });
    a = reducer(a, { type: "setLayerPolygon", index: 0, polygon: "Polygon 1" });
    const { result, rerender } = renderHook(({ s }) => useFrameState(s), { initialProps: { s: a } });
    const first = result.current.result;
    expect(first.ok).toBe(true);
    const edited = reducer(a, { type: "setPolygonPoints", id: a.polygons[0].id, points: [[0, 0], [1, 0], [0, 1], [-1, 1]] });
    rerender({ s: edited });
    expect(result.current.result).not.toBe(first);
    const second = result.current.result;
    rerender({ s: reducer(a, { type: "setPolygonPoints", id: a.polygons[0].id, points: [[0, 0], [1, 0], [0, 1], [-1, 1]] }) });
    expect(result.current.result).toBe(second);
    rerender({ s: reducer(edited, { type: "updatePolygon", id: a.polygons[0].id, patch: { fillRule: "evenodd" } }) });
    expect(result.current.result).not.toBe(second);
  });
});

describe("path polygons and the frame", () => {
  it("a path edit recomputes the picture", () => {
    let a = reducer(initialState(), { type: "addPolygon" });
    a = reducer(a, { type: "setLayerPolygon", index: 0, polygon: "Polygon 1" });
    a = reducer(a, { type: "setPolygonPath", id: a.polygons[0].id, path: "M0 0 H10 V10 H0 Z" });
    const { result, rerender } = renderHook(({ s }) => useFrameState(s), { initialProps: { s: a } });
    const first = result.current.result;
    rerender({ s: reducer(a, { type: "setPolygonPath", id: a.polygons[0].id, path: "M0 0 H10 V5 H0 Z" }) });
    expect(result.current.result).not.toBe(first);
  });
});
