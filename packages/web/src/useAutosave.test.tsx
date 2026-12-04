import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { SHIPPED_PRESETS } from "@gcc/core";
import { act } from "@testing-library/react";
import { AUTOSAVE_DELAY_MS, AUTOSAVE_MAX_WAIT_MS, useAutosave } from "./useAutosave";
import { createPresetStore, DRAFT_KEY } from "./storage/presetStore";
import { MemoryStorage } from "./test/memoryStorage";
import { initialState, reducer, type EditorState } from "./state/editorState";
import { toPreset } from "./state/toPreset";

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => vi.useRealTimers());

const setup = (state: EditorState, mem = new MemoryStorage(), strict = false) => {
  const store = createPresetStore(mem);
  const hook = renderHook(({ s }) => useAutosave(s, store), {
    initialProps: { s: state },
    ...(strict ? { wrapper: StrictMode } : {}),
  });
  return { store, mem, ...hook };
};
const seeded = (seed: number) => reducer(initialState(), { type: "setSeed", seed });
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

describe("useAutosave", () => {
  it("writes the draft AUTOSAVE_DELAY_MS after a change settles", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    const b = reducer(a, { type: "setSeed", seed: 5 });
    rerender({ s: b });
    advance(AUTOSAVE_DELAY_MS - 1);
    expect(store.loadDraft().preset).toBeNull();
    advance(1);
    const expected = toPreset(b);
    expect(expected.ok && store.loadDraft().preset).toEqual(expected.ok ? expected.preset : null);
  });

  it("writes nothing at mount, after the delay, or on unmount when nothing changed", () => {
    const { mem, unmount } = setup(initialState());
    advance(AUTOSAVE_DELAY_MS * 3);
    unmount();
    expect(mem.data.has(DRAFT_KEY)).toBe(false);
  });

  it("leaves an existing (here unreadable) draft alone until the user edits", () => {
    const mem = new MemoryStorage();
    mem.setItem(DRAFT_KEY, "{ nope");
    const { unmount } = setup(initialState(), mem);
    advance(AUTOSAVE_DELAY_MS * 3);
    window.dispatchEvent(new Event("pagehide"));
    unmount();
    expect(mem.data.get(DRAFT_KEY)).toBe("{ nope");
  });

  it("under StrictMode writes nothing at mount, then saves a real change", () => {
    const a = initialState();
    const { mem, store, rerender } = setup(a, new MemoryStorage(), true);
    advance(AUTOSAVE_DELAY_MS * 3);
    expect(mem.data.has(DRAFT_KEY)).toBe(false);
    rerender({ s: reducer(a, { type: "setSeed", seed: 8 }) });
    advance(AUTOSAVE_DELAY_MS);
    expect(store.loadDraft().preset?.seed).toBe(8);
  });

  it("does not re-serialise a restored draft (it would be clamped to 100 columns)", () => {
    const mem = new MemoryStorage();
    const store = createPresetStore(mem);
    const big = { ...SHIPPED_PRESETS[0], grid: { kind: "square" as const, cols: 150, rows: 3 } };
    expect(store.saveDraft(big)).toBe(true);
    const before = mem.data.get(DRAFT_KEY);
    const restored = store.loadDraft().preset!;
    const { unmount } = setup(initialState(restored), mem);
    advance(AUTOSAVE_DELAY_MS * 3);
    unmount();
    expect(mem.data.get(DRAFT_KEY)).toBe(before);
  });

  it("restarts the wait on each change and saves the latest state", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    rerender({ s: reducer(a, { type: "setSeed", seed: 4 }) });
    advance(300);
    rerender({ s: reducer(a, { type: "setSeed", seed: 5 }) });
    advance(300);
    expect(store.loadDraft().preset).toBeNull();
    advance(200);
    expect(store.loadDraft().preset?.seed).toBe(5);
  });

  it("does not write on every change (a short burst of edits writes once)", () => {
    const a = initialState();
    const { mem, rerender } = setup(a);
    const spy = vi.spyOn(mem, "setItem");
    let s = a;
    for (let i = 1; i <= 10; i++) {
      s = reducer(s, { type: "setSeed", seed: i });
      rerender({ s });
      advance(50);
    }
    expect(spy).not.toHaveBeenCalled();
    advance(AUTOSAVE_DELAY_MS);
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it("still writes under continuous edits (max wait), and the final state after they stop", () => {
    const a = initialState();
    const { mem, store, rerender } = setup(a);
    const spy = vi.spyOn(mem, "setItem");
    let s = a;
    for (let i = 1; i <= 50; i++) { // an edit every 100 ms for 5 s
      s = reducer(s, { type: "setSeed", seed: i });
      rerender({ s });
      advance(100);
    }
    expect(spy.mock.calls.length).toBeGreaterThanOrEqual(2);
    expect(spy.mock.calls.length).toBeLessThanOrEqual(3);
    advance(AUTOSAVE_MAX_WAIT_MS); // stream stopped
    expect(store.loadDraft().preset?.seed).toBe(50);
  });

  it("does not restart for a change that is not part of the image (selected layer)", () => {
    const a = seeded(3);
    const { store, rerender } = setup(a);
    rerender({ s: reducer(a, { type: "setSeed", seed: 6 }) });
    advance(300);
    rerender({ s: reducer(reducer(a, { type: "setSeed", seed: 6 }), { type: "selectLayer", index: 1 }) });
    advance(200);
    expect(store.loadDraft().preset?.seed).toBe(6);
  });

  it("saves a change at once when the page is being hidden", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    expect(store.loadDraft().preset).toBeNull();
    rerender({ s: reducer(a, { type: "setSeed", seed: 9 }) });
    window.dispatchEvent(new Event("pagehide"));
    expect(store.loadDraft().preset?.seed).toBe(9);
  });

  it("saves a change at once when the tab becomes hidden, but not when it becomes visible", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    rerender({ s: reducer(a, { type: "setSeed", seed: 9 }) });
    const state = vi.spyOn(document, "visibilityState", "get");
    state.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(store.loadDraft().preset).toBeNull();
    state.mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(store.loadDraft().preset?.seed).toBe(9);
    state.mockRestore();
  });

  it("skips a state that cannot be a preset and keeps the last good draft", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    const good = reducer(a, { type: "setSeed", seed: 2 });
    rerender({ s: good });
    advance(AUTOSAVE_DELAY_MS);
    rerender({ s: reducer(good, { type: "setCols", text: "" }) });
    advance(AUTOSAVE_MAX_WAIT_MS);
    expect(store.loadDraft().preset?.grid.cols).toBe(20);
    expect(store.loadDraft().preset?.seed).toBe(2);
  });

  it("reports why a scene is not saved, except while grid size text is being typed", () => {
    const a = initialState();
    const { result, rerender } = setup(a);
    expect(result.current).toBeNull();
    const tooLong = reducer(a, { type: "setFormula", index: 0, property: "size", text: "1".repeat(2001) });
    rerender({ s: tooLong });
    advance(AUTOSAVE_DELAY_MS);
    expect(result.current).toMatch(/^Scene not autosaved: .*too long/);
    rerender({ s: reducer(tooLong, { type: "setCols", text: "" }) });
    advance(AUTOSAVE_DELAY_MS);
    expect(result.current).toBeNull();
    rerender({ s: reducer(a, { type: "setSeed", seed: 3 }) });
    advance(AUTOSAVE_DELAY_MS);
    expect(result.current).toBeNull();
  });

  it("flushes a pending change on unmount, then stops listening", () => {
    const a = initialState();
    const { store, mem, rerender, unmount } = setup(a);
    rerender({ s: reducer(a, { type: "setSeed", seed: 4 }) });
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    expect(store.loadDraft().preset?.seed).toBe(4);
    mem.data.clear();
    window.dispatchEvent(new Event("pagehide"));
    document.dispatchEvent(new Event("visibilitychange"));
    expect(store.loadDraft().preset).toBeNull();
  });

  it("does not write again on unmount when nothing changed since the last write", () => {
    const a = initialState();
    const { mem, rerender, unmount } = setup(a);
    rerender({ s: reducer(a, { type: "setSeed", seed: 4 }) });
    advance(AUTOSAVE_DELAY_MS);
    const spy = vi.spyOn(mem, "setItem");
    unmount();
    expect(spy).not.toHaveBeenCalled();
  });

  it("never throws when storage is full or blocked", () => {
    const a = initialState();
    const mem = new MemoryStorage();
    mem.failWrites = true;
    const { rerender, unmount } = setup(a, mem);
    rerender({ s: reducer(a, { type: "setSeed", seed: 4 }) });
    expect(() => {
      advance(AUTOSAVE_DELAY_MS);
      window.dispatchEvent(new Event("pagehide"));
      unmount();
    }).not.toThrow();
  });

  it("keeps the change pending when the write fails, and saves it once storage recovers", () => {
    const a = initialState();
    const mem = new MemoryStorage();
    mem.failWrites = true;
    const { store, rerender } = setup(a, mem);
    rerender({ s: reducer(a, { type: "setSeed", seed: 4 }) });
    advance(AUTOSAVE_DELAY_MS);
    expect(store.loadDraft().preset).toBeNull();
    mem.failWrites = false;
    window.dispatchEvent(new Event("pagehide")); // the retry
    expect(store.loadDraft().preset?.seed).toBe(4);
  });
});
