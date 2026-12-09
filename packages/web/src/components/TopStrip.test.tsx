import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { TopStrip } from "./TopStrip";

const base = { preview: "fit" as const, onPreviewChange: () => {} };

describe("TopStrip", () => {
  it("always has the Preview setting", () => {
    render(<TopStrip {...base} />);
    expect(screen.getByRole("radiogroup", { name: "Preview" })).toBeTruthy();
  });
  it("has no agent entry without an agent panel", () => {
    render(<TopStrip {...base} />);
    expect(screen.queryByText("Agent")).toBeNull();
  });
  it("shows the agent panel it is given", () => {
    render(<TopStrip {...base} agent={<p>panel body</p>} />);
    expect(screen.getByText("Agent")).toBeTruthy();
    expect(screen.getByText("panel body")).toBeTruthy();
  });
});
