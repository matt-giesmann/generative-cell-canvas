import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { SIZE } from "./evaluate";
import { PREVIEW_DEBOUNCE_MS, usePreviewWidth } from "./usePreviewWidth";

let observers: FakeObserver[] = [];
class FakeObserver {
  disconnected = false;
  constructor(public cb: ResizeObserverCallback) { observers.push(this); }
  observe() {}
  unobserve() {}
  disconnect() { this.disconnected = true; }
  fire(width: number) { this.cb([{ contentRect: { width } } as ResizeObserverEntry], this as unknown as ResizeObserver); }
}

beforeEach(() => {
  observers = [];
  vi.useFakeTimers();
  vi.stubGlobal("ResizeObserver", FakeObserver);
  vi.stubGlobal("devicePixelRatio", 2);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const mount = (enabled: boolean) => {
  const ref = { current: document.createElement("div") };
  return renderHook(({ on }) => usePreviewWidth(ref, on), { initialProps: { on: enabled } });
};

describe("usePreviewWidth", () => {
  it("stays at SIZE and observes nothing when disabled", () => {
    const { result } = mount(false);
    expect(observers).toHaveLength(0);
    expect(result.current).toBe(SIZE);
  });

  it("reports width times devicePixelRatio, rounded to 50, after the debounce", () => {
    const { result } = mount(true);
    act(() => observers[0].fire(512)); // 1024 -> 1000
    expect(result.current).toBe(SIZE);
    act(() => { vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS - 1); });
    expect(result.current).toBe(SIZE);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current).toBe(1000);
  });

  it("measures again only after the splitter stops (debounce restarts)", () => {
    const { result } = mount(true);
    act(() => observers[0].fire(300));
    act(() => { vi.advanceTimersByTime(100); });
    act(() => observers[0].fire(400));
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current).toBe(SIZE);
    act(() => { vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS); });
    expect(result.current).toBe(800);
  });

  it("clamps to 200..2000", () => {
    const { result } = mount(true);
    act(() => observers[0].fire(10));
    act(() => { vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS); });
    expect(result.current).toBe(200);
    act(() => observers[0].fire(5000));
    act(() => { vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS); });
    expect(result.current).toBe(2000);
  });

  it("goes back to SIZE and disconnects when turned off", () => {
    const { result, rerender } = mount(true);
    act(() => observers[0].fire(512));
    act(() => { vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS); });
    rerender({ on: false });
    expect(observers[0].disconnected).toBe(true);
    expect(result.current).toBe(SIZE);
  });

  it("ignores a pending measurement after being turned off", () => {
    const { result, rerender } = mount(true);
    act(() => observers[0].fire(512));
    rerender({ on: false });
    act(() => { vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS * 2); });
    expect(result.current).toBe(SIZE);
  });

  it("copes without ResizeObserver", () => {
    vi.stubGlobal("ResizeObserver", undefined);
    const { result } = mount(true);
    expect(result.current).toBe(SIZE);
  });
});
