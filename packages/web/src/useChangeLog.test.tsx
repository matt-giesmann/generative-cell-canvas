import { StrictMode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useChangeLog } from "./useChangeLog";
import { initialState, reducer, type Action, type EditorState } from "./state/editorState";
import type { CanvasResult as FrameResult } from "./canvasJob";

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => vi.useRealTimers());

const OK = { ok: true } as unknown as FrameResult;
const BAD: FrameResult = { ok: false, error: "Unknown name: q" };
const seed = (s: EditorState, n: number, a: Action = { type: "setSeed", seed: n }) => reducer(s, a);
const advance = (ms: number) => act(() => { vi.advanceTimersByTime(ms); });

interface Props { s: EditorState; r: FrameResult }
const setup = (opts?: Parameters<typeof useChangeLog>[2], strict = false) => {
  const a = initialState();
  const hook = renderHook(({ s, r }: Props) => useChangeLog(s, r, opts), {
    initialProps: { s: a, r: OK } as Props,
    ...(strict ? { wrapper: StrictMode } : {}),
  });
  return { a, ...hook };
};
const agentSeed = (s: EditorState, n: number) =>
  reducer(s, { type: "applyAgentEdits", requestId: "r", edits: [{ op: "setSeed", seed: n }] });

describe("useChangeLog", () => {
  it("records a polygon change and one entry for a rename that rewrites a layer", () => {
    const { a, result, rerender } = setup();
    let s = reducer(reducer(a, { type: "addPolygon" }), { type: "setLayerPolygon", index: 0, polygon: "Polygon 1" });
    rerender({ s, r: OK });
    advance(1000);
    expect(result.current.entries).toHaveLength(1);
    s = reducer(s, { type: "renamePolygon", id: s.polygons[0].id, name: "Star" });
    rerender({ s, r: OK });
    advance(1000);
    expect(result.current.entries).toHaveLength(2);
    expect(result.current.entries[1].changes).toEqual([{ label: "Polygon Polygon 1 -> Star", before: "Polygon 1", after: "Star" }]);
  });

  it("does not record the initial state", () => {
    const { result } = setup();
    advance(5000);
    expect(result.current.entries).toEqual([]);
  });

  it("records a user edit once it has settled for settleMs", () => {
    const { a, result, rerender } = setup();
    rerender({ s: seed(a, 5), r: OK });
    advance(999);
    expect(result.current.entries).toHaveLength(0);
    advance(1);
    expect(result.current.entries).toHaveLength(1);
    const e = result.current.entries[0];
    expect(e.source).toBe("user");
    expect(e.changes).toEqual([{ label: "Seed", before: String(a.seed), after: "5" }]);
  });

  it("restarts the timer on each change and records ONE entry from baseline to latest", () => {
    const { a, result, rerender } = setup();
    const b0 = seed(a, 5);
    rerender({ s: b0, r: OK });
    advance(900);
    const b = seed(b0, 6);
    rerender({ s: b, r: OK });
    advance(900);
    expect(result.current.entries).toHaveLength(0);
    advance(100);
    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0].changes).toEqual([{ label: "Seed", before: String(a.seed), after: "6" }]);
  });

  it("uses the baseline of the last entry for the next diff", () => {
    const { a, result, rerender } = setup();
    const b = seed(a, 5);
    rerender({ s: b, r: OK });
    advance(1000);
    rerender({ s: seed(b, 7), r: OK });
    advance(1000);
    expect(result.current.entries.map((e) => e.changes[0].after)).toEqual(["5", "7"]);
    expect(result.current.entries[1].changes[0].before).toBe("5");
  });

  it("skips an edit that was reverted before it settled", () => {
    const { a, result, rerender } = setup();
    const b = seed(a, 5);
    rerender({ s: b, r: OK });
    advance(500);
    rerender({ s: seed(b, a.seed), r: OK });
    advance(2000);
    expect(result.current.entries).toEqual([]);
  });

  it("records an agent change at once", () => {
    const { a, result, rerender } = setup();
    rerender({ s: agentSeed(a, 9), r: OK });
    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0].source).toBe("agent");
  });

  it("flushes a pending user edit as its own entry before an agent change", () => {
    const { a, result, rerender } = setup();
    const b = seed(a, 5);
    rerender({ s: b, r: OK });
    advance(300);
    rerender({ s: agentSeed(b, 9), r: OK });
    const [u, g] = result.current.entries;
    expect(u.source).toBe("user");
    expect(u.changes).toEqual([{ label: "Seed", before: String(a.seed), after: "5" }]);
    expect(g.source).toBe("agent");
    expect(g.changes).toEqual([{ label: "Seed", before: "5", after: "9" }]);
    advance(5000);
    expect(result.current.entries).toHaveLength(2);
  });

  it("records load and undo sources immediately", () => {
    const { a, result, rerender } = setup();
    const b = reducer(a, { type: "loadScene", scene: { background: { hue: 1, saturation: 2, lightness: 3 }, layers: [{ shape: "polygon" }] } });
    rerender({ s: b, r: OK });
    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0].source).toBe("load");
    const c = agentSeed(b, 9);
    rerender({ s: c, r: OK });
    rerender({ s: reducer(c, { type: "undoAgent" }), r: OK });
    expect(result.current.entries.map((e) => e.source)).toEqual(["load", "agent", "undo"]);
  });

  it("caps the log, dropping the oldest", () => {
    const { a, result, rerender } = setup({ max: 3 });
    let s = a;
    for (let i = 1; i <= 5; i++) {
      s = seed(s, 100 + i);
      rerender({ s, r: OK });
      advance(1000);
    }
    expect(result.current.entries.map((e) => e.changes[0].after)).toEqual(["103", "104", "105"]);
  });

  it("defaults the cap to 200", () => {
    const { a, result, rerender } = setup();
    let s = a;
    for (let i = 1; i <= 205; i++) {
      s = seed(s, 1000 + i);
      rerender({ s, r: OK });
      advance(1000);
    }
    expect(result.current.entries).toHaveLength(200);
    expect(result.current.entries[0].changes[0].after).toBe("1006");
  });

  it("clear() empties the log and keeps the baseline", () => {
    const { a, result, rerender } = setup();
    const b = seed(a, 5);
    rerender({ s: b, r: OK });
    advance(1000);
    act(() => result.current.clear());
    expect(result.current.entries).toEqual([]);
    rerender({ s: seed(b, 6), r: OK });
    advance(1000);
    expect(result.current.entries[0].changes[0].before).toBe("5");
  });

  it("annotates the entry with the formula error when the result is not ok at record time", () => {
    const { a, result, rerender } = setup();
    const b = seed(a, 5);
    rerender({ s: b, r: OK });
    rerender({ s: b, r: BAD });
    advance(1000);
    expect(result.current.entries[0].error).toBe("Unknown name: q");
    rerender({ s: seed(b, 6), r: OK });
    advance(1000);
    expect(result.current.entries[1].error).toBeUndefined();
  });

  it("uses the injected clock", () => {
    const { a, result, rerender } = setup({ now: () => 4242 });
    rerender({ s: seed(a, 5), r: OK });
    advance(1000);
    expect(result.current.entries[0].at).toBe(4242);
  });

  it("honours settleMs", () => {
    const { a, result, rerender } = setup({ settleMs: 50 });
    rerender({ s: seed(a, 5), r: OK });
    advance(50);
    expect(result.current.entries).toHaveLength(1);
  });

  it("gives entries unique ids", () => {
    const { a, result, rerender } = setup();
    const b = seed(a, 5);
    rerender({ s: b, r: OK });
    advance(1000);
    rerender({ s: seed(b, 6), r: OK });
    advance(1000);
    const ids = result.current.entries.map((e) => e.id);
    expect(new Set(ids).size).toBe(2);
  });

  it("clears the timer on unmount (nothing recorded, nothing pending)", () => {
    const { a, rerender, unmount } = setup();
    rerender({ s: seed(a, 5), r: OK });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("re-rendering with the same state does not record or loop", () => {
    const { a, result, rerender } = setup();
    const b = seed(a, 5);
    for (let i = 0; i < 5; i++) rerender({ s: b, r: OK });
    advance(1000);
    expect(result.current.entries).toHaveLength(1);
  });

  it("records exactly one entry under StrictMode", () => {
    const { a, result, rerender } = setup(undefined, true);
    expect(result.current.entries).toEqual([]);
    const b = seed(a, 5);
    rerender({ s: b, r: OK });
    advance(1000);
    expect(result.current.entries).toHaveLength(1);
    rerender({ s: agentSeed(b, 9), r: OK });
    expect(result.current.entries).toHaveLength(2);
  });
});

describe("useChangeLog: hidden and spotlight", () => {
  it("records a hide as one entry and records no entry for spotlight changes", () => {
    const { a, result, rerender } = setup();
    const spot = reducer(a, { type: "toggleSpotlight", index: 0 });
    rerender({ s: spot, r: OK });
    advance(5000);
    rerender({ s: reducer(spot, { type: "clearSpotlight" }), r: OK });
    advance(5000);
    expect(result.current.entries).toEqual([]);
    const hidden = reducer(spot, { type: "setLayerHidden", index: 0, hidden: true });
    rerender({ s: hidden, r: OK });
    advance(1000);
    expect(result.current.entries).toHaveLength(1);
    expect(result.current.entries[0].changes).toEqual([{ label: "Layer 1 · hidden", before: "no", after: "yes" }]);
  });
});
