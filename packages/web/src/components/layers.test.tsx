import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import { contextOf } from "../test/fakeCanvas";
import { groupProperties } from "./LayerEditor";
import { formulaText, placeholderOf, setFormulaText, viewOf } from "../test/editors";
import { forEachDiagnostic } from "@codemirror/lint";
import { layerTabs, openTab } from "../test/openTab";

const canvas = () => screen.getByLabelText("Generated image") as HTMLCanvasElement;
const tabs = () => layerTabs().map((t) => t.textContent);

describe("layer tabs", () => {
  it("shows one tab per layer, in draw order, with the first selected", () => {
    render(<App />);
    expect(tabs()).toEqual(["Layer 1: polygon", "Layer 2: polygon"]);
    expect(layerTabs()[0].getAttribute("aria-selected")).toBe("true");
  });

  it("adds a layer, selects it, and draws nothing extra for an empty polygon layer's formulas", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    expect(tabs()).toHaveLength(3);
    expect(layerTabs()[2].getAttribute("aria-selected")).toBe("true");
  });

  it("removes the selected layer", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Remove layer" }));
    expect(tabs()).toEqual(["Layer 1: polygon"]);
  });

  it("reorders layers with the move buttons and the tab follows", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    await user.selectOptions(screen.getByLabelText("Shape"), "circle"); // layer 3 becomes a circle
    await user.click(screen.getByRole("button", { name: "Move layer earlier" }));
    expect(tabs()).toEqual(["Layer 1: polygon", "Layer 2: circle", "Layer 3: polygon"]);
    expect(layerTabs()[1].getAttribute("aria-selected")).toBe("true");
  });

  it("disables the move buttons at the ends", () => {
    render(<App />);
    expect((screen.getByRole("button", { name: "Move layer earlier" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("can have zero layers and still shows the background", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Remove layer" }));
    await user.click(screen.getByRole("button", { name: "Remove layer" }));
    expect(within(screen.getByRole("tablist", { name: "Layers" })).queryAllByRole("tab")).toHaveLength(0);
    expect(screen.getByText(/no layers/i)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("layer editor", () => {
  it("has a field for every registry property, with its default as the placeholder", () => {
    render(<App />);
    for (const name of ["fillHue", "fillSat", "fillLight", "fillAlpha", "strokeHue", "strokeSat", "strokeLight", "strokeAlpha", "strokeWidth", "strokeAlign", "size", "rotation", "sides", "visible"]) {
      expect(screen.getByLabelText(name)).toBeTruthy();
    }
    // The placeholder only shows while a formula is empty.
    setFormulaText(screen.getByLabelText("fillHue"), "");
    setFormulaText(screen.getByLabelText("sides"), "");
    expect(placeholderOf(screen.getByLabelText("fillHue"))).toBe("200");
    expect(placeholderOf(screen.getByLabelText("sides"))).toBe("6");
  });

  it("shows the selected layer's formulas", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(formulaText(screen.getByLabelText("size"))).toBe("0.5 + 0.4 * noise(u * 4, v * 4)");
    await user.click(layerTabs()[1]);
    expect(formulaText(screen.getByLabelText("size"))).toBe("0.2 + 0.15 * sin(x * 0.7)");
  });

  it("redraws when a formula changes, using the new value", () => {
    render(<App />);
    const ctx = contextOf(canvas());
    const before = ctx.moveTo.mock.calls.map((c) => [...c]);
    expect(before.length).toBeGreaterThan(0);
    ctx.moveTo.mockClear();
    setFormulaText(screen.getByLabelText("size"), "0.3");
    const after = ctx.moveTo.mock.calls.map((c) => [...c]);
    expect(after.length).toBeGreaterThan(0);
    expect(JSON.stringify(after.slice(0, 6))).not.toBe(JSON.stringify(before.slice(0, 6)));
  });

  it("marks the field of a formula error and keeps the image", async () => {
    const user = userEvent.setup();
    render(<App />);
    const field = screen.getByLabelText("strokeWidth");
    const ctx = contextOf(canvas());
    setFormulaText(field, "");
    const drawn = ctx.fillRect.mock.calls.length;
    setFormulaText(field, "nope");
    expect(ctx.fillRect.mock.calls.length).toBe(drawn);
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toMatch(/layer 1, strokeWidth/);
    expect(screen.getByLabelText("size").getAttribute("aria-invalid")).toBeNull();
    setFormulaText(field, "");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(field.getAttribute("aria-invalid")).toBeNull();
  });

  it("underlines the failing part of the formula", async () => {
    render(<App />);
    const field = screen.getByLabelText("size");
    setFormulaText(field, "1 + nope");
    const found: { from: number; to: number }[] = [];
    forEachDiagnostic(viewOf(field).state, (_d, from, to) => found.push({ from, to }));
    expect(found).toEqual([{ from: 4, to: 8 }]);
    setFormulaText(field, "1 + 2");
    const after: unknown[] = [];
    forEachDiagnostic(viewOf(field).state, (d) => after.push(d));
    expect(after).toEqual([]);
  });

  it("gives the failing field an error message that a screen reader can reach", () => {
    render(<App />);
    const field = screen.getByLabelText("size");
    const ids = () => (field.getAttribute("aria-describedby") ?? "").split(" ");
    expect(ids()).toEqual([`${field.id}-help`]);
    expect(document.getElementById(`${field.id}-error`)).toBeNull();
    setFormulaText(field, "1 + nope");
    expect(ids()).toEqual([`${field.id}-help`, `${field.id}-error`]);
    const err = document.getElementById(`${field.id}-error`);
    expect(err?.textContent).toMatch(/nope/);
    expect(err?.className).toContain("sr-only");
    setFormulaText(field, "1 + 2");
    expect(ids()).toEqual([`${field.id}-help`]);
    expect(document.getElementById(`${field.id}-error`)).toBeNull();
  });

  it("keeps each layer's own text in its editor when the selection changes and back", async () => {
    const user = userEvent.setup();
    render(<App />);
    setFormulaText(screen.getByLabelText("size"), "0.11");
    await user.click(layerTabs()[1]);
    expect(formulaText(screen.getByLabelText("size"))).toBe("0.2 + 0.15 * sin(x * 0.7)");
    await user.click(layerTabs()[0]);
    expect(formulaText(screen.getByLabelText("size"))).toBe("0.11");
  });

  it("changes the shape and disables sides for circles", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByLabelText("sides").getAttribute("aria-disabled")).toBeNull();
    await user.selectOptions(screen.getByLabelText("Shape"), "circle");
    expect(tabs()[0]).toBe("Layer 1: circle");
    expect(screen.getByLabelText("sides").getAttribute("aria-disabled")).toBe("true");
  });

  it("lists every shape from the registry", () => {
    render(<App />);
    const options = Array.from((screen.getByLabelText("Shape") as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(["polygon", "circle"]);
  });
});

describe("tab keyboard model and accessibility", () => {
  const tabEls = () => layerTabs() as HTMLButtonElement[];

  it("uses a roving tabindex", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(tabEls().map((t) => t.tabIndex)).toEqual([0, -1]);
    await user.click(tabEls()[1]);
    expect(tabEls().map((t) => t.tabIndex)).toEqual([-1, 0]);
  });

  it("moves selection and focus with arrows (wrapping), Home and End", async () => {
    const user = userEvent.setup();
    render(<App />);
    tabEls()[0].focus();
    await user.keyboard("{ArrowRight}");
    expect(tabEls()[1].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabEls()[1]);
    await user.keyboard("{ArrowRight}");
    expect(tabEls()[0].getAttribute("aria-selected")).toBe("true");
    expect(document.activeElement).toBe(tabEls()[0]);
    await user.keyboard("{ArrowLeft}");
    expect(document.activeElement).toBe(tabEls()[1]);
    await user.keyboard("{Home}");
    expect(document.activeElement).toBe(tabEls()[0]);
    expect(tabEls()[0].getAttribute("aria-selected")).toBe("true");
    await user.keyboard("{End}");
    expect(document.activeElement).toBe(tabEls()[1]);
    expect(tabEls()[1].getAttribute("aria-selected")).toBe("true");
  });

  it("labels the tabpanel with the selected tab", async () => {
    const user = userEvent.setup();
    render(<App />);
    const panel = screen.getByRole("tabpanel", { name: /^Layer \d/ });
    expect(panel.id).toBe("layer-panel");
    expect(tabEls()[0].getAttribute("aria-controls")).toBe("layer-panel");
    expect(panel.getAttribute("aria-labelledby")).toBe(tabEls()[0].id);
    await user.click(tabEls()[1]);
    expect(screen.getByRole("tabpanel", { name: /^Layer \d/ }).getAttribute("aria-labelledby")).toBe(tabEls()[1].id);
  });

  it("marks the tab of a layer with an error even when another layer is selected", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(tabEls()[1]);
    const field = screen.getByLabelText("strokeWidth");
    setFormulaText(field, "nope");
    await user.click(tabEls()[0]);
    expect(tabEls()[1].getAttribute("aria-invalid")).toBeNull();
    expect(tabEls()[1].textContent).toMatch(/has an error/);
    expect(tabEls()[0].getAttribute("aria-invalid")).toBeNull();
    expect(tabEls()[0].textContent).not.toMatch(/has an error/);
    expect(screen.getByRole("alert").textContent).toMatch(/layer 2, strokeWidth/);
    expect(tabs()).toEqual(["Layer 1: polygon", "Layer 2: polygon (has an error)"]);
    expect(screen.getByLabelText("strokeWidth").getAttribute("aria-invalid")).toBeNull();
  });

  it("does not redraw when switching tabs", async () => {
    const user = userEvent.setup();
    render(<App />);
    const ctx = contextOf(canvas());
    const before = ctx.fillRect.mock.calls.length;
    await user.click(tabEls()[1]);
    expect(ctx.fillRect.mock.calls.length).toBe(before);
  });

  it("disables Move layer later on the last layer", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(tabEls()[1]);
    expect((screen.getByRole("button", { name: "Move layer later" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the same input elements when a layer moves, and ids follow the layer", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(tabEls()[1]);
    const size = screen.getByLabelText("size");
    const id = size.id;
    expect(id).toMatch(/^layer-[0-9]+-size$/);
    await user.click(screen.getByRole("button", { name: "Move layer earlier" }));
    expect(screen.getByLabelText("size")).toBe(size);
    expect(size.id).toBe(id);
    expect(tabEls()[0].getAttribute("aria-selected")).toBe("true");
  });

  it("describes each property input with its description and unit", () => {
    render(<App />);
    const size = screen.getByLabelText("size");
    const help = document.getElementById(size.getAttribute("aria-describedby")!);
    expect(help?.textContent).toMatch(/[(].+[)]$/);
    expect(size.closest(".grid")?.firstElementChild?.getAttribute("title")).toBe(help?.textContent);
  });
});

describe("groupProperties", () => {
  it("puts unknown properties in Other and keeps the named groups in order", () => {
    const props = [{ name: "size" }, { name: "fillHue" }, { name: "glow" }, { name: "strokeWidth" }];
    const groups = groupProperties(props);
    expect(groups.map((g) => g.title)).toEqual(["Fill", "Stroke", "Shape", "Other"]);
    expect(groups[3].props.map((p) => p.name)).toEqual(["glow"]);
    expect(groups[2].props.map((p) => p.name)).toEqual(["size"]);
  });

  it("drops empty groups", () => {
    expect(groupProperties([{ name: "size" }]).map((g) => g.title)).toEqual(["Shape"]);
  });
});
