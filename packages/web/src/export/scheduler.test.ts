import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { scheduler } from "./scheduler";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("scheduler.nextPaint", () => {
  it("waits for an animation frame, then one more tick", async () => {
    let frame: (() => void) | undefined;
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => { frame = cb; return 1; });
    let done = false;
    void scheduler.nextPaint().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(50);
    expect(done).toBe(false); // no frame yet
    frame!();
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });

  it("does not wait forever in a background tab (no animation frames): a fallback timer resolves it", async () => {
    vi.stubGlobal("requestAnimationFrame", () => 1); // never calls back
    let done = false;
    void scheduler.nextPaint().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(99);
    expect(done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toBe(true);
  });

  it("works without requestAnimationFrame", async () => {
    vi.stubGlobal("requestAnimationFrame", undefined);
    let done = false;
    void scheduler.nextPaint().then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(0);
    expect(done).toBe(true);
  });
});
