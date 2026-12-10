import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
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
  describe("spotlight banner", () => {
    it("is absent without a spotlight", () => {
      render(<RenderBar preview="fit" onPreviewChange={() => {}} />);
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.queryByRole("button", { name: "Clear spotlight" })).toBeNull();
    });
    it("is a status listing the layers, with a Clear spotlight button", () => {
      const onClear = vi.fn();
      render(<RenderBar preview="fit" onPreviewChange={() => {}} spotlight={{ labels: ["Sky", "layer 3"], onClear }} />);
      expect(screen.getByRole("status").textContent).toContain("Spotlight: Sky, layer 3");
      fireEvent.click(screen.getByRole("button", { name: "Clear spotlight" }));
      expect(onClear).toHaveBeenCalledTimes(1);
    });
  });
});
