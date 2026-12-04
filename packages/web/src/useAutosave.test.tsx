import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { act } from "@testing-library/react";
import { AUTOSAVE_DELAY_MS, useAutosave } from "./useAutosave";
import { createPresetStore } from "./storage/presetStore";
import { MemoryStorage } from "./test/memoryStorage";
import { initialState, reducer, type EditorState } from "./state/editorState";
import { toPreset } from "./state/toPreset";

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => vi.useRealTimers());

const setup = (state: EditorState, mem = new MemoryStorage()) => {
  const store = createPresetStore(mem);
  const hook = renderHook(({ s }) => useAutosave(s, store), { initialProps: { s: state } });
  return { store, mem, ...hook };
};

describe("useAutosave", () => {
  it("writes the draft AUTOSAVE_DELAY_MS after the state settles", () => {
    const { store } = setup(initialState());
    act(() => { vi.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1); });
    expect(store.loadDraft().preset).toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    const draft = store.loadDraft().preset;
    const expected = toPreset(initialState());
    expect(expected.ok && draft).toEqual(expected.ok ? expected.preset : null);
  });

  it("restarts the wait on each change and saves the latest state", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    act(() => { vi.advanceTimersByTime(300); });
    rerender({ s: reducer(a, { type: "setSeed", seed: 5 }) });
    act(() => { vi.advanceTimersByTime(300); });
    expect(store.loadDraft().preset).toBeNull();
    act(() => { vi.advanceTimersByTime(200); });
    expect(store.loadDraft().preset?.seed).toBe(5);
  });

  it("does not write on every change (a burst of edits writes once)", () => {
    const a = initialState();
    const { mem, rerender } = setup(a);
    const spy = vi.spyOn(mem, "setItem");
    let s = a;
    for (let i = 1; i <= 20; i++) {
      s = reducer(s, { type: "setSeed", seed: i });
      rerender({ s });
      act(() => { vi.advanceTimersByTime(50); });
    }
    expect(spy).not.toHaveBeenCalled();
    act(() => { vi.advanceTimersByTime(AUTOSAVE_DELAY_MS); });
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("does not restart for a change that is not part of the image (selected layer)", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    act(() => { vi.advanceTimersByTime(300); });
    rerender({ s: reducer(a, { type: "selectLayer", index: 1 }) });
    act(() => { vi.advanceTimersByTime(200); });
    expect(store.loadDraft().preset).not.toBeNull();
  });

  it("saves at once when the page is being hidden", () => {
    const { store } = setup(initialState());
    window.dispatchEvent(new Event("pagehide"));
    expect(store.loadDraft().preset).not.toBeNull();
  });

  it("skips a state that cannot be a preset and keeps the last good draft", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    act(() => { vi.advanceTimersByTime(AUTOSAVE_DELAY_MS); });
    rerender({ s: reducer(a, { type: "setCols", text: "" }) });
    act(() => { vi.advanceTimersByTime(AUTOSAVE_DELAY_MS); });
    expect(store.loadDraft().preset?.grid.cols).toBe(20);
  });

  it("flushes a pending write on unmount, then stops listening", () => {
    const { store, mem, unmount } = setup(initialState());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(store.loadDraft().preset).not.toBeNull();
    mem.data.clear();
    window.dispatchEvent(new Event("pagehide"));
    expect(store.loadDraft().preset).toBeNull();
  });

  it("does not write again on unmount when nothing changed since the last write", () => {
    const { mem, unmount } = setup(initialState());
    act(() => { vi.advanceTimersByTime(AUTOSAVE_DELAY_MS); });
    const spy = vi.spyOn(mem, "setItem");
    unmount();
    expect(spy).not.toHaveBeenCalled();
  });

  it("never throws when storage is full or blocked", () => {
    const mem = new MemoryStorage();
    mem.failWrites = true;
    const { unmount } = setup(initialState(), mem);
    expect(() => {
      act(() => { vi.advanceTimersByTime(AUTOSAVE_DELAY_MS); });
      window.dispatchEvent(new Event("pagehide"));
      unmount();
    }).not.toThrow();
  });
});
