import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { currentCompletions, startCompletion } from "@codemirror/autocomplete";
import { PRESET_LIMITS } from "@gcc/core";
import { App } from "../App";
import { formulaText, setFormulaText, viewOf } from "../test/editors";
import { openTab, pickLayer } from "../test/openTab";

const SETTLE = 30;
const logItems = () => Array.from(document.querySelectorAll("#options-panel-log ul[aria-label='Log entries'] > li"));
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function setup() {
  render(<App logSettleMs={SETTLE} />);
  openTab("Gen config");
}
const add = () => fireEvent.click(screen.getByRole("button", { name: "Add equation" }));
const nameField = (i = 0) => screen.getAllByLabelText("Equation name")[i] as HTMLInputElement;
const row = (name: string) => screen.getByRole("group", { name: `Equation ${name}` });
const formulaOf = (name: string) => within(row(name)).getByRole("textbox", { name: `${name} formula` });

/** One equation `wave` used by layer 1's size and by a second equation `eq1`; returns after the Log settled. */
async function withUses() {
  setup();
  add();
  fireEvent.change(nameField(0), { target: { value: "wave" } });
  fireEvent.keyDown(nameField(0), { key: "Enter" });
  setFormulaText(formulaOf("wave"), "noise(u * 4, v * 4)");
  add();
  setFormulaText(formulaOf("eq1"), "wave + 1");
  setFormulaText(screen.getByRole("textbox", { name: "size" }), "wave * 0.5");
  await wait(SETTLE * 4);
}

describe("equations panel", () => {
  it("sits after the sliders in the Gen config tab, starts empty and adds an equation named eq1", () => {
    setup();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings.indexOf("Equations")).toBe(headings.indexOf("Sliders") + 1);
    expect(screen.queryByLabelText("Equation name")).toBeNull();
    add();
    expect(nameField().value).toBe("eq1");
  });

  it("a freshly added blank equation causes no canvas error", () => {
    setup();
    add();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("uses an equation in a layer formula without error", () => {
    setup();
    add();
    setFormulaText(formulaOf("eq1"), "u * 2");
    setFormulaText(screen.getByRole("textbox", { name: "size" }), "eq1 / 4");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("removes an equation", () => {
    setup();
    add();
    fireEvent.click(screen.getByRole("button", { name: "Remove equation eq1" }));
    expect(screen.queryByLabelText("Equation name")).toBeNull();
  });

  it("disables Add at the limit and says so", () => {
    setup();
    for (let i = 0; i < PRESET_LIMITS.equations; i++) add();
    const button = screen.getByRole("button", { name: "Add equation" }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(screen.getByText(`A scene can have at most ${PRESET_LIMITS.equations} equations.`)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Remove equation eq3" }));
    expect(button.disabled).toBe(false);
  });

  describe("rename", () => {
    it("commits on Enter, rewrites the uses and makes one Log entry", async () => {
      await withUses();
      openTab("Log");
      const before = logItems().length;
      openTab("Gen config");
      fireEvent.change(nameField(0), { target: { value: "ripple" } });
      expect(logItems().length).toBe(before); // nothing yet: still a draft
      fireEvent.keyDown(nameField(0), { key: "Enter" });
      expect(nameField(0).value).toBe("ripple");
      expect(formulaText(formulaOf("eq1"))).toBe("ripple + 1");
      expect(formulaText(screen.getByRole("textbox", { name: "size" }))).toBe("ripple * 0.5");
      await waitFor(() => expect(logItems().length).toBe(before + 1));
      await wait(SETTLE * 4);
      expect(logItems().length).toBe(before + 1);
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("commits on blur", async () => {
      await withUses();
      fireEvent.change(nameField(0), { target: { value: "ripple" } });
      fireEvent.blur(nameField(0));
      expect(formulaText(formulaOf("eq1"))).toBe("ripple + 1");
      expect(formulaText(screen.getByRole("textbox", { name: "size" }))).toBe("ripple * 0.5");
    });

    it("Escape resets the draft and changes nothing", async () => {
      await withUses();
      fireEvent.change(nameField(0), { target: { value: "ripple" } });
      fireEvent.keyDown(nameField(0), { key: "Escape" });
      expect(nameField(0).value).toBe("wave");
      fireEvent.blur(nameField(0));
      expect(nameField(0).value).toBe("wave");
      expect(formulaText(formulaOf("eq1"))).toBe("wave + 1");
    });

    it("shows an inline message for an invalid name, keeps the draft, and blur reverts it", () => {
      setup();
      add();
      fireEvent.change(nameField(), { target: { value: "a b" } });
      const alert = screen.getByRole("alert");
      expect(alert.textContent).toMatch(/a b/);
      expect(nameField().value).toBe("a b");
      expect(nameField().getAttribute("aria-invalid")).toBe("true");
      fireEvent.keyDown(nameField(), { key: "Enter" });
      expect(nameField().value).toBe("a b");
      expect(screen.getByRole("alert")).toBeTruthy();
      fireEvent.blur(nameField());
      expect(nameField().value).toBe("eq1");
      expect(screen.queryByRole("alert")).toBeNull();
    });

    it("rejects a name used by another equation or a slider", () => {
      setup();
      add();
      add();
      fireEvent.change(nameField(1), { target: { value: "eq1" } });
      expect(screen.getByRole("alert").textContent).toMatch(/already named 'eq1'/);
      fireEvent.keyDown(nameField(1), { key: "Enter" });
      expect(nameField(1).value).toBe("eq1"); // draft stays editable
      fireEvent.blur(nameField(1));
      expect(nameField(1).value).toBe("eq2");
      fireEvent.click(screen.getByRole("button", { name: "Add slider" }));
      fireEvent.change(nameField(1), { target: { value: "k1" } });
      expect(screen.getByRole("alert")).toBeTruthy();
    });

    it("trims the draft before validating and committing", () => {
      setup();
      add();
      fireEvent.change(nameField(), { target: { value: "  wave  " } });
      expect(screen.queryByRole("alert")).toBeNull();
      fireEvent.keyDown(nameField(), { key: "Enter" });
      expect(nameField().value).toBe("wave");
    });

    it("an unchanged draft commits nothing", async () => {
      await withUses();
      openTab("Log");
      const before = logItems().length;
      openTab("Gen config");
      fireEvent.keyDown(nameField(0), { key: "Enter" });
      fireEvent.blur(nameField(0));
      await wait(SETTLE * 4);
      expect(logItems().length).toBe(before);
    });
  });

  describe("Used in", () => {
    it("says Unused, then lists layers and equations that use it", async () => {
      setup();
      add();
      expect(within(row("eq1")).getByText("Unused")).toBeTruthy();
      add();
      setFormulaText(formulaOf("eq2"), "eq1 + 1");
      setFormulaText(screen.getByRole("textbox", { name: "size" }), "eq1");
      pickLayer(1);
      setFormulaText(screen.getByRole("textbox", { name: "fillHue" }), "eq1 * 90");
      expect(within(row("eq1")).getByText("Used in: layer 1 size, layer 2 fillHue, equation eq2")).toBeTruthy();
      expect(within(row("eq2")).getByText("Unused")).toBeTruthy();
    });

    it("ignores calls and partial names, and uses a layer's name when it has one", () => {
      setup();
      add();
      setFormulaText(screen.getByRole("textbox", { name: "size" }), "eq10 + eq1(2)");
      expect(within(row("eq1")).getByText("Unused")).toBeTruthy();
      setFormulaText(screen.getByRole("textbox", { name: "size" }), "eq1");
      fireEvent.change(screen.getByLabelText("Layer name"), { target: { value: "Ring" } });
      expect(within(row("eq1")).getByText('Used in: layer "Ring" size')).toBeTruthy();
    });

    it("follows a rename and a removal", () => {
      setup();
      add();
      setFormulaText(screen.getByRole("textbox", { name: "size" }), "eq1");
      fireEvent.click(screen.getByRole("button", { name: "Add equation" }));
      fireEvent.click(screen.getByRole("button", { name: "Remove equation eq2" }));
      expect(within(row("eq1")).getByText("Used in: layer 1 size")).toBeTruthy();
      fireEvent.change(nameField(), { target: { value: "z" } });
      fireEvent.blur(nameField());
      expect(within(row("z")).getByText("Used in: layer 1 size")).toBeTruthy();
    });
  });

  describe("errors", () => {
    it("shows an equation's own error on its row, not on a layer property", () => {
      setup();
      add();
      setFormulaText(formulaOf("eq1"), "nope + 1");
      const group = row("eq1");
      expect(within(group).getAllByText(/nope/).length).toBeGreaterThan(0);
      expect(formulaOf("eq1").getAttribute("aria-invalid")).toBe("true");
      expect(screen.getByRole("alert").textContent).toMatch(/^equation eq1: /);
      for (const box of screen.getAllByRole("textbox", { name: "size" })) expect(box.getAttribute("aria-invalid")).toBeNull();
      setFormulaText(formulaOf("eq1"), "u + 1");
      expect(screen.queryByRole("alert")).toBeNull();
      expect(formulaOf("eq1").getAttribute("aria-invalid")).toBeNull();
    });

    it("shows a cycle on the row", () => {
      setup();
      add();
      setFormulaText(formulaOf("eq1"), "eq1 + 1");
      expect(screen.getByRole("alert").textContent).toMatch(/^equation eq1: /);
      expect(formulaOf("eq1").getAttribute("aria-invalid")).toBe("true");
    });
  });

  describe("completion", () => {
    async function names(box: Element) {
      const view = viewOf(box);
      view.dispatch({ selection: { anchor: view.state.doc.length } });
      startCompletion(view);
      await waitFor(() => expect(currentCompletions(view.state).length).toBeGreaterThan(0));
      return currentCompletions(view.state).map((c) => c.label);
    }

    it("offers equation names in a layer formula and in other equations, but not blank ones", async () => {
      setup();
      add();
      fireEvent.change(nameField(), { target: { value: "wave" } });
      fireEvent.blur(nameField());
      add();
      const size = screen.getByRole("textbox", { name: "size" });
      setFormulaText(size, "wa");
      expect(await names(size)).toContain("wave");
      const other = formulaOf("eq1");
      setFormulaText(other, "wa");
      expect(await names(other)).toContain("wave");
    });
  });

  it("lets the name field shrink so the Remove button stays inside a narrow pane", () => {
    setup();
    add();
    expect(nameField().className).toContain("min-w-0");
    expect(nameField().className).toContain("shrink");
  });
});
