import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parsePreset, serializePreset, SHIPPED_PRESETS } from "@gcc/core";
import { App } from "../App";
import { readFileText } from "../files";
import { createPresetStore } from "../storage/presetStore";
import { MemoryStorage } from "../test/memoryStorage";
import { layerOptions, openTab } from "../test/openTab";

const setup = () => {
  render(<App store={createPresetStore(new MemoryStorage())} />);
  openTab("Export");
  return userEvent.setup();
};
const tabs = () => layerOptions().map((t) => t.textContent);
const seed = () => (screen.getByLabelText("Seed") as HTMLInputElement).value;
const paste = (text: string) => fireEvent.change(screen.getByLabelText("Paste preset JSON"), { target: { value: text } });
const good = () => serializePreset({ ...SHIPPED_PRESETS[3], name: "Imported one", seed: 31 });

let blobs: Blob[];
let clicks: string[];
beforeEach(() => {
  blobs = [];
  clicks = [];
  URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return "blob:test"; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this.download); });
});
afterEach(() => vi.restoreAllMocks());

describe("export", () => {
  it("downloads <name>.gcc.json holding a valid preset of the working scene", async () => {
    const user = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "13" } });
    openTab("Setup");
    await user.type(screen.getByLabelText("Preset name"), "Export me");
    openTab("Export");
    await user.click(screen.getByRole("button", { name: "Export JSON" }));
    expect(clicks).toEqual(["Export-me.gcc.json"]);
    const parsed = parsePreset(JSON.parse(await readFileText(blobs[0])));
    expect(parsed.ok && [parsed.preset.name, parsed.preset.seed]).toEqual(["Export me", 13]);
  });

  it("exports without a name as preset.gcc.json", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Export JSON" }));
    expect(clicks).toEqual(["preset.gcc.json"]);
    const parsed = parsePreset(JSON.parse(await readFileText(blobs[0])));
    expect(parsed.ok && parsed.preset.name).toBeUndefined();
  });

  it("explains why it cannot export and downloads nothing", async () => {
    const user = setup();
    openTab("Setup");
    await user.clear(screen.getByLabelText("Rows"));
    openTab("Export");
    await user.click(screen.getByRole("button", { name: "Export JSON" }));
    // The status bar shows the same problem, so look only inside the Export tab.
    expect(within(screen.getByRole("tabpanel", { name: "Export" })).getByRole("alert").textContent).toMatch(/Rows must be a number/);
    expect(clicks).toEqual([]);
  });
});

describe("import from pasted JSON", () => {
  it("loads a good preset, sets the name field, and confirms", async () => {
    const user = setup();
    paste(good());
    await user.click(screen.getByRole("button", { name: "Import pasted JSON" }));
    expect(seed()).toBe("31");
    openTab("Gen config");
    expect(tabs()).toEqual(["1. Layer 1 (circle)"]);
    expect((screen.getByLabelText("Preset name") as HTMLInputElement).value).toBe("Imported one");
    expect((screen.getByLabelText("scale value") as HTMLInputElement).value).toBe("4");
    expect(screen.getByText('Imported "Imported one".')).toBeTruthy();
    expect((screen.getByLabelText("Paste preset JSON") as HTMLTextAreaElement).value).toBe("");
  });

  const bad: [string, string, RegExp][] = [
    ["not JSON", "{ nope", /Pasted text is not valid JSON/],
    ["an array", "[]", /Preset must be a JSON object/],
    ["a newer version", JSON.stringify({ ...SHIPPED_PRESETS[0], version: 2 }), /version 2, but this app only understands versions up to 1/],
    ["no version", JSON.stringify({ ...SHIPPED_PRESETS[0], version: undefined }), /Missing 'version'/],
    ["a bad slider name", JSON.stringify({ ...SHIPPED_PRESETS[0], sliders: [{ name: "a b", value: 1, min: 0, max: 2, step: 1 }] }), /sliders\[0\]\.name: Invalid slider name 'a b'/],
    ["huge dimensions", JSON.stringify({ ...SHIPPED_PRESETS[0], grid: { kind: "square", cols: 5000, rows: 5000 } }), /exceeds the 2,000,000 cell limit/],
    ["an unknown shape", JSON.stringify({ ...SHIPPED_PRESETS[0], layers: [{ shape: "heart" }] }), /layers\[0\]\.shape: unknown shape 'heart'/],
  ];
  it.each(bad)("rejects %s with a readable alert and changes nothing", async (_label, text, pattern) => {
    const user = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "5" } });
    paste(text);
    await user.click(screen.getByRole("button", { name: "Import pasted JSON" }));
    expect(screen.getByRole("alert").textContent).toMatch(pattern);
    expect(seed()).toBe("5");
    openTab("Gen config");
    expect(tabs()).toHaveLength(2);
    expect((screen.getByLabelText("Paste preset JSON") as HTMLTextAreaElement).value).toBe(text); // kept so it can be fixed
  });

  it("applies nothing when only one of several fields is bad (never half-applies)", async () => {
    const user = setup();
    paste(JSON.stringify({ ...SHIPPED_PRESETS[3], seed: 77, sliders: [{ name: "sin", value: 1, min: 0, max: 2, step: 1 }] }));
    await user.click(screen.getByRole("button", { name: "Import pasted JSON" }));
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(seed()).toBe("1");
    openTab("Gen config");
    expect(tabs()).toHaveLength(2);
    expect(screen.queryByLabelText("scale value")).toBeNull();
  });

  it("refuses a preset over the editor's cell-layer ceiling and loads nothing", async () => {
    const user = setup();
    paste(JSON.stringify({ ...SHIPPED_PRESETS[0], name: "Huge", grid: { kind: "square", cols: 1600, rows: 1000 }, layers: SHIPPED_PRESETS[0].layers.slice(0, 1) }));
    await user.click(screen.getByRole("button", { name: "Import pasted JSON" }));
    expect(screen.getByText(/the limit is 1,500,000/)).toBeTruthy();
    expect((screen.getByLabelText("Columns") as HTMLInputElement).value).not.toBe("1600");
  });

  it("takes a grid over 100 x 100 as it is", async () => {
    const user = setup();
    paste(JSON.stringify({ ...SHIPPED_PRESETS[0], name: "Wide", grid: { kind: "square", cols: 300, rows: 20 } }));
    await user.click(screen.getByRole("button", { name: "Import pasted JSON" }));
    expect(screen.queryByText(/The editor shows grids up to/)).toBeNull();
    expect((screen.getByLabelText("Columns") as HTMLInputElement).value).toBe("300");
    await user.click(screen.getByRole("button", { name: "Export JSON" }));
    const parsed = parsePreset(JSON.parse(await readFileText(blobs[0])));
    expect(parsed.ok && [parsed.preset.grid.cols, parsed.preset.grid.rows]).toEqual([300, 20]);
  });
});

describe("import from a file", () => {
  it("loads a good .gcc.json file", async () => {
    const user = setup();
    const file = new File([good()], "x.gcc.json", { type: "application/json" });
    await user.upload(screen.getByLabelText("Import file"), file);
    await waitFor(() => expect(seed()).toBe("31"));
    expect(screen.getByText('Imported "Imported one".')).toBeTruthy();
  });

  it("names the file in the error for a bad one", async () => {
    const user = setup();
    await user.upload(screen.getByLabelText("Import file"), new File(["{ nope"], "broken.json", { type: "application/json" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/broken\.json is not valid JSON/));
    expect(seed()).toBe("1");
  });

  it("refuses a file over 1 MB without reading it", async () => {
    const user = setup();
    const big = new File(["x".repeat(1_000_001)], "big.json", { type: "application/json" });
    const read = vi.spyOn(FileReader.prototype, "readAsText");
    await user.upload(screen.getByLabelText("Import file"), big);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/big\.json is too large/));
    expect(read).not.toHaveBeenCalled();
  });

  it("says 'Could not read' only when the file read itself fails", async () => {
    const user = setup();
    vi.spyOn(FileReader.prototype, "readAsText").mockImplementation(function (this: FileReader) {
      queueMicrotask(() => this.onerror?.(new ProgressEvent("error") as ProgressEvent<FileReader>));
    });
    await user.upload(screen.getByLabelText("Import file"), new File([good()], "ok.json", { type: "application/json" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/Could not read ok\.json/));
    expect(seed()).toBe("1");
  });
});
