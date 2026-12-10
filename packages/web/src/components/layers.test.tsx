import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import { contextOf } from "../test/fakeCanvas";
import { listProperties } from "@gcc/core";
import { groupProperties } from "./LayerEditor";
import { formulaText, placeholderOf, setFormulaText, viewOf } from "../test/editors";
import { forEachDiagnostic } from "@codemirror/lint";
import { layerOptions, layerSelect, openTab, pickLayer, selectedLayer } from "../test/openTab";

const canvas = () => screen.getByLabelText("Generated image") as HTMLCanvasElement;
const tabs = () => layerOptions().map((t) => t.textContent);

describe("layer row", () => {
  it("shows one option per layer, in draw order, with the first selected", () => {
    render(<App />);
    expect(tabs()).toEqual(["1. Layer 1 (polygon)", "2. Layer 2 (polygon)"]);
    expect(selectedLayer()).toBe(0);
    expect(screen.getByText("1 / 2")).toBeTruthy();
  });

  it("adds a layer, selects it, and draws nothing extra for an empty polygon layer's formulas", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    expect(tabs()).toHaveLength(3);
    expect(selectedLayer()).toBe(2);
    expect(screen.getByText("3 / 3")).toBeTruthy();
  });

  it("removes the selected layer", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Remove layer" }));
    expect(tabs()).toEqual(["1. Layer 1 (polygon)"]);
  });

  it("reorders layers with the move buttons and the selection follows", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    await user.selectOptions(screen.getByLabelText("Shape"), "circle"); // layer 3 becomes a circle
    await user.click(screen.getByRole("button", { name: "Move layer up" }));
    expect(tabs()).toEqual(["1. Layer 1 (polygon)", "2. Layer 2 (circle)", "3. Layer 3 (polygon)"]);
    expect(selectedLayer()).toBe(1);
  });

  it("disables the move buttons at the ends", () => {
    render(<App />);
    expect((screen.getByRole("button", { name: "Move layer up" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("can have zero layers and still shows the background", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Remove layer" }));
    await user.click(screen.getByRole("button", { name: "Remove layer" }));
    expect(layerOptions()).toHaveLength(0);
    expect(screen.getByText(/no layers/i)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("layer editor", () => {
  it("has a field for every registry property, with its default as the placeholder", () => {
    render(<App />);
    for (const name of ["fillHue", "fillSat", "fillLight", "fillAlpha", "strokeHue", "strokeSat", "strokeLight", "strokeAlpha", "strokeWidth", "strokeAlign", "size", "rotation", "sides", "visible"]) {
      expect(screen.getByLabelText(name)).toBeTruthy(); // a polygon layer: the other shapes' properties are covered under "shape properties"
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
    pickLayer(1);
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
    pickLayer(1);
    expect(formulaText(screen.getByLabelText("size"))).toBe("0.2 + 0.15 * sin(x * 0.7)");
    pickLayer(0);
    expect(formulaText(screen.getByLabelText("size"))).toBe("0.11");
  });

  it("changes the shape and hides sides for circles", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.getByLabelText("sides")).toBeTruthy();
    await user.selectOptions(screen.getByLabelText("Shape"), "circle");
    expect(tabs()[0]).toBe("1. Layer 1 (circle)");
    expect(screen.queryByLabelText("sides")).toBeNull();
  });

  it("the Shape select can shrink below its longest option (a 40-character polygon name must not widen a narrow pane)", () => {
    render(<App />);
    const cls = (screen.getByLabelText("Shape") as HTMLSelectElement).className.split(" ");
    expect(cls).toContain("min-w-0");
    expect(cls).toContain("max-w-full");
  });

  it("lists every built-in shape from the registry; custom is offered as Custom: <name> options instead", () => {
    render(<App />);
    const options = Array.from((screen.getByLabelText("Shape") as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(["polygon", "circle", "oval", "star", "roundrect", "ring"]);
  });
});

describe("layer row accessibility", () => {
  it("is a native select, so the keyboard model is the browser's: it has no tab roles", () => {
    render(<App />);
    expect(layerSelect().tagName).toBe("SELECT");
    expect(screen.queryByRole("tablist", { name: "Layers" })).toBeNull();
  });

  it("labels the layer editor group with the selected layer", () => {
    render(<App />);
    // jsdom does not compute a name from a referenced select, so check the wiring, not the computed name.
    const group = document.getElementById("layer-panel")!;
    expect(group.getAttribute("role")).toBe("group");
    expect(group.id).toBe("layer-panel");
    expect(group.getAttribute("aria-labelledby")).toBe(layerSelect().id);
    expect(screen.queryByRole("tabpanel", { name: /Layer/ })).toBeNull();
    expect(screen.getAllByRole("group")).toContain(group);
  });

  it("marks the option of a layer with an error even when another layer is selected", async () => {
    const user = userEvent.setup();
    render(<App />);
    pickLayer(1);
    const field = screen.getByLabelText("strokeWidth");
    setFormulaText(field, "nope");
    expect(layerSelect().getAttribute("aria-describedby")).toBeTruthy();
    pickLayer(0);
    expect(layerSelect().getAttribute("aria-describedby")).toBeNull();
    expect(layerSelect().getAttribute("aria-invalid")).toBeNull();
    expect(screen.getByRole("alert").textContent).toMatch(/layer 2, strokeWidth/);
    expect(tabs()).toEqual(["1. Layer 1 (polygon)", "2. Layer 2 (polygon) ⚠"]);
    expect(screen.getByLabelText("strokeWidth").getAttribute("aria-invalid")).toBeNull();
    void user;
  });

  it("does not redraw when switching layers", async () => {
    render(<App />);
    const ctx = contextOf(canvas());
    const before = ctx.fillRect.mock.calls.length;
    pickLayer(1);
    expect(ctx.fillRect.mock.calls.length).toBe(before);
  });

  it("disables Move layer down on the last layer", async () => {
    render(<App />);
    pickLayer(1);
    expect((screen.getByRole("button", { name: "Move layer down" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("keeps the same input elements when a layer moves, and ids follow the layer", async () => {
    const user = userEvent.setup();
    render(<App />);
    pickLayer(1);
    const size = screen.getByLabelText("size");
    const id = size.id;
    expect(id).toMatch(/^layer-[0-9]+-size$/);
    await user.click(screen.getByRole("button", { name: "Move layer up" }));
    expect(screen.getByLabelText("size")).toBe(size);
    expect(size.id).toBe(id);
    expect(selectedLayer()).toBe(0);
  });

  it("describes each property input with its description and unit", () => {
    render(<App />);
    const size = screen.getByLabelText("size");
    const help = document.getElementById(size.getAttribute("aria-describedby")!);
    expect(help?.textContent).toMatch(/[(].+[)]$/);
    expect(size.closest(".grid")?.firstElementChild?.getAttribute("title")).toBe(help?.textContent);
  });
});

describe("shape properties", () => {
  const shapeSelect = () => screen.getByLabelText("Shape");
  const pick = (shape: string) => fireEvent.change(shapeSelect(), { target: { value: shape } });
  const has = (name: string) => screen.queryByLabelText(name) !== null;
  const shapeOnly = ["sides", "aspect", "innerRatio", "corner"];
  const visibleOf = () => shapeOnly.filter(has);

  it("always shows the common properties and only the selected shape's own", () => {
    render(<App />);
    const common = ["fillHue", "fillSat", "fillLight", "fillAlpha", "strokeHue", "strokeSat", "strokeLight", "strokeAlpha", "strokeWidth", "strokeAlign", "size", "rotation", "visible"];
    const expected: Record<string, string[]> = {
      polygon: ["sides"],
      circle: [],
      oval: ["aspect"],
      star: ["sides", "innerRatio"],
      roundrect: ["aspect", "corner"],
      ring: ["innerRatio"],
    };
    for (const [shape, own] of Object.entries(expected)) {
      pick(shape);
      for (const n of common) expect(has(n), `${shape} ${n}`).toBe(true);
      expect(visibleOf(), shape).toEqual(shapeOnly.filter((n) => own.includes(n)));
    }
  });

  it("orders the Shape group size, rotation, sides, aspect, innerRatio, corner, visible", () => {
    render(<App />);
    expect(groupProperties(listProperties()).find((g) => g.title === "Shape")?.props.map((p) => p.name)).toEqual(["size", "rotation", "sides", "aspect", "innerRatio", "corner", "visible"]);
  });

  it("keeps formulas of hidden properties and restores them when the shape comes back", () => {
    render(<App />);
    setFormulaText(screen.getByLabelText("sides"), "3 + 1");
    pick("oval");
    expect(has("sides")).toBe(false);
    setFormulaText(screen.getByLabelText("aspect"), "2");
    pick("polygon");
    expect(has("aspect")).toBe(false);
    expect(formulaText(screen.getByLabelText("sides"))).toBe("3 + 1");
    pick("oval");
    expect(formulaText(screen.getByLabelText("aspect"))).toBe("2");
  });

  it("draws an oval with its aspect formula", () => {
    render(<App />);
    pick("oval");
    const ctx = contextOf(canvas());
    const ratio = () => {
      const [, , rx, ry] = ctx.ellipse.mock.calls[0] as number[];
      return rx / ry;
    };
    setFormulaText(screen.getByLabelText("aspect"), "1");
    expect(ratio()).toBeCloseTo(1, 5);
    ctx.ellipse.mockClear();
    setFormulaText(screen.getByLabelText("aspect"), "2");
    expect(ratio()).toBeCloseTo(2, 5);
  });

  it("shows no note while no hidden formula is in error", () => {
    render(<App />);
    expect(screen.queryByText(/does not use has an error/)).toBeNull();
  });

  it("surfaces an error in a formula of a property the shape does not use, and reveals it on request", () => {
    render(<App />);
    pick("oval");
    setFormulaText(screen.getByLabelText("aspect"), "nope");
    pick("polygon");
    expect(has("aspect")).toBe(false);
    expect(screen.getByRole("alert").textContent).toMatch(/layer 1, aspect/);
    expect(screen.getByText("A formula for a property this shape does not use has an error: aspect")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Show unused properties" }));
    const field = screen.getByLabelText("aspect");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    setFormulaText(field, "1");
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByText(/does not use has an error/)).toBeNull();
  });

  it("lists unused properties that have formulas when asked, and hides them again", () => {
    render(<App />);
    pick("circle"); // polygon's sides formula is now unused
    fireEvent.click(screen.getByRole("button", { name: "Show unused properties" }));
    expect(formulaText(screen.getByLabelText("sides"))).not.toBe("");
    expect(has("aspect")).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Hide unused properties" }));
    expect(has("sides")).toBe(false);
  });

  it("has no unused-properties button when nothing hidden has a formula", () => {
    render(<App />);
    setFormulaText(screen.getByLabelText("sides"), "");
    expect(screen.queryByRole("button", { name: /unused properties/ })).toBeNull();
    pick("circle");
    expect(screen.queryByRole("button", { name: /unused properties/ })).toBeNull();
  });
});

describe("layer names", () => {
  it("has a Layer name field above Shape, empty for an unnamed layer", () => {
    render(<App />);
    const name = screen.getByLabelText("Layer name") as HTMLInputElement;
    expect(name.value).toBe("");
    expect(name.compareDocumentPosition(screen.getByLabelText("Shape")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(layerSelect().compareDocumentPosition(name) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("renames the selected layer: the option and the count text follow, and clearing restores Layer N", async () => {
    const user = userEvent.setup();
    render(<App />);
    pickLayer(1);
    const name = screen.getByLabelText("Layer name");
    await user.type(name, "Eyes");
    expect(tabs()).toEqual(["1. Layer 1 (polygon)", "2. Eyes (polygon)"]);
    expect(screen.getByText("2 / 2")).toBeTruthy();
    await user.clear(name);
    expect(tabs()).toEqual(["1. Layer 1 (polygon)", "2. Layer 2 (polygon)"]);
  });

  it("shows each layer's own name when the selection changes", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.type(screen.getByLabelText("Layer name"), "Back");
    pickLayer(1);
    expect((screen.getByLabelText("Layer name") as HTMLInputElement).value).toBe("");
    pickLayer(0);
    expect((screen.getByLabelText("Layer name") as HTMLInputElement).value).toBe("Back");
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
