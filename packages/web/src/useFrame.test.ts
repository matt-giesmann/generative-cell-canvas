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
