import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { App } from "../App";

const tabs = () => screen.getAllByRole("tab").map((t) => t.textContent);

describe("sliders panel", () => {
  it("starts with no sliders and adds one named k1 at 0.5", async () => {
    const user = userEvent.setup();
    render(<App />);
    expect(screen.queryByLabelText("Slider name")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    expect((screen.getByLabelText("Slider name") as HTMLInputElement).value).toBe("k1");
    expect((screen.getByLabelText("k1 value") as HTMLInputElement).value).toBe("0.5");
  });

  it("makes a slider usable in formulas and redraws when it moves", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    const size = screen.getByLabelText("size");
    await user.clear(size);
    await user.type(size, "k1");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(screen.getByLabelText("k1 value"), { target: { value: "0.8" } });
    expect((screen.getByLabelText("k1 value") as HTMLInputElement).value).toBe("0.8");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows an error for an invalid slider name", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    const name = screen.getByLabelText("Slider name");
    await user.clear(name);
    await user.type(name, "a b");
    expect(screen.getByRole("alert").textContent).toMatch(/Invalid slider name 'a b'/);
  });

  it("removes a slider", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    await user.click(screen.getByRole("button", { name: "Remove slider k1" }));
    expect(screen.queryByLabelText("Slider name")).toBeNull();
  });
});

describe("scene panel", () => {
  it("shows the scene as JSON that matches the editor", () => {
    render(<App />);
    const json = (screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value;
    const spec = JSON.parse(json);
    expect(spec.layers).toHaveLength(2);
    expect(spec.layers[0].formulas.size).toBe("0.5 + 0.4 * noise(u * 4, v * 4)");
  });

  it("applies edited JSON to the editor", async () => {
    const user = userEvent.setup();
    render(<App />);
    const text = screen.getByLabelText("Scene JSON");
    fireEvent.change(text, { target: { value: JSON.stringify({ layers: [{ shape: "circle", formulas: { size: "0.5" } }] }) } });
    await user.click(screen.getByRole("button", { name: "Apply JSON" }));
    expect(tabs()).toEqual(["Layer 1: circle"]);
    expect((screen.getByLabelText("size") as HTMLInputElement).value).toBe("0.5");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains invalid JSON and leaves the editor alone", async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{ nope" } });
    await user.click(screen.getByRole("button", { name: "Apply JSON" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Not valid JSON/);
    expect(tabs()).toHaveLength(2);
  });

  it("reverts a draft", async () => {
    const user = userEvent.setup();
    render(<App />);
    const text = screen.getByLabelText("Scene JSON") as HTMLTextAreaElement;
    const original = text.value;
    fireEvent.change(text, { target: { value: "{}" } });
    await user.click(screen.getByRole("button", { name: "Revert JSON" }));
    expect((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).toBe(original);
  });

  it("follows edits made elsewhere while there is no draft", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    expect(JSON.parse((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).layers).toHaveLength(3);
  });
});

describe("presets", () => {
  it("lists the presets and loads one, including its grid", async () => {
    const user = userEvent.setup();
    render(<App />);
    const select = screen.getByLabelText("Preset");
    expect(Array.from((select as HTMLSelectElement).options).map((o) => o.textContent)).toContain("Honeycomb (pointy-top hex grid)");
    await user.selectOptions(select, "Honeycomb (pointy-top hex grid)");
    expect((screen.getByLabelText("Grid") as HTMLSelectElement).value).toBe("hex-pointy");
    expect((screen.getByLabelText("Columns") as HTMLInputElement).value).toBe("16");
    expect(tabs()).toEqual(["Layer 1: polygon", "Layer 2: circle"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("slider range settings", () => {
  const addSlider = async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    return user;
  };

  it("lets min be typed through a negative sign and updates the range input", async () => {
    const user = await addSlider();
    const min = screen.getByLabelText("Slider min") as HTMLInputElement;
    await user.clear(min);
    await user.type(min, "-2");
    expect(min.value).toBe("-2");
    expect((screen.getByLabelText("k1 value") as HTMLInputElement).min).toBe("-2");
  });

  it("updates the range input's max and step", async () => {
    const user = await addSlider();
    const max = screen.getByLabelText("Slider max");
    await user.clear(max);
    await user.type(max, "10");
    const step = screen.getByLabelText("Slider step");
    await user.clear(step);
    await user.type(step, "0.5");
    const range = screen.getByLabelText("k1 value") as HTMLInputElement;
    expect(range.max).toBe("10");
    expect(range.step).toBe("0.5");
  });

  it("ignores a step that is zero or negative", async () => {
    const user = await addSlider();
    const step = screen.getByLabelText("Slider step");
    await user.clear(step);
    await user.type(step, "0");
    expect((screen.getByLabelText("k1 value") as HTMLInputElement).step).toBe("0.01");
    await user.clear(step);
    await user.type(step, "-1");
    expect((screen.getByLabelText("k1 value") as HTMLInputElement).step).toBe("0.01");
  });
});

describe("scene panel keeps grid and sliders", () => {
  it("applying JSON keeps the grid and the sliders", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText("Grid"), "hex-flat");
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    fireEvent.change(screen.getByLabelText("Scene JSON"), {
      target: { value: JSON.stringify({ layers: [{ shape: "circle", formulas: { size: "k1" } }] }) },
    });
    await user.click(screen.getByRole("button", { name: "Apply JSON" }));
    expect((screen.getByLabelText("Grid") as HTMLSelectElement).value).toBe("hex-flat");
    expect((screen.getByLabelText("k1 value") as HTMLInputElement).value).toBe("0.5");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps a draft while other things change, and Revert then shows the current scene", async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{}" } });
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    expect((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).toBe("{}");
    await user.click(screen.getByRole("button", { name: "Revert JSON" }));
    expect(JSON.parse((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).layers).toHaveLength(3);
  });

  it("resets the preset select after loading", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText("Preset"), "Honeycomb (flat-top hex grid)");
    expect((screen.getByLabelText("Grid") as HTMLSelectElement).value).toBe("hex-flat");
    expect((screen.getByLabelText("Preset") as HTMLSelectElement).value).toBe("");
  });

  it("shows a bad scene as a single alert", async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "[]" } });
    await user.click(screen.getByRole("button", { name: "Apply JSON" }));
    expect(screen.getAllByRole("alert")).toHaveLength(1);
  });
});
