import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { App } from "../App";
import { scheduler } from "../export/scheduler";
import { readFileText } from "../files";
import { createPresetStore } from "../storage/presetStore";
import { MemoryStorage } from "../test/memoryStorage";
import { openTab } from "../test/openTab";

let blobs: Blob[];
let clicks: string[];
beforeEach(() => {
  blobs = [];
  clicks = [];
  URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return "blob:test"; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this.download); });
  vi.spyOn(scheduler, "nextPaint").mockResolvedValue();
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("export while the frame is pending (debounced large grid)", () => {
  it("exports the current editor state, not the stale image on screen", async () => {
    render(<App frameDelayMs={120} store={createPresetStore(new MemoryStorage())} exportStorage={new MemoryStorage()} />);
    openTab("Export");
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "60" } }); // 60 x 20: computed at once, shown
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "60" } }); // 60 x 60 = 3600 cells: waits
    expect(screen.getByText("Updating...")).toBeTruthy();

    const panel = within(screen.getByRole("region", { name: "Export image" }));
    await act(async () => { fireEvent.click(panel.getByRole("button", { name: "Export SVG" })); });
    expect(clicks).toEqual(["image.svg"]);

    vi.useRealTimers(); // FileReader needs real timers
    const text = await readFileText(blobs[0]);
    expect(text).toContain('width="1080" height="1080"'); // 60 x 60, not the shown 60 x 20 (height 360)
    expect(text).not.toContain('height="360"');
  });

  it("reuses the shown frame when nothing is pending (the export is of the picture on screen)", async () => {
    render(<App frameDelayMs={120} store={createPresetStore(new MemoryStorage())} exportStorage={new MemoryStorage()} />);
    openTab("Export");
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "30" } }); // small: computed at once
    expect(screen.queryByText("Updating...")).toBeNull();
    const panel = within(screen.getByRole("region", { name: "Export image" }));
    await act(async () => { fireEvent.click(panel.getByRole("button", { name: "Export SVG" })); });
    vi.useRealTimers();
    expect(await readFileText(blobs[0])).toContain('width="1080" height="720"'); // 30 x 20
  });

  it("exports a pending seed change: the file differs from the one for the shown (old) seed", async () => {
    render(<App frameDelayMs={120} store={createPresetStore(new MemoryStorage())} exportStorage={new MemoryStorage()} />);
    openTab("Export");
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "60" } });
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "60" } });
    act(() => { vi.advanceTimersByTime(120); }); // the 60 x 60 frame is now shown (seed 1)
    expect(screen.queryByText("Updating...")).toBeNull();
    const panel = within(screen.getByRole("region", { name: "Export image" }));
    await act(async () => { fireEvent.click(panel.getByRole("button", { name: "Export SVG" })); });
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "7" } }); // pending: the shown frame is still seed 1
    expect(screen.getByText("Updating...")).toBeTruthy();
    await act(async () => { fireEvent.click(panel.getByRole("button", { name: "Export SVG" })); });
    expect(clicks).toEqual(["image.svg", "image.svg"]);
    vi.useRealTimers();
    const [seed1, seed7] = await Promise.all(blobs.map((b) => readFileText(b)));
    expect(seed7).not.toBe(seed1); // the default scene uses noise(), so the seed changes the picture
  });
});
