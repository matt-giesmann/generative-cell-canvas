import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { App } from "./App";
import { contextOf } from "./test/fakeCanvas";

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => vi.useRealTimers());

describe("App with a frame delay", () => {
  it("keeps the old image and shows Updating... while a large grid edit waits, then redraws", () => {
    render(<App frameDelayMs={120} />);
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    const ctx = contextOf(canvas);
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "60" } }); // 60 x 20 = 1200 cells: at once
    const drawn = ctx.fillRect.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "60" } }); // 3600 cells: waits
    expect(screen.getByText("Updating...")).toBeTruthy();
    expect(ctx.fillRect.mock.calls.length).toBe(drawn);
    act(() => { vi.advanceTimersByTime(120); });
    expect(screen.queryByText("Updating...")).toBeNull();
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(drawn);
  });

  it("is synchronous by default", () => {
    render(<App />);
    const ctx = contextOf(document.querySelector("canvas") as HTMLCanvasElement);
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "60" } });
    const drawn = ctx.fillRect.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "60" } });
    expect(screen.queryByText("Updating...")).toBeNull();
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(drawn);
  });
});
