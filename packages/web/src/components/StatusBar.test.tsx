import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusBar } from "./StatusBar";

describe("StatusBar pending hint", () => {
  it("shows an Updating hint in a polite live region while pending", () => {
    const { container, rerender } = render(<StatusBar error={null} warnings={[]} pending />);
    const live = container.querySelector("[aria-live='polite']");
    expect(live?.textContent).toBe("Updating...");
    rerender(<StatusBar error={null} warnings={[]} />);
    expect(screen.queryByText("Updating...")).toBeNull();
    expect(container.querySelector("[aria-live='polite']")).not.toBeNull(); // the region stays, so changes are announced
  });

  it("does not take the status role, which belongs to the warnings", () => {
    render(<StatusBar error={null} warnings={["columns limited to 100"]} pending />);
    expect(screen.getByRole("status").textContent).toBe("columns limited to 100");
  });
});
