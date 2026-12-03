import { describe, it, expect } from "vitest";
import { renderHook } from "@testing-library/react";
import { useFrame } from "./useFrame";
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
