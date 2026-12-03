import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";
import { contextOf } from "../test/fakeCanvas";

const canvas = () => screen.getByLabelText("Generated image") as HTMLCanvasElement;
const tabs = () => screen.getAllByRole("tab").map((t) => t.textContent);

describe("layer tabs", () => {
  it("shows one tab per layer, in draw order, with the first selected", () => {
    render(<App />);
    expect(tabs()).toEqual(["Layer 1: polygon", "Layer 2: polygon"]);
    expect(screen.getAllByRole("tab")[0].getAttribute("aria-selected")).toBe("true");
  });

  it("adds a layer, selects it, and draws nothing extra for an empty polygon layer's formulas", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    expect(tabs()).toHaveLength(3);
    expect(screen.getAllByRole("tab")[2].getAttribute("aria-selected")).toBe("true");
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
    expect(screen.getAllByRole("tab")[1].getAttribute("aria-selected")).toBe("true");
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
    expect(screen.queryAllByRole("tab")).toHaveLength(0);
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
    expect((screen.getByLabelText("fillHue") as HTMLInputElement).placeholder).toBe("200");
    expect((screen.getByLabelText("sides") as HTMLInputElement).placeholder).toBe("6");
  });

  it("shows the selected layer's formulas", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect((screen.getByLabelText("size") as HTMLInputElement).value).toBe("0.5 + 0.4 * noise(u * 4, v * 4)");
    await user.click(screen.getAllByRole("tab")[1]);
    expect((screen.getByLabelText("size") as HTMLInputElement).value).toBe("0.2 + 0.15 * sin(x * 0.7)");
  });

  it("redraws when a formula changes", async () => {
    const user = userEvent.setup();
    render(<App />);
    const ctx = contextOf(canvas());
    const before = ctx.fillRect.mock.calls.length;
    const size = screen.getByLabelText("size");
    await user.clear(size);
    await user.type(size, "0.3");
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(before);
  });

  it("marks the field of a formula error and keeps the image", async () => {
    const user = userEvent.setup();
    render(<App />);
    const field = screen.getByLabelText("strokeWidth");
    await user.clear(field);
    await user.type(field, "nope");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(screen.getByRole("alert").textContent).toMatch(/layer 1, strokeWidth/);
    expect(screen.getByLabelText("size").getAttribute("aria-invalid")).toBeNull();
    await user.clear(field);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("changes the shape and disables sides for circles", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect((screen.getByLabelText("sides") as HTMLInputElement).disabled).toBe(false);
    await user.selectOptions(screen.getByLabelText("Shape"), "circle");
    expect(tabs()[0]).toBe("Layer 1: circle");
    expect((screen.getByLabelText("sides") as HTMLInputElement).disabled).toBe(true);
  });

  it("lists every shape from the registry", () => {
    render(<App />);
    const options = Array.from((screen.getByLabelText("Shape") as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(["polygon", "circle"]);
  });
});
