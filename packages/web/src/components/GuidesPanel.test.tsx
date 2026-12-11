import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { PRESET_LIMITS } from "@gcc/core";
import { App } from "../App";
import { openTab } from "../test/openTab";

function setup() {
  render(<App logSettleMs={30} />);
  openTab("Gen config");
}
const add = () => fireEvent.click(screen.getByRole("button", { name: "Add guide" }));
const nameField = (i = 0) => screen.getAllByLabelText("Guide name")[i] as HTMLInputElement;
const pathField = (i = 0) => screen.getAllByLabelText("Guide path")[i] as HTMLTextAreaElement;
const rename = (name: string, i = 0) => {
  fireEvent.change(nameField(i), { target: { value: name } });
  fireEvent.keyDown(nameField(i), { key: "Enter" });
};
const alerts = () => screen.queryAllByRole("alert").map((a) => a.textContent).join("|");

describe("guides panel", () => {
  it("sits after Custom shapes, starts empty and adds guide1 with its variables", () => {
    setup();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.indexOf("Guides")).toBe(headings.indexOf("Custom shapes") + 1);
    expect(screen.getByText(/No guides yet/)).toBeTruthy();
    add();
    expect(nameField().value).toBe("guide1");
    expect(screen.getByText("guide1_d, guide1_t, guide1_a")).toBeTruthy();
    expect(pathField().value).toBe("M0 0 L1 1");
  });

  it("lets the heading row wrap so a narrow pane does not clip the Add button", () => {
    setup();
    const row = screen.getByRole("heading", { name: "Guides" }).parentElement!;
    expect(row.className).toContain("flex-wrap");
    expect(screen.getByRole("button", { name: "Add guide" }).parentElement!.className).toContain("flex-wrap");
  });

  it("removes a guide", () => {
    setup();
    add();
    fireEvent.click(screen.getByRole("button", { name: "Remove guide guide1" }));
    expect(screen.getByText(/No guides yet/)).toBeTruthy();
  });

  it("validates the name and keeps the old one until it is valid", () => {
    setup();
    add(); add();
    fireEvent.change(nameField(1), { target: { value: "guide1" } });
    expect(alerts()).toContain("Another guide is already named 'guide1'");
    fireEvent.keyDown(nameField(1), { key: "Enter" });
    fireEvent.blur(nameField(1));
    expect(nameField(1).value).toBe("guide2");
    rename("river");
    expect(nameField().value).toBe("river");
    expect(screen.getByText("river_d, river_t, river_a")).toBeTruthy();
  });

  it("shows a parse error with the character position and keeps the last good path", () => {
    setup();
    add();
    fireEvent.change(pathField(), { target: { value: "M0 0 L1 1 Q" } });
    expect(alerts()).toMatch(/character \d+/);
    expect(pathField().getAttribute("aria-invalid")).toBe("true");
    fireEvent.blur(pathField());
    fireEvent.change(pathField(), { target: { value: "M 0.2 0.2 L 0.8 0.8" } });
    expect(alerts()).toBe("");
    expect(pathField().value).toBe("M 0.2 0.2 L 0.8 0.8");
  });

  it("previews with the grid's aspect ratio and says open or closed", () => {
    setup();
    add();
    const preview = () => screen.getByRole("img", { name: "Guide guide1 preview" }) as unknown as SVGElement;
    expect(preview().getAttribute("viewBox")).toBe("0 0 1 1");
    expect(screen.getByText("Open: distance is unsigned")).toBeTruthy();
    fireEvent.change(pathField(), { target: { value: "M0.2 0.2 L0.8 0.2 L0.8 0.8 Z" } });
    expect(screen.getByText("Closed: distance is negative inside, use abs() for unsigned")).toBeTruthy();
    openTab("Setup");
    fireEvent.change(screen.getByLabelText(/Columns/), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText(/Rows/), { target: { value: "10" } });
    openTab("Gen config");
    expect(preview().getAttribute("viewBox")).toBe("0 0 2 1");
  });

  it("adds a starter as a named guide", () => {
    setup();
    fireEvent.change(screen.getByRole("combobox", { name: "Starter guides" }), { target: { value: "circle" } });
    expect(nameField().value).toBe("circle");
    expect(pathField().value).toMatch(/Z$/);
    expect(screen.getByText(/^Closed/)).toBeTruthy();
    fireEvent.change(screen.getByRole("combobox", { name: "Starter guides" }), { target: { value: "circle" } });
    expect(nameField(1).value).toBe("circle2");
    for (const s of ["diagonal", "S-curve", "wave"]) {
      expect(within(screen.getByRole("combobox", { name: "Starter guides" })).getByRole("option", { name: s })).toBeTruthy();
    }
  });

  it("disables Add at the limit and says so", () => {
    setup();
    for (let i = 0; i < PRESET_LIMITS.guides; i++) add();
    expect((screen.getByRole("button", { name: "Add guide" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("combobox", { name: "Starter guides" }) as HTMLSelectElement).disabled).toBe(true);
    expect(screen.getByText("A scene can have at most 8 guides.")).toBeTruthy();
  });

  it("a slider or equation named like a guide variable is refused with a message", () => {
    setup();
    add();
    rename("river");
    fireEvent.click(screen.getByRole("button", { name: "Add slider" }));
    const slider = screen.getByLabelText("Slider name") as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "river_d" } });
    expect(alerts()).toContain("Guide 'river' already supplies a variable named 'river_d'");
    expect(slider.value).toBe("river_d");
    fireEvent.blur(slider);
    expect((screen.getByLabelText("Slider name") as HTMLInputElement).value).toBe("k1");
    fireEvent.click(screen.getByRole("button", { name: "Add equation" }));
    const eq = screen.getByLabelText("Equation name") as HTMLInputElement;
    fireEvent.change(eq, { target: { value: "river_t" } });
    expect(alerts()).toContain("Guide 'river' already supplies a variable named 'river_t'");
  });
});
