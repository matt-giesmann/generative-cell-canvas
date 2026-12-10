import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { IMMEDIATE_CELLS, MAX_WAIT_MS, useFrameState } from "./useFrame";
import { initialState, reducer, type EditorState } from "./state/editorState";
import { makeFakeContext } from "./test/fakeCanvas";

/** What the result paints, as the fake context records it: the first fill is the background, "hsl(<hue> ...)". */
const painted = (r: { ok: boolean; draw?: (ctx: CanvasRenderingContext2D) => void }) => {
  const ctx = makeFakeContext();
  if (r.ok) r.draw?.(ctx as unknown as CanvasRenderingContext2D);
  return ctx;
};

const DELAY = 120;

/** 60 x 60 = 3600 cells, above IMMEDIATE_CELLS, with a single cheap layer. */
function big(): EditorState {
  let s = initialState();
  s = reducer(s, { type: "setCols", text: "60" });
  s = reducer(s, { type: "setRows", text: "60" });
  return reducer(s, { type: "removeLayer", index: 1 });
}

const mount = (s: EditorState, delay = DELAY) =>
  renderHook(({ state }) => useFrameState(state, delay), { initialProps: { state: s } });

// Date is faked too: the max-wait measures elapsed time with Date.now().
beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }));
afterEach(() => vi.useRealTimers());

describe("useFrameState", () => {
  it("is a 50 x 50 threshold", () => {
    expect(IMMEDIATE_CELLS).toBe(2500);
  });

  it("computes at once with a delay of 0, even for a large grid", () => {
    const a = big();
    const { result, rerender } = mount(a, 0);
    const first = result.current.result;
    rerender({ state: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(result.current.pending).toBe(false);
    expect(result.current.result).not.toBe(first);
  });

  it("computes a small grid at once even with a delay", () => {
    const a = initialState(); // 20 x 20
    const { result, rerender } = mount(a);
    const first = result.current.result;
    rerender({ state: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(result.current.pending).toBe(false);
    expect(result.current.result).not.toBe(first);
  });

  it("keeps the previous result and reports pending while a large-grid edit waits", () => {
    const a = big();
    const { result, rerender } = mount(a);
    const first = result.current.result;
    expect(first.ok).toBe(true);
    rerender({ state: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(result.current.result).toBe(first);
    expect(result.current.pending).toBe(true);
    act(() => { vi.advanceTimersByTime(DELAY - 1); });
    expect(result.current.pending).toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current.pending).toBe(false);
    expect(result.current.result).not.toBe(first);
    expect(result.current.result.ok).toBe(true);
  });

  it("also waits for plain fields such as the background hue", () => {
    const a = big();
    const { result, rerender } = mount(a);
    rerender({ state: reducer(a, { type: "setBackground", patch: { hue: 10 } }) });
    expect(result.current.pending).toBe(true);
  });

  it("restarts the wait on every edit (trailing debounce)", () => {
    const a = big();
    const { result, rerender } = mount(a);
    const first = result.current.result;
    rerender({ state: reducer(a, { type: "setSeed", seed: 2 }) });
    act(() => { vi.advanceTimersByTime(100); });
    rerender({ state: reducer(a, { type: "setSeed", seed: 3 }) });
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current.pending).toBe(true);
    expect(result.current.result).toBe(first);
    act(() => { vi.advanceTimersByTime(20); });
    expect(result.current.pending).toBe(false);
    expect(result.current.result).not.toBe(first);
  });

  it("keeps the previous error on screen while an edit waits", () => {
    const a = reducer(big(), { type: "setFormula", index: 0, property: "size", text: "nope" });
    const { result, rerender } = mount(a);
    const first = result.current.result;
    expect(first.ok).toBe(false);
    rerender({ state: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(result.current.result).toBe(first);
    expect(result.current.pending).toBe(true);
  });

  it("shows an error for an empty grid size at once (it is cheap)", () => {
    const a = big();
    const { result, rerender } = mount(a);
    rerender({ state: reducer(a, { type: "setCols", text: "" }) });
    expect(result.current.pending).toBe(false);
    expect(result.current.result.ok).toBe(false);
  });

  it("switches to the new result at once when the edit makes the grid small", () => {
    const a = big();
    const { result, rerender } = mount(a);
    rerender({ state: reducer(reducer(a, { type: "setCols", text: "10" }), { type: "setRows", text: "10" }) });
    expect(result.current.pending).toBe(false);
    const r = result.current.result;
    expect(r.ok && r.grid.cols).toBe(10);
  });

  it("does not fall back to an older input after a run of small edits", () => {
    const a = initialState(); // 20 x 20, shown first
    const { result, rerender } = mount(a);
    const b = reducer(a, { type: "setCols", text: "30" }); // 30 x 20: small, computed at once
    rerender({ state: b });
    const c = reducer(b, { type: "setRows", text: "100" }); // 30 x 100 = 3000: large, waits
    rerender({ state: c });
    expect(result.current.pending).toBe(true);
    const r = result.current.result;
    expect(r.ok && r.grid.cols).toBe(30); // the last computed grid, not the first one
    expect(r.ok && r.grid.rows).toBe(20);
  });

  it("does not start a wait when only the selected layer changes", () => {
    const a = big();
    const { result, rerender } = mount(a);
    rerender({ state: reducer(a, { type: "selectLayer", index: 0 }) });
    expect(result.current.pending).toBe(false);
  });

  it("computes at least every MAX_WAIT_MS during a continuous stream of edits, and the final state after it stops", () => {
    const a = big();
    const { result, rerender } = mount(a);
    const hueOf = () => {
      const r = result.current.result;
      return r.ok ? Number(/^hsl\((\d+)/.exec(painted(r).fillStyles[0])?.[1]) : NaN;
    };
    const computed = new Set<unknown>([result.current.result]);
    const hues: number[] = [];
    for (let i = 1; i <= 20; i++) { // an edit every 50 ms for 1 s: the stream never pauses for the 120 ms delay
      rerender({ state: reducer(a, { type: "setBackground", patch: { hue: i } }) });
      act(() => { vi.advanceTimersByTime(50); });
      if (!computed.has(result.current.result)) {
        computed.add(result.current.result);
        hues.push(hueOf());
      }
    }
    expect(MAX_WAIT_MS).toBe(300);
    // Several frames were computed while the stream was still running (without max-wait: none).
    expect(hues.length).toBeGreaterThanOrEqual(3);
    expect(hues.length).toBeLessThanOrEqual(4); // and not one per edit: about every 300 ms
    expect(hues.every((h, i) => i === 0 || h > hues[i - 1])).toBe(true);
    expect(hueOf()).toBeLessThan(20); // the last edit is still waiting
    expect(result.current.pending).toBe(true);
    act(() => { vi.advanceTimersByTime(120); }); // the stream stops: trailing computation
    expect(result.current.pending).toBe(false);
    expect(hueOf()).toBe(20);
  });

  it("starts a new max-wait window after each forced computation", () => {
    const a = big();
    const { result, rerender } = mount(a);
    for (let i = 1; i <= 6; i++) { // 6 edits 50 ms apart: forced at 300 ms
      rerender({ state: reducer(a, { type: "setBackground", patch: { hue: i } }) });
      act(() => { vi.advanceTimersByTime(50); });
    }
    const afterForced = result.current.result;
    rerender({ state: reducer(a, { type: "setBackground", patch: { hue: 99 } }) });
    expect(result.current.result).toBe(afterForced); // not computed at once: a fresh window began
    expect(result.current.pending).toBe(true);
  });

  it("clears its timer on unmount", () => {
    const a = big();
    const { rerender, unmount } = mount(a);
    rerender({ state: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("computes at the target width and recomputes at once when it changes", () => {
    const a = initialState();
    const { result, rerender } = renderHook(({ w }) => useFrameState(a, DELAY, MAX_WAIT_MS, w), { initialProps: { w: 600 } });
    expect(result.current.result.ok && result.current.result.width).toBe(600);
    rerender({ w: 1000 });
    expect(result.current.result.ok && result.current.result.width).toBe(1000);
    expect(result.current.pending).toBe(false);
  });
});

describe("useFrameState: hidden layers", () => {
  it("recomputes when a layer is hidden, but not when only a layer name changes", () => {
    const a = initialState();
    const { result, rerender } = mount(a, 0);
    const first = result.current.result;
    rerender({ state: reducer(a, { type: "setLayerName", index: 0, name: "x" }) });
    expect(result.current.result).toBe(first);
    rerender({ state: reducer(a, { type: "setLayerHidden", index: 0, hidden: true }) });
    expect(result.current.result).not.toBe(first);
    const r = result.current.result;
    // layer 0 is hidden: its cells are not drawn, so there are fewer fills than before
    expect(painted(r).fill.mock.calls.length).toBeLessThan(painted(first).fill.mock.calls.length);
  });
});
