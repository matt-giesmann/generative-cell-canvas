import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { MAX_WAIT_MS, useFrameState } from "./useFrame";
import { initialState, reducer, type EditorState } from "./state/editorState";
import { FakeWorker } from "./test/fakeWorker";

const DELAY = 120;
const seed = (s: EditorState, n: number) => reducer(s, { type: "setSeed", seed: n });
/** 60 x 60 = 3600 cells, above the debounce threshold. */
const big = () => reducer(reducer(initialState(), { type: "setCols", text: "60" }), { type: "setRows", text: "60" });

function mount(start: EditorState, width = 600) {
  const workers: FakeWorker[] = [];
  const engine = { makeWorker: () => { const w = new FakeWorker(); workers.push(w); return w; } };
  const view = renderHook(({ state, w }) => useFrameState(state, DELAY, MAX_WAIT_MS, w, engine), { initialProps: { state: start, w: width } });
  return { ...view, workers, worker: () => workers[workers.length - 1] };
}

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }));
afterEach(() => vi.useRealTimers());

describe("useFrameState with the worker engine", () => {
  it("shows the first picture at once (computed here, not pending) and posts nothing for it", () => {
    const { result, worker } = mount(initialState());
    expect(result.current.result.ok).toBe(true);
    expect(result.current.pending).toBe(false);
    expect(worker().posted).toEqual([]);
  });

  it("an edit posts a job, keeps the previous result and says pending until the answer arrives", () => {
    const a = initialState();
    const { result, rerender, worker } = mount(a);
    const first = result.current.result;
    rerender({ state: seed(a, 5), w: 600 });
    expect(worker().posted).toHaveLength(1);
    expect(worker().posted[0]).toMatchObject({ targetWidth: 600 });
    expect(worker().posted[0].input.seed).toBe(5);
    expect(result.current.pending).toBe(true);
    expect(result.current.result).toBe(first);
    act(() => { worker().reply(worker().posted[0].id); });
    expect(result.current.pending).toBe(false);
    expect(result.current.result).not.toBe(first);
    expect(result.current.result).toMatchObject({ ok: true, width: 40, height: 30 });
  });

  it("closes the bitmap of a picture once a newer good one has replaced it, and the last one on unmount", () => {
    const a = initialState();
    const { rerender, worker, unmount } = mount(a);
    rerender({ state: seed(a, 5), w: 600 });
    let first!: ImageBitmap;
    act(() => { first = worker().reply(worker().posted[0].id); });
    expect((first as unknown as { closed?: boolean }).closed).toBeUndefined();
    rerender({ state: seed(a, 6), w: 600 });
    let second!: ImageBitmap;
    act(() => { second = worker().reply(worker().posted[1].id); });
    expect((first as unknown as { closed?: boolean }).closed).toBe(true);
    expect((second as unknown as { closed?: boolean }).closed).toBeUndefined();
    unmount();
    expect((second as unknown as { closed?: boolean }).closed).toBe(true);
  });

  it("a failed answer in between does not close the last good picture", () => {
    const a = initialState();
    const { rerender, worker } = mount(a);
    rerender({ state: seed(a, 5), w: 600 });
    let first!: ImageBitmap;
    act(() => { first = worker().reply(worker().posted[0].id); });
    rerender({ state: seed(a, 6), w: 600 });
    act(() => { worker().reply(worker().posted[1].id, { ok: false, error: "layer 1: nope" }); });
    expect((first as unknown as { closed?: boolean }).closed).toBeUndefined();
  });

  it("does not debounce a large grid: the job is posted at once", () => {
    const a = big();
    const { rerender, worker } = mount(a);
    rerender({ state: seed(a, 2), w: 600 });
    expect(worker().posted).toHaveLength(1);
  });

  it("sends the spotlight with the job and keeps it out of the image input", () => {
    const a = initialState();
    const { rerender, worker } = mount(a);
    rerender({ state: reducer(a, { type: "toggleSpotlight", index: 1 }), w: 600 });
    expect(worker().posted[0].visible).toEqual([1]);
    expect(Object.keys(worker().posted[0].input)).not.toContain("spotlight");
  });

  it("a layer rename or tab switch posts nothing", () => {
    const a = initialState();
    const { rerender, worker } = mount(a);
    rerender({ state: reducer(a, { type: "setLayerName", index: 0, name: "x" }), w: 600 });
    rerender({ state: reducer(a, { type: "selectLayer", index: 1 }), w: 600 });
    expect(worker().posted).toEqual([]);
  });

  it("a new target width posts a job", () => {
    const a = initialState();
    const { rerender, worker } = mount(a);
    rerender({ state: a, w: 1000 });
    expect(worker().posted[0].targetWidth).toBe(1000);
  });

  it("latest wins: edits during a running job collapse into one more job, pending until it is answered", () => {
    const a = initialState();
    const { result, rerender, worker } = mount(a);
    rerender({ state: seed(a, 2), w: 600 });
    rerender({ state: seed(a, 3), w: 600 });
    rerender({ state: seed(a, 4), w: 600 });
    expect(worker().posted).toHaveLength(1);
    act(() => { worker().reply(worker().posted[0].id); });
    expect(result.current.pending).toBe(true); // the answer shown is for seed 2; seed 4 is still to come
    expect(worker().posted).toHaveLength(2);
    expect(worker().posted[1].input.seed).toBe(4);
    const shownForTwo = result.current.result;
    act(() => { worker().reply(worker().posted[1].id); });
    expect(result.current.pending).toBe(false);
    expect(result.current.result).not.toBe(shownForTwo);
  });

  it("ignores an answer with an unknown id", () => {
    const a = initialState();
    const { result, rerender, worker } = mount(a);
    rerender({ state: seed(a, 2), w: 600 });
    const first = result.current.result;
    act(() => { worker().reply(9999); });
    expect(result.current.result).toBe(first);
    expect(result.current.pending).toBe(true);
  });

  it("shows an error answer, keeps it until the next answer, then recovers", () => {
    const a = initialState();
    const { result, rerender, worker } = mount(a);
    rerender({ state: reducer(a, { type: "setFormula", index: 0, property: "size", text: "nope(" }), w: 600 });
    act(() => { worker().reply(worker().posted[0].id, { ok: false, error: "layer 1: nope" }); });
    expect(result.current.result).toEqual({ ok: false, error: "layer 1: nope" });
    expect(result.current.pending).toBe(false);
    rerender({ state: seed(a, 7), w: 600 });
    expect(result.current.result.ok).toBe(false); // the previous error stays until the new answer
    expect(result.current.pending).toBe(true);
    act(() => { worker().reply(worker().posted[1].id); });
    expect(result.current.result.ok).toBe(true);
  });

  it("falls back to evaluating here when the worker fails, for the current input and later edits (with the debounce)", () => {
    const a = big();
    const { result, rerender, worker } = mount(a);
    const b = seed(a, 2);
    rerender({ state: b, w: 600 });
    expect(result.current.pending).toBe(true);
    act(() => { worker().fail(); });
    expect(worker().terminated).toBe(true);
    expect(result.current.pending).toBe(false);
    expect(result.current.result.ok).toBe(true); // computed here for seed 2
    const c = seed(a, 3);
    rerender({ state: c, w: 600 });
    expect(worker().posted).toHaveLength(1); // nothing more goes to the dead worker
    expect(result.current.pending).toBe(true); // the sync engine's debounce for a large grid
    act(() => { vi.advanceTimersByTime(DELAY); });
    expect(result.current.pending).toBe(false);
  });

  it("terminates the worker on unmount", () => {
    const { unmount, worker } = mount(initialState());
    const w = worker();
    unmount();
    expect(w.terminated).toBe(true);
  });
});

describe("useFrameState engine choice", () => {
  it("evaluates here when told there is no worker engine", () => {
    const a = initialState();
    const { result, rerender } = renderHook(({ state }) => useFrameState(state, 0, MAX_WAIT_MS, 600, null), { initialProps: { state: a } });
    const first = result.current.result;
    rerender({ state: seed(a, 5) });
    expect(result.current.result).not.toBe(first);
    expect(result.current.pending).toBe(false);
  });
});
