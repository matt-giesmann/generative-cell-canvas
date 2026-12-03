import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import { App } from "./App";
import { contextOf } from "./test/fakeCanvas";

describe("App", () => {
  it("renders the page and draws the default scene to the canvas", () => {
    render(<App />);
    const el = document.querySelector("canvas") as HTMLCanvasElement;
    expect(el).not.toBeNull();
    const ctx = contextOf(el);
    expect(ctx.fillRect).toHaveBeenCalled(); // the background
    expect(ctx.fill).toHaveBeenCalled(); // at least one shape
    expect(el.width).toBe(600);
  });

  it("shows no error for the default scene", () => {
    render(<App />);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("renders the resize separator between the image pane and the controls", () => {
    render(<App />);
    expect(screen.getByRole("separator", { name: "Resize panes" })).toBeTruthy();
    expect(screen.getByLabelText("Generated image")).toBeTruthy();
    expect(screen.getByLabelText("Columns")).toBeTruthy();
  });
});
