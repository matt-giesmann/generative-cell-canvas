import { describe, expect, it } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SHIPPED_PRESETS } from "@gcc/core";
import { App } from "../App";
import { createPresetStore, PRESETS_KEY } from "../storage/presetStore";
import { MemoryStorage } from "../test/memoryStorage";
import { layerOptions, openTab } from "../test/openTab";

const setup = (mem = new MemoryStorage()) => {
  const store = createPresetStore(mem);
  render(<App store={store} />);
  openTab("Setup");
  return { store, mem, user: userEvent.setup() };
};
const tabs = () => layerOptions().map((t) => t.textContent);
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
    openTab("Gen config");
    expect(tabs()).toEqual(["1. Layer 1 (circle)"]);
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
    openTab("Setup");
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

const saveAs = async (user: ReturnType<typeof userEvent.setup>, name: string) => {
  await user.clear(screen.getByLabelText("Preset name"));
  await user.type(screen.getByLabelText("Preset name"), name);
  await user.click(screen.getByRole("button", { name: "Save" }));
};

describe("presets panel: review fixes", () => {
  it("drops a stale Scene JSON draft when a preset is loaded, so Apply JSON cannot clobber it", async () => {
    const { user } = setup();
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{ stale" } });
    await user.selectOptions(screen.getByLabelText("Preset"), "Noise field (with sliders)");
    const text = (screen.getByLabelText("Scene JSON") as HTMLTextAreaElement).value;
    expect(text).not.toBe("{ stale");
    await user.click(screen.getByRole("button", { name: "Apply JSON" }));
    openTab("Gen config");
    expect(tabs()).toEqual(["1. Layer 1 (circle)"]);
    expect((screen.getByLabelText("scale value") as HTMLInputElement).value).toBe("4");
  });

  it("Undo after Delete refuses to overwrite a same-name preset saved meanwhile", async () => {
    const { user, store } = setup();
    await saveAs(user, "Dup");
    await user.click(screen.getByRole("button", { name: "Delete Dup" }));
    store.save({ ...SHIPPED_PRESETS[0], name: "Dup", seed: 5 }); // e.g. from another tab
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Cannot undo: a preset named "Dup" exists now/);
    expect(store.list().presets.map((p) => p.seed)).toEqual([5]);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("Undo after Delete puts the preset back at its old position", async () => {
    const { user, store } = setup();
    await saveAs(user, "A");
    await saveAs(user, "B");
    await saveAs(user, "C");
    await user.click(screen.getByRole("button", { name: "Delete B" }));
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(store.list().presets.map((p) => p.name)).toEqual(["A", "B", "C"]);
  });

  it("moves focus to the next item's Load after Delete, the previous at the end, the name field when empty", async () => {
    const { user } = setup();
    await saveAs(user, "A");
    await saveAs(user, "B");
    await saveAs(user, "C");
    await user.click(screen.getByRole("button", { name: "Delete B" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Load C" }));
    await user.click(screen.getByRole("button", { name: "Delete C" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Load A" }));
    await user.click(screen.getByRole("button", { name: "Delete A" }));
    expect(document.activeElement).toBe(screen.getByLabelText("Preset name"));
  });

  it("moves focus to the restored item's Load after Undo", async () => {
    const { user } = setup();
    await saveAs(user, "A");
    await user.click(screen.getByRole("button", { name: "Delete A" }));
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Load A" }));
  });

  it("says a delete of an entry that is already gone is already gone", async () => {
    const { user, store } = setup();
    await saveAs(user, "Ghost");
    store.remove("Ghost"); // removed elsewhere
    await user.click(screen.getByRole("button", { name: "Delete Ghost" }));
    expect(screen.getByText(/"Ghost" was already gone/)).toBeTruthy();
    expect(screen.queryByText(/Deleted/)).toBeNull();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("refreshes the list when another tab changes storage", () => {
    const { store } = setup();
    expect(screen.queryByRole("button", { name: "Load Other" })).toBeNull();
    store.save({ ...SHIPPED_PRESETS[0], name: "Other" });
    act(() => { window.dispatchEvent(new StorageEvent("storage", { key: PRESETS_KEY })); });
    expect(screen.getByRole("button", { name: "Load Other" })).toBeTruthy();
  });

  it("keeps store notices out of the live region", () => {
    render(<App store={createPresetStore(null)} />);
    openTab("Setup");
    const notice = screen.getByText("Saving presets is not available in this browser.");
    expect(notice.closest("[aria-live]")).toBeNull();
  });
});
