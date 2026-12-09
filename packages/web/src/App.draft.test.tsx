import { StrictMode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { SHIPPED_PRESETS } from "@gcc/core";
import { App } from "./App";
import { createPresetStore, DRAFT_KEY } from "./storage/presetStore";
import { MemoryStorage } from "./test/memoryStorage";
import { layerOptions, openTab } from "./test/openTab";

const tabs = () => layerOptions().map((t) => t.textContent);

afterEach(() => vi.useRealTimers());

describe("draft restore", () => {
  it("starts from the autosaved scene when it is valid", () => {
    const mem = new MemoryStorage();
    const store = createPresetStore(mem);
    store.saveDraft({ ...SHIPPED_PRESETS[3], seed: 77 });
    render(<App store={store} />);
    expect((screen.getByLabelText("Seed") as HTMLInputElement).value).toBe("77");
    expect(tabs()).toEqual(["1. Layer 1 (circle)"]);
    expect((screen.getByLabelText("scale value") as HTMLInputElement).value).toBe("4");
    expect(screen.queryByRole("alert")).toBeNull();
    // a restore is not a save or a delete: no notice, no Undo
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("restores the preset name from the draft, so a reload keeps it", () => {
    const store = createPresetStore(new MemoryStorage());
    store.saveDraft({ ...SHIPPED_PRESETS[3], name: "Kept name" });
    render(<App store={store} />);
    expect((screen.getByLabelText("Preset name") as HTMLInputElement).value).toBe("Kept name");
  });

  it("falls back to the default scene and says so (once) when the draft is corrupt", () => {
    const mem = new MemoryStorage();
    mem.setItem(DRAFT_KEY, "{ nope");
    render(<App store={createPresetStore(mem)} />);
    expect(tabs()).toHaveLength(2);
    expect(screen.getAllByText(/The autosaved scene could not be restored/)).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("leaves a corrupt draft in storage (and a backup) until the user edits, even after 500 ms and unmount", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const mem = new MemoryStorage();
    mem.setItem(DRAFT_KEY, "{ nope");
    const view = render(<App store={createPresetStore(mem)} />);
    act(() => { vi.advanceTimersByTime(3000); });
    expect(mem.data.get(DRAFT_KEY)).toBe("{ nope");
    view.unmount();
    expect(mem.data.get(DRAFT_KEY)).toBe("{ nope");
    expect(mem.data.get(`${DRAFT_KEY}.unreadable`)).toBe("{ nope");
  });

  it("does not rewrite a valid restored draft at mount (StrictMode)", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const mem = new MemoryStorage();
    const store = createPresetStore(mem);
    store.saveDraft({ ...SHIPPED_PRESETS[3], seed: 77, grid: { kind: "square", cols: 150, rows: 3 } });
    const before = mem.data.get(DRAFT_KEY);
    const view = render(<StrictMode><App store={store} /></StrictMode>);
    act(() => { vi.advanceTimersByTime(3000); });
    view.unmount();
    expect(mem.data.get(DRAFT_KEY)).toBe(before);
  });

  it("starts from the default scene when there is no draft", () => {
    render(<App store={createPresetStore(new MemoryStorage())} />);
    expect(tabs()).toHaveLength(2);
    expect((screen.getByLabelText("Seed") as HTMLInputElement).value).toBe("1");
    expect(screen.queryByText(/could not be restored/)).toBeNull();
  });

  it("autosaves edits and a reload (a new App on the same storage) restores them", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const mem = new MemoryStorage();
    const first = render(<App store={createPresetStore(mem)} />);
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "123" } });
    act(() => { vi.advanceTimersByTime(500); });
    first.unmount();
    render(<App store={createPresetStore(mem)} />);
    expect((screen.getByLabelText("Seed") as HTMLInputElement).value).toBe("123");
  });

  it("restores edits made less than 500 ms before the page went away (unmount flush)", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const mem = new MemoryStorage();
    const first = render(<App store={createPresetStore(mem)} />);
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "321" } });
    first.unmount();
    render(<App store={createPresetStore(mem)} />);
    expect((screen.getByLabelText("Seed") as HTMLInputElement).value).toBe("321");
  });

  it("restores a draft with the delayed frame path too", () => {
    const store = createPresetStore(new MemoryStorage());
    store.saveDraft({ ...SHIPPED_PRESETS[3], seed: 9 });
    render(<App store={store} frameDelayMs={120} />);
    expect((screen.getByLabelText("Seed") as HTMLInputElement).value).toBe("9");
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
