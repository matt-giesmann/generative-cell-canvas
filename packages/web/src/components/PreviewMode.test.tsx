import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PreviewMode } from "./PreviewMode";

describe("PreviewMode", () => {
  it("is a radio group labelled Preview with Fit, Sharp and Fixed", () => {
    render(<PreviewMode value="fit" onChange={() => {}} />);
    const group = screen.getByRole("radiogroup", { name: "Preview" });
    expect(within(group).getAllByRole("radio").map((r) => (r as HTMLInputElement).labels?.[0]?.textContent)).toEqual(["Fit", "Sharp", "Fixed"]);
  });
  it("checks the radio for the value", () => {
    render(<PreviewMode value="sharp" onChange={() => {}} />);
    expect((screen.getByRole("radio", { name: "Sharp" }) as HTMLInputElement).checked).toBe(true);
    expect((screen.getByRole("radio", { name: "Fit" }) as HTMLInputElement).checked).toBe(false);
  });
  it("reports the chosen mode", () => {
    const onChange = vi.fn();
    render(<PreviewMode value="fit" onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: "Fixed" }));
    expect(onChange).toHaveBeenCalledWith("fixed");
  });
});
