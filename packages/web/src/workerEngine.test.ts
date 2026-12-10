import { describe, expect, it, vi } from "vitest";
import { chooseEngine, createWorkerEngine } from "./workerEngine";
import type { CanvasResult } from "./canvasJob";
import { initialState } from "./state/editorState";
import { FakeWorker } from "./test/fakeWorker";

const input = initialState();
const req = (n = 600) => ({ input, targetWidth: n, visible: undefined });

function setup() {
  const worker = new FakeWorker();
  const results: { token: string; result: CanvasResult }[] = [];
  const onFailure = vi.fn();
  const engine = createWorkerEngine<string>({ makeWorker: () => worker, onResult: (token, result) => results.push({ token, result }), onFailure });
  return { worker, results, onFailure, engine };
}

describe("createWorkerEngine", () => {
  it("posts the first job at once, with an id, and delivers its answer with the token", () => {
    const { worker, results, engine } = setup();
    engine.submit(req(700), "a");
    expect(worker.posted).toHaveLength(1);
    expect(worker.posted[0]).toMatchObject({ targetWidth: 700, input });
    worker.reply(worker.posted[0].id);
    expect(results.map((r) => r.token)).toEqual(["a"]);
    expect(results[0].result).toMatchObject({ ok: true, width: 40, height: 30, svgBytes: 100 });
  });

  it("draw blits the bitmap", () => {
    const { worker, results, engine } = setup();
    engine.submit(req(), "a");
    const bitmap = worker.reply(worker.posted[0].id);
    const ctx = { drawImage: vi.fn() };
    const r = results[0].result;
    if (!r.ok) throw new Error("must be ok");
    r.draw(ctx as unknown as CanvasRenderingContext2D);
    expect(ctx.drawImage).toHaveBeenCalledWith(bitmap, 0, 0);
  });

  it("release closes the bitmap; drawing after that does nothing instead of throwing", () => {
    const { worker, results, engine } = setup();
    engine.submit(req(), "a");
    const bitmap = worker.reply(worker.posted[0].id);
    const r = results[0].result;
    if (!r.ok) throw new Error("must be ok");
    r.release?.();
    r.release?.(); // idempotent
    expect((bitmap as unknown as { closed?: boolean }).closed).toBe(true);
    const ctx = { drawImage: vi.fn() };
    expect(() => r.draw(ctx as unknown as CanvasRenderingContext2D)).not.toThrow();
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });

  it("an error answer comes through as an error result, without the id", () => {
    const { worker, results, engine } = setup();
    engine.submit(req(), "a");
    worker.reply(worker.posted[0].id, { ok: false, error: "layer 1: nope" });
    expect(results[0].result).toEqual({ ok: false, error: "layer 1: nope" });
  });

  it("while a job runs only the newest waits, and it is posted when the answer arrives (latest wins)", () => {
    const { worker, results, engine } = setup();
    engine.submit(req(), "a");
    engine.submit(req(), "b");
    engine.submit(req(), "c");
    expect(worker.posted).toHaveLength(1);
    worker.reply(worker.posted[0].id);
    expect(results.map((r) => r.token)).toEqual(["a"]); // the answer in flight is still delivered
    expect(worker.posted).toHaveLength(2);
    worker.reply(worker.posted[1].id);
    expect(results.map((r) => r.token)).toEqual(["a", "c"]); // b was never computed
    expect(worker.posted).toHaveLength(2);
    expect(new Set(worker.posted.map((j) => j.id)).size).toBe(2);
  });

  it("ignores an answer whose id is not the one in flight, and closes its bitmap", () => {
    const { worker, results, engine } = setup();
    engine.submit(req(), "a");
    const stray = worker.reply(worker.posted[0].id + 99);
    expect(results).toEqual([]);
    expect((stray as unknown as { closed?: boolean }).closed).toBe(true);
    worker.reply(worker.posted[0].id);
    expect(results).toHaveLength(1);
  });

  it("a worker error reports failure once, terminates the worker, and later jobs are not posted", () => {
    const { worker, onFailure, engine } = setup();
    engine.submit(req(), "a");
    worker.fail();
    worker.fail();
    expect(onFailure).toHaveBeenCalledTimes(1);
    expect(worker.terminated).toBe(true);
    engine.submit(req(), "b");
    expect(worker.posted).toHaveLength(1);
  });

  it("a worker that cannot be created is a failure", () => {
    const onFailure = vi.fn();
    const engine = createWorkerEngine<string>({ makeWorker: () => { throw new Error("no worker"); }, onResult: vi.fn(), onFailure });
    expect(onFailure).toHaveBeenCalledTimes(1);
    engine.submit(req(), "a"); // harmless
    engine.dispose();
  });

  it("dispose terminates the worker and drops later answers", () => {
    const { worker, results, engine } = setup();
    engine.submit(req(), "a");
    engine.dispose();
    expect(worker.terminated).toBe(true);
    worker.reply(worker.posted[0].id);
    expect(results).toEqual([]);
  });
});

describe("chooseEngine", () => {
  const canvas2d = class { getContext() { return {}; } };
  const noContext = class { getContext() { return null; } };
  it("uses the worker engine when Worker and a 2d OffscreenCanvas exist", () => {
    expect(chooseEngine({ Worker: class {}, OffscreenCanvas: canvas2d })).not.toBeNull();
  });
  it("uses the sync engine without Worker, without OffscreenCanvas, or without a 2d context", () => {
    expect(chooseEngine({ OffscreenCanvas: canvas2d })).toBeNull();
    expect(chooseEngine({ Worker: class {} })).toBeNull();
    expect(chooseEngine({ Worker: class {}, OffscreenCanvas: noContext })).toBeNull();
    expect(chooseEngine({ Worker: class {}, OffscreenCanvas: class { constructor() { throw new Error("x"); } } })).toBeNull();
  });
  it("is the sync engine in this test environment (jsdom has no Worker)", () => {
    expect(chooseEngine()).toBeNull();
  });
});
