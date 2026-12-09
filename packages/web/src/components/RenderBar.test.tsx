import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { RenderBar } from "./RenderBar";

describe("RenderBar", () => {
  it("always has the Preview setting", () => {
    render(<RenderBar preview="fit" onPreviewChange={() => {}} />);
    expect(screen.getByRole("radiogroup", { name: "Preview" })).toBeTruthy();
  });
  it("shows the agent badge it is given next to the Preview setting", () => {
    render(<RenderBar preview="fit" onPreviewChange={() => {}} badge={<p>badge body</p>} />);
    expect(screen.getByText("badge body")).toBeTruthy();
  });
  it("has nothing else without a badge", () => {
    const { container } = render(<RenderBar preview="fit" onPreviewChange={() => {}} />);
    expect(container.textContent).not.toMatch(/badge|Agent/);
  });
});
