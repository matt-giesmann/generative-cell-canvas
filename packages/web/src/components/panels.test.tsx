import { describe, it, expect } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PRESET_LIMITS } from "@gcc/core";
import { App } from "../App";
import { formatSliderValue } from "./SlidersPanel";
import { contextOf } from "../test/fakeCanvas";
import { formulaText, setFormulaText } from "../test/editors";
import { layerOptions, openTab } from "../test/openTab";

const tabs = () => layerOptions().map((t) => t.textContent);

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
    setFormulaText(size, "k1");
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
    expect(screen.getByText(/Invalid slider name 'a b'/).getAttribute("role")).toBe("alert");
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
    openTab("Setup");
    const text = screen.getByLabelText("Scene JSON");
    fireEvent.change(text, { target: { value: JSON.stringify({ layers: [{ shape: "circle", formulas: { size: "0.5" } }] }) } });
    await user.click(screen.getByRole("button", { name: "Apply JSON" }));
    openTab("Gen config");
    expect(tabs()).toEqual(["1. Layer 1 (circle)"]);
    expect(formulaText(screen.getByLabelText("size"))).toBe("0.5");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains invalid JSON and leaves the editor alone", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{ nope" } });
    await user.click(screen.getByRole("button", { name: "Apply JSON" }));
    expect(screen.getByText(/Not valid JSON/).getAttribute("role")).toBe("alert");
    openTab("Gen config");
    expect(tabs()).toHaveLength(2);
  });

  it("reverts a draft", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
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
    expect(tabs()).toEqual(["1. Layer 1 (polygon)", "2. Layer 2 (circle)"]);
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
    openTab("Setup");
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
    openTab("Setup");
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{}" } });
    openTab("Gen config");
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    openTab("Setup");
    expect((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).toBe("{}");
    await user.click(screen.getByRole("button", { name: "Revert JSON" }));
    expect(JSON.parse((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).layers).toHaveLength(3);
  });

  it("warns when the scene changed after the JSON draft was started, and not before", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{}" } });
    expect(screen.queryByText(/changed since you started editing/)).toBeNull();
    openTab("Gen config");
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    openTab("Setup");
    expect(screen.getByText(/changed since you started editing/).textContent).toMatch(/Apply JSON will replace/);
    await user.click(screen.getByRole("button", { name: "Revert JSON" }));
    expect(screen.queryByText(/changed since you started editing/)).toBeNull();
  });

  it("warns when the background is edited after the draft was started", () => {
    render(<App />);
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{}" } });
    fireEvent.change(screen.getByLabelText("Background hue"), { target: { value: "123" } });
    expect(screen.getByText(/changed since you started editing/)).toBeTruthy();
  });

  it("drops the draft and the hint when a preset is loaded over it", async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{}" } });
    await user.selectOptions(screen.getByLabelText("Preset"), "Honeycomb (flat-top hex grid)");
    expect(screen.queryByText(/changed since you started editing/)).toBeNull();
    expect((screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value).not.toBe("{}");
  });

  it("stops adding layers and sliders at the preset limits, and says why", async () => {
    render(<App />);
    const addLayer = screen.getByRole("button", { name: "Add layer" }) as HTMLButtonElement;
    const addSlider = screen.getByRole("button", { name: "Add slider" }) as HTMLButtonElement;
    for (let i = 0; i < 30; i++) fireEvent.click(addLayer);
    expect(addLayer.disabled).toBe(true);
    expect(layerOptions()).toHaveLength(PRESET_LIMITS.layers);
    expect(screen.getByText(/at most 32 layers/)).toBeTruthy();
    expect(addLayer.getAttribute("aria-describedby")).toBeTruthy();
    for (let i = 0; i < 32; i++) fireEvent.click(addSlider);
    expect(addSlider.disabled).toBe(true);
    expect(screen.getByText(/at most 32 sliders/)).toBeTruthy();
    expect(addSlider.getAttribute("aria-describedby")).toBeTruthy();
  }, 120000);

  it("resets the preset select after loading", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.selectOptions(screen.getByLabelText("Preset"), "Honeycomb (flat-top hex grid)");
    expect((screen.getByLabelText("Grid") as HTMLSelectElement).value).toBe("hex-flat");
    expect((screen.getByLabelText("Preset") as HTMLSelectElement).value).toBe("");
  });

  it("shows a bad scene as an alert", async () => {
    const user = userEvent.setup();
    render(<App />);
    openTab("Setup");
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "[]" } });
    await user.click(screen.getByRole("button", { name: "Apply JSON" }));
    expect(screen.getByText(/Scene must be an object/).getAttribute("role")).toBe("alert");
  });
});

describe("slider validation and groups", () => {
  it("keeps the box and the state in agreement for min and max", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    const range = screen.getByLabelText("k1 value") as HTMLInputElement;
    const max = screen.getByLabelText("Slider max") as HTMLInputElement;
    await user.clear(max);
    await user.type(max, "0");
    expect(max.getAttribute("aria-invalid")).toBe("true");
    expect(range.max).toBe("1");
    await user.tab();
    expect(max.value).toBe("1");
    const min = screen.getByLabelText("Slider min") as HTMLInputElement;
    await user.clear(min);
    await user.type(min, "1");
    expect(min.getAttribute("aria-invalid")).toBe("true");
    expect(range.min).toBe("0");
  });

  it("clamps the shown value when the range shrinks", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    const max = screen.getByLabelText("Slider max");
    await user.clear(max);
    await user.type(max, "0.2");
    expect((screen.getByLabelText("k1 value") as HTMLInputElement).value).toBe("0.2");
    expect(screen.getByRole("group", { name: "Slider k1" }).querySelector("output")!.textContent).toBe("0.20");
  });

  it("handles two sliders independently and removes one without touching the other", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    fireEvent.change(screen.getByLabelText("k2 value"), { target: { value: "0.9" } });
    const g1 = within(screen.getByRole("group", { name: "Slider k1" }));
    const g2 = within(screen.getByRole("group", { name: "Slider k2" }));
    expect((g1.getByLabelText("k1 value") as HTMLInputElement).value).toBe("0.5");
    expect((g2.getByLabelText("k2 value") as HTMLInputElement).value).toBe("0.9");
    await user.clear(g1.getByLabelText("Slider max"));
    await user.type(g1.getByLabelText("Slider max"), "4");
    expect((g2.getByLabelText("Slider max") as HTMLInputElement).value).toBe("1");
    await user.click(screen.getByRole("button", { name: "Remove slider k1" }));
    expect(screen.queryByRole("group", { name: "Slider k1" })).toBeNull();
    expect((screen.getByLabelText("k2 value") as HTMLInputElement).value).toBe("0.9");
  });

  it("survives duplicate names, says so, and the last one wins", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    expect(screen.queryByText(/Duplicate names/)).toBeNull();
    const size = screen.getByLabelText("size");
    setFormulaText(size, "k1");
    const name2 = within(screen.getByRole("group", { name: "Slider k2" })).getByLabelText("Slider name");
    await user.clear(name2);
    await user.type(name2, "k1");
    expect(screen.getByText("Duplicate names: the last one is used")).toBeTruthy();
    expect(screen.queryByText(/Invalid slider name|reserved/)).toBeNull();
    expect(screen.getAllByRole("group", { name: "Slider k1" })).toHaveLength(2);
  });

  it("redraws with different geometry when the slider moves", async () => {
    const user = userEvent.setup();
    render(<App />);
    await user.click(screen.getByRole("button", { name: "Add slider" }));
    const size = screen.getByLabelText("size");
    setFormulaText(size, "0.2 + 0.7 * k1");
    const ctx = contextOf(screen.getByLabelText("Generated image") as HTMLCanvasElement);
    const snapshot = () => JSON.stringify(ctx.moveTo.mock.calls.concat(ctx.arc.mock.calls));
    ctx.moveTo.mockClear();
    ctx.arc.mockClear();
    fireEvent.change(screen.getByLabelText("k1 value"), { target: { value: "0.1" } });
    const low = snapshot();
    ctx.moveTo.mockClear();
    ctx.arc.mockClear();
    fireEvent.change(screen.getByLabelText("k1 value"), { target: { value: "0.9" } });
    const high = snapshot();
    expect(low.length).toBeGreaterThan(2);
    expect(high).not.toBe(low);
  });
});

describe("formatSliderValue", () => {
  it("shows as many decimals as the step has", () => {
    expect(formatSliderValue(0.30000000000000004, 0.01)).toBe("0.30");
    expect(formatSliderValue(3, 1)).toBe("3");
    expect(formatSliderValue(0.5, 0.25)).toBe("0.50");
    expect(formatSliderValue(0.5, 1e-7)).toBe("0.500000");
  });
});
