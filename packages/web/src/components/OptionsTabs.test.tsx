import { useState } from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OptionsTabs } from "./OptionsTabs";

function Harness({ initial = "a" }: { initial?: string }) {
  const [selected, setSelected] = useState(initial);
  return (
    <OptionsTabs
      selected={selected}
      onSelect={setSelected}
      tabs={[
        { id: "a", label: "Alpha", content: <input aria-label="draft" /> },
        { id: "b", label: "Beta", content: <p>beta content</p> },
        { id: "c", label: "Gamma", content: <p>gamma content</p> },
      ]}
    />
  );
}

describe("OptionsTabs", () => {
  it("renders three tabs with roving tabindex", () => {
    render(<Harness />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.map((t) => t.textContent)).toEqual(["Alpha", "Beta", "Gamma"]);
    expect(tabs.map((t) => t.getAttribute("aria-selected"))).toEqual(["true", "false", "false"]);
    expect(tabs.map((t) => t.getAttribute("tabindex"))).toEqual(["0", "-1", "-1"]);
    expect(tabs[1].getAttribute("aria-controls")).toBe("options-panel-b");
    expect(screen.getByRole("tablist", { name: "Options" })).toBeTruthy();
  });

  it("clicking switches panels and keeps hidden panels mounted with their state", async () => {
    const user = userEvent.setup();
    const { container } = render(<Harness />);
    await user.type(screen.getByLabelText("draft"), "hello");
    await user.click(screen.getByRole("tab", { name: "Beta" }));
    expect(screen.getByRole("tab", { name: "Beta" }).getAttribute("aria-selected")).toBe("true");
    expect(container.querySelector("#options-panel-a")?.hasAttribute("hidden")).toBe(true);
    expect(container.querySelector("#options-panel-b")?.hasAttribute("hidden")).toBe(false);
    await user.click(screen.getByRole("tab", { name: "Alpha" }));
    expect((screen.getByLabelText("draft") as HTMLInputElement).value).toBe("hello");
  });

  it("supports arrow, Home and End keys with wrapping and focus", async () => {
    const user = userEvent.setup();
    render(<Harness initial="c" />);
    screen.getByRole("tab", { name: "Gamma" }).focus();
    await user.keyboard("{ArrowRight}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Alpha" }));
    expect(screen.getByRole("tab", { name: "Alpha" }).getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Gamma" }));
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Alpha" }));
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(screen.getByRole("tab", { name: "Gamma" }));
    expect(screen.getByRole("tab", { name: "Gamma" }).getAttribute("aria-selected")).toBe("true");
  });

  it("exposes only the selected panel to role queries", () => {
    render(<Harness initial="b" />);
    const panel = screen.getByRole("tabpanel");
    expect(panel.id).toBe("options-panel-b");
    expect(panel.getAttribute("aria-labelledby")).toBe("options-tab-b");
  });
});
