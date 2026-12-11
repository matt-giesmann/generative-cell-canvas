import { describe, it, expect, vi, afterEach } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import { contextOf } from "../test/fakeCanvas";
import { openTab } from "../test/openTab";

const canvas = () => screen.getByLabelText("Generated image") as HTMLCanvasElement;

afterEach(() => vi.restoreAllMocks());

describe("App shell", () => {
  it("draws the default scene on load at 600 px wide", () => {
    render(<App />);
    expect(canvas().width).toBe(600);
    expect(contextOf(canvas()).fillRect).toHaveBeenCalled();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("switches to a hex grid and resizes the canvas to its aspect", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
    await user.selectOptions(screen.getByLabelText("Grid"), "hex-pointy");
    const cols = screen.getByLabelText("Columns");
    const rows = screen.getByLabelText("Rows");
    await user.clear(cols); await user.type(cols, "16");
    await user.clear(rows); await user.type(rows, "14");
    expect(canvas().width).toBe(600);
    expect(canvas().height).toBe(451);
  });

  it("shows an error for bad columns and keeps the last frame", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
    const ctx = contextOf(canvas());
    const drawsBefore = ctx.fillRect.mock.calls.length;
    await user.clear(screen.getByLabelText("Columns"));
    expect(screen.getByRole("alert").textContent).toMatch(/Columns must be a number from 1 to 10000/);
    expect(ctx.fillRect.mock.calls.length).toBe(drawsBefore); // nothing redrawn, previous image stays
    await user.type(screen.getByLabelText("Columns"), "8");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows warnings in a status region", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
    const cols = screen.getByLabelText("Columns");
    await user.clear(cols); await user.type(cols, "20000");
    await user.clear(screen.getByLabelText("Rows")); await user.type(screen.getByLabelText("Rows"), "1");
    expect(screen.getByRole("status").textContent).toMatch(/columns limited to 10000/);
  });

  it("warns about a large scene next to the grid inputs and in the status bar, and not about a small one", async () => {
    render(<App />);
    openTab("Setup");
    expect(screen.queryByText(/Large scene/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "150" } });
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "150" } });
    const notes = await screen.findAllByText(/Large scene: \d[\d,]* cell-layers/);
    expect(notes).toHaveLength(2); // the grid panel and the status bar
    expect(screen.getByRole("status").textContent).toMatch(/Large scene/);
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "10" } });
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "10" } });
    expect(screen.queryByText(/Large scene/)).toBeNull();
  });

  it("changes the seed and redraws", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
    vi.spyOn(Math, "random").mockReturnValue(0.123456);
    const ctx = contextOf(canvas());
    const before = ctx.fillRect.mock.calls.length;
    await user.click(screen.getByRole("button", { name: /random seed/i }));
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(before);
    expect((screen.getByLabelText("Seed") as HTMLInputElement).value).toBe("123456");
  });

  it("edits the background and redraws with the new color", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
    const hue = screen.getByLabelText("Background hue");
    await user.clear(hue); await user.type(hue, "100");
    const ctx = contextOf(canvas());
    // The background is the fillRect that covers the whole canvas; take the last frame's.
    const bgStyles = ctx.fillRect.mock.calls
      .map((args, i) => ({ args, style: ctx.fillStyles[i] }))
      .filter(({ args }) => args[0] === 0 && args[1] === 0 && args[2] === canvas().width)
      .map(({ style }) => style);
    expect(bgStyles[bgStyles.length - 1]).toMatch(/^hsl\(100 /);
    expect((hue as HTMLInputElement).value).toBe("100");
    expect(within(document.body).getByLabelText("Background saturation")).toBeTruthy();
  });

  it("types negative and fractional background values freely", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
    const hue = screen.getByLabelText("Background hue") as HTMLInputElement;
    await user.clear(hue); await user.type(hue, "-5");
    expect(hue.value).toBe("-5");
    const sat = screen.getByLabelText("Background saturation") as HTMLInputElement;
    await user.clear(sat); await user.type(sat, "0.25");
    expect(sat.value).toBe("0.25");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("clamps an out-of-range saturation silently when drawing", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
    const sat = screen.getByLabelText("Background saturation");
    await user.clear(sat); await user.type(sat, "5");
    const ctx = contextOf(canvas());
    expect(screen.queryByRole("alert")).toBeNull();
    expect(ctx.fillStyles.some((s) => s.startsWith("hsl(220 100% 8%"))).toBe(true); // clamped to 100%
  });
});
