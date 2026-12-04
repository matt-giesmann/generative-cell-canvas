import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SHIPPED_PRESETS } from "@gcc/core";
import { App } from "../App";
import { createPresetStore, PRESETS_KEY } from "../storage/presetStore";
import { MemoryStorage } from "../test/memoryStorage";

const setup = (mem = new MemoryStorage()) => {
  const store = createPresetStore(mem);
  render(<App store={store} />);
  return { store, mem, user: userEvent.setup() };
};
const tabs = () => screen.getAllByRole("tab").map((t) => t.textContent);
const seed = () => (screen.getByLabelText("Seed") as HTMLInputElement).value;

describe("presets panel: shipped presets", () => {
  it("restores grid, seed and sliders, not only layers and background", async () => {
    const { user } = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "99" } });
    expect(seed()).toBe("99");
    await user.selectOptions(screen.getByLabelText("Preset"), "Noise field (with sliders)");
    expect(seed()).toBe("1");
    expect((screen.getByLabelText("Columns") as HTMLInputElement).value).toBe("24");
    expect((screen.getByLabelText("scale value") as HTMLInputElement).value).toBe("4");
    expect((screen.getByLabelText("shift value") as HTMLInputElement).value).toBe("200");
    expect(tabs()).toEqual(["Layer 1: circle"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("lists every shipped preset", () => {
    setup();
    const options = Array.from((screen.getByLabelText("Preset") as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(["", ...SHIPPED_PRESETS.map((p) => p.name)]);
  });
});

describe("presets panel: saved presets", () => {
  it("saves the working scene under a name and lists it", async () => {
    const { user, store } = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "7" } });
    await user.type(screen.getByLabelText("Preset name"), "My scene");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Load My scene" })).toBeTruthy();
    expect(screen.getByText('Saved "My scene".')).toBeTruthy();
    expect(store.list().presets.map((p) => [p.name, p.seed])).toEqual([["My scene", 7]]);
  });

  it("asks for a name first", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Enter a name/);
  });

  it("explains why the scene cannot be saved and saves nothing", async () => {
    const { user, store } = setup();
    await user.clear(screen.getByLabelText("Columns"));
    await user.type(screen.getByLabelText("Preset name"), "Broken");
    await user.click(screen.getByRole("button", { name: "Save" }));
    // The status bar shows the same problem, so look only inside the Presets panel.
    expect(within(screen.getByRole("region", { name: "Presets" })).getByRole("alert").textContent).toMatch(/Columns must be a number/);
    expect(store.list().presets).toEqual([]);
  });

  it("loads a saved preset back into the editor and puts its name in the name field", async () => {
    const { user } = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "7" } });
    await user.type(screen.getByLabelText("Preset name"), "Seven");
    await user.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "55" } });
    await user.clear(screen.getByLabelText("Preset name"));
    await user.click(screen.getByRole("button", { name: "Load Seven" }));
    expect(seed()).toBe("7");
    expect((screen.getByLabelText("Preset name") as HTMLInputElement).value).toBe("Seven");
  });

  it("replaces a preset with the same name and Undo brings the old one back", async () => {
    const { user, store } = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "1" } });
    await user.type(screen.getByLabelText("Preset name"), "Same");
    await user.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "2" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText('Replaced the saved preset "Same".')).toBeTruthy();
    expect(store.list().presets.map((p) => p.seed)).toEqual([2]);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(store.list().presets.map((p) => p.seed)).toEqual([1]);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("deletes a preset and Undo restores it", async () => {
    const { user, store } = setup();
    await user.type(screen.getByLabelText("Preset name"), "Gone");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByRole("button", { name: "Delete Gone" }));
    expect(screen.queryByRole("button", { name: "Load Gone" })).toBeNull();
    expect(store.list().presets).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("button", { name: "Load Gone" })).toBeTruthy();
    expect(store.list().presets.map((p) => p.name)).toEqual(["Gone"]);
  });

  it("shows a notice for saved presets that cannot be read, and still lists the good ones", () => {
    const mem = new MemoryStorage();
    mem.setItem(PRESETS_KEY, JSON.stringify({ version: 1, presets: [{ ...SHIPPED_PRESETS[0], name: "Fine" }, { version: 9 }] }));
    setup(mem);
    expect(screen.getByRole("button", { name: "Load Fine" })).toBeTruthy();
    expect(screen.getByText(/1 saved preset could not be read and was skipped/)).toBeTruthy();
  });

  it("says so when storage is unavailable, and Save reports it", async () => {
    render(<App store={createPresetStore(null)} />);
    expect(screen.getByText("Saving presets is not available in this browser.")).toBeTruthy();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Preset name"), "X");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toBe("Saving presets is not available in this browser.");
  });

  it("keeps the saved list inside its own labelled list", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText("Preset name"), "Listed");
    await user.click(screen.getByRole("button", { name: "Save" }));
    const list = screen.getByRole("list", { name: "Saved presets" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
  });
});
