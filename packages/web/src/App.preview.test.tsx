import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "./App";
import { PREVIEW_MODE_KEY } from "./previewMode";
import { PREVIEW_DEBOUNCE_MS } from "./usePreviewWidth";
import { MemoryStorage } from "./test/memoryStorage";
import { createPresetStore } from "./storage/presetStore";
import { openTab } from "./test/openTab";
import { contextOf } from "./test/fakeCanvas";

const canvas = () => screen.getByLabelText("Generated image") as HTMLCanvasElement;
const radio = (name: string) => screen.getByRole("radio", { name }) as HTMLInputElement;
const mount = (mem = new MemoryStorage(), agentEnabled = false) =>
  render(<App store={createPresetStore(new MemoryStorage())} exportStorage={mem} agentEnabled={agentEnabled} />);

describe("the render bar", () => {
  it("has the Preview setting even with the agent disabled, and no agent badge", () => {
    mount();
    expect(screen.getByRole("radiogroup", { name: "Preview" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: "Agent connection" })).toBeNull();
  });
  it("sits in the left pane above the image, and nothing is above the option tabs", () => {
    mount();
    const group = screen.getByRole("radiogroup", { name: "Preview" });
    const main = screen.getByRole("main");
    expect(main.contains(group)).toBe(true);
    expect(group.compareDocumentPosition(canvas()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const tablist = screen.getByRole("tablist", { name: "Options" });
    expect(screen.getByRole("complementary").contains(group)).toBe(false);
    expect(tablist.parentElement?.firstElementChild).toBe(tablist);
    openTab("Export");
    expect(screen.getByRole("radiogroup", { name: "Preview" })).toBe(group);
  });
  it("has no Agent link panel above the tabs; with the agent enabled it is in Setup", () => {
    mount(new MemoryStorage(), true);
    expect(screen.queryByRole("heading", { name: "Agent link" })).toBeNull();
    openTab("Setup");
    expect(within(screen.getByRole("tabpanel", { name: "Setup" })).getByRole("heading", { name: "Agent link" })).toBeTruthy();
  });
});

describe("preview mode setting", () => {
  it("defaults to Fit", () => {
    mount();
    expect(radio("Fit").checked).toBe(true);
  });
  it("applies the canvas class for each mode", () => {
    mount();
    expect(canvas().classList.contains("w-full")).toBe(true);
    fireEvent.click(radio("Fixed"));
    expect(canvas().classList.contains("w-full")).toBe(false);
    expect(canvas().classList.contains("max-w-full")).toBe(true);
    fireEvent.click(radio("Sharp"));
    expect(canvas().classList.contains("w-full")).toBe(true);
  });
  it("saves the choice in the same storage as the export settings", () => {
    const mem = new MemoryStorage();
    mount(mem);
    fireEvent.click(radio("Sharp"));
    expect(mem.data.get(PREVIEW_MODE_KEY)).toBe("sharp");
  });
  it("restores a saved choice and ignores a bad one", () => {
    const mem = new MemoryStorage();
    mem.data.set(PREVIEW_MODE_KEY, "fixed");
    const first = mount(mem);
    expect(radio("Fixed").checked).toBe(true);
    first.unmount();
    mem.data.set(PREVIEW_MODE_KEY, "bogus");
    mount(mem);
    expect(radio("Fit").checked).toBe(true);
  });
  it("works with storage disabled", () => {
    render(<App store={createPresetStore(new MemoryStorage())} exportStorage={null} agentEnabled={false} />);
    fireEvent.click(radio("Fixed"));
    expect(radio("Fixed").checked).toBe(true);
  });
});

describe("sharp mode", () => {
  let observers: Array<{ cb: ResizeObserverCallback; disconnected: boolean }> = [];
  class FakeObserver {
    rec: { cb: ResizeObserverCallback; disconnected: boolean };
    constructor(cb: ResizeObserverCallback) { this.rec = { cb, disconnected: false }; observers.push(this.rec); }
    observe() {}
    unobserve() {}
    disconnect() { this.rec.disconnected = true; }
  }
  const resize = (width: number) => act(() => {
    for (const o of observers.filter((x) => !x.disconnected)) o.cb([{ contentRect: { width } } as ResizeObserverEntry], {} as ResizeObserver);
  });
  const settle = () => act(() => { vi.advanceTimersByTime(PREVIEW_DEBOUNCE_MS); });

  beforeEach(() => {
    observers = [];
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    vi.stubGlobal("ResizeObserver", FakeObserver);
    vi.stubGlobal("devicePixelRatio", 2);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("recomputes at the measured width times devicePixelRatio after the debounce", () => {
    mount();
    fireEvent.click(radio("Sharp"));
    expect(canvas().width).toBe(600);
    resize(400); // 800
    expect(canvas().width).toBe(600);
    settle();
    expect(canvas().width).toBe(800);
  });
  it("does not redraw on every resize event, only after they stop", () => {
    mount();
    fireEvent.click(radio("Sharp"));
    resize(400);
    settle();
    const ctx = contextOf(canvas());
    const drawn = ctx.fillRect.mock.calls.length;
    for (const w of [410, 420, 430, 440]) { resize(w); act(() => { vi.advanceTimersByTime(20); }); }
    expect(ctx.fillRect.mock.calls.length).toBe(drawn);
    settle();
    expect(canvas().width).toBe(900); // 440 * 2 = 880 -> 900
  });
  it("neither observes nor recomputes in fit and fixed", () => {
    mount();
    resize(400);
    settle();
    expect(canvas().width).toBe(600);
    fireEvent.click(radio("Fixed"));
    resize(500);
    settle();
    expect(canvas().width).toBe(600);
  });
  it("observes the pane only while sharp is selected", () => {
    mount();
    const live = () => observers.filter((o) => !o.disconnected).length; // the editors use ResizeObserver too
    const base = live();
    fireEvent.click(radio("Sharp"));
    expect(live()).toBe(base + 1);
    fireEvent.click(radio("Fixed"));
    expect(live()).toBe(base);
  });
  it("goes back to 600 when sharp is left", () => {
    mount();
    fireEvent.click(radio("Sharp"));
    resize(400);
    settle();
    expect(canvas().width).toBe(800);
    fireEvent.click(radio("Fit"));
    expect(canvas().width).toBe(600);
  });
});
