import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { estimateSvgBytes } from "@gcc/core";
import { App } from "../App";
import { scheduler } from "../export/scheduler";
import { createPresetStore } from "../storage/presetStore";
import { MemoryStorage } from "../test/memoryStorage";
import { openTab } from "../test/openTab";

vi.mock("@gcc/core", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@gcc/core")>()),
  estimateSvgBytes: vi.fn(() => 1_000_000),
}));

let clicks: string[];
beforeEach(() => {
  clicks = [];
  URL.createObjectURL = vi.fn(() => "blob:test");
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this.download); });
  vi.spyOn(scheduler, "nextPaint").mockResolvedValue();
});
afterEach(() => vi.restoreAllMocks());

const mount = (bytes: number) => {
  vi.mocked(estimateSvgBytes).mockReturnValue(bytes);
  render(<App store={createPresetStore(new MemoryStorage())} exportStorage={new MemoryStorage()} />);
  openTab("Export");
  const panel = within(screen.getByRole("region", { name: "Export image" }));
  return { panel, user: userEvent.setup() };
};

describe("SVG size warnings", () => {
  it("shows the estimate with no warning for a small SVG", () => {
    const { panel } = mount(1_400_000);
    expect(panel.getByText("SVG: about 1.4 MB (400 cells)")).toBeTruthy();
    expect(panel.queryByText(/^Large SVG/)).toBeNull();
  });

  it("warns about a large SVG but still exports it", async () => {
    const { panel, user } = mount(30_000_000);
    expect(panel.getByText(/^Large SVG: about 30\.0 MB\./)).toBeTruthy();
    const button = panel.getByRole("button", { name: "Export SVG" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    await user.click(button);
    await waitFor(() => expect(clicks).toEqual(["image.svg"]));
  });

  it("refuses an absurd SVG with the reason, disables the button, and leaves PNG alone", async () => {
    const { panel } = mount(500_000_000);
    expect(panel.getByText(/This SVG would be about 500\.0 MB, over the 200\.0 MB limit/)).toBeTruthy();
    expect((panel.getByRole("button", { name: "Export SVG" }) as HTMLButtonElement).disabled).toBe(true);
    expect((panel.getByRole("button", { name: "Export PNG" }) as HTMLButtonElement).disabled).toBe(false);
  });
});
