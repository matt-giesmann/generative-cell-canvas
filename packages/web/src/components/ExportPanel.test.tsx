import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { exportSize, createHexGrid, SHIPPED_PRESETS } from "@gcc/core";
import { App } from "../App";
import { EXPORT_SETTINGS_KEY } from "../export/settings";
import { scheduler } from "../export/scheduler";
import { readFileText } from "../files";
import { createPresetStore } from "../storage/presetStore";
import { canvasBehavior } from "../test/fakeCanvas";
import { MemoryStorage } from "../test/memoryStorage";
import { openTab } from "../test/openTab";

let blobs: Blob[];
let clicks: string[];
beforeEach(() => {
  blobs = [];
  clicks = [];
  URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return "blob:test"; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this.download); });
  vi.spyOn(scheduler, "nextPaint").mockResolvedValue();
});
afterEach(() => vi.restoreAllMocks());

const mount = (exportMem = new MemoryStorage(), presetMem = new MemoryStorage()) => {
  const view = render(<App store={createPresetStore(presetMem)} exportStorage={exportMem} />);
  openTab("Export");
  return { exportMem, presetMem, unmount: view.unmount, user: userEvent.setup() };
};
const panel = () => within(screen.getByRole("region", { name: "Export image" }));
const pngButton = () => panel().getByRole("button", { name: "Export PNG" }) as HTMLButtonElement;
const svgButton = () => panel().getByRole("button", { name: "Export SVG" }) as HTMLButtonElement;

describe("export panel: layout and sizes", () => {
  it("starts at 1080 px, opaque, with the size and SVG estimate shown and no alert", () => {
    mount();
    expect((panel().getByLabelText("Image width") as HTMLSelectElement).value).toBe("1080");
    expect((panel().getByLabelText("Transparent background") as HTMLInputElement).checked).toBe(false);
    expect(panel().getByText("PNG: 1080 x 1080 px (1.2 megapixels, about 4.7 MB of memory)")).toBeTruthy();
    expect(panel().getByText(/^SVG: about [\d.]+ (KB|MB) \(400 cells\)$/)).toBeTruthy();
    expect(panel().queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryAllByRole("status")).toHaveLength(0); // the warnings line only exists while there are warnings; the panel adds none
  });

  it("offers the width presets and a custom option", () => {
    mount();
    const options = within(panel().getByLabelText("Image width")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["1080 px", "2160 px", "3840 px (4K)", "Custom..."]);
  });

  it("shows the size for the chosen width", async () => {
    const { user } = mount();
    await user.selectOptions(panel().getByLabelText("Image width"), "3840");
    expect(panel().getByText("PNG: 3840 x 3840 px (14.7 megapixels, about 59.0 MB of memory)")).toBeTruthy();
  });

  it("follows the hex grid's aspect, so the image is not square", async () => {
    const { user } = mount();
    await user.selectOptions(screen.getByLabelText("Grid"), "hex-flat");
    const size = exportSize(createHexGrid(20, 20, "flat"), 1080);
    expect(size.height).not.toBe(1080);
    expect(panel().getByText(new RegExp(`^PNG: 1080 x ${size.height} px`))).toBeTruthy();
  });

  it("says why there is no size while the scene has an error", async () => {
    const { user } = mount();
    openTab("Setup");
    await user.clear(screen.getByLabelText("Rows"));
    openTab("Export");
    expect(panel().getByText("Fix the errors in the scene to see the export sizes.")).toBeTruthy();
  });
});

describe("export panel: custom width", () => {
  it("accepts a valid custom width and shows its size", async () => {
    const { user } = mount();
    await user.selectOptions(panel().getByLabelText("Image width"), "custom");
    const field = panel().getByLabelText("Custom width (px)") as HTMLInputElement;
    expect(field.value).toBe("1080"); // starts from the width that was selected
    await user.clear(field);
    await user.type(field, "2000");
    expect(panel().queryByRole("alert")).toBeNull();
    expect(panel().getByText(/^PNG: 2000 x 2000 px/)).toBeTruthy();
  });

  it("rejects bad custom widths with a message and disables PNG export", async () => {
    const { user } = mount();
    await user.selectOptions(panel().getByLabelText("Image width"), "custom");
    const field = panel().getByLabelText("Custom width (px)");
    for (const [text, message] of [
      ["abc", "Enter the width as a whole number of pixels"],
      ["10", "Width must be at least 64 px"],
      ["9000", "Width can be at most 8192 px"],
    ] as const) {
      await user.clear(field);
      await user.type(field, text);
      expect(panel().getByRole("alert").textContent).toBe(message);
      expect(field.getAttribute("aria-invalid")).toBe("true");
      expect(pngButton().disabled).toBe(true);
      expect(svgButton().disabled).toBe(true);
    }
    await user.clear(field);
    await user.type(field, "64");
    expect(panel().queryByRole("alert")).toBeNull();
    expect(pngButton().disabled).toBe(false);
  });

  it("warns about a huge image but still allows it", async () => {
    const { user } = mount();
    await user.selectOptions(panel().getByLabelText("Image width"), "custom");
    const field = panel().getByLabelText("Custom width (px)");
    await user.clear(field);
    await user.type(field, "8192");
    expect(panel().getByText("PNG: 8192 x 8192 px (67.1 megapixels, about 268.4 MB of memory)")).toBeTruthy();
    expect(panel().getByText(/^Large image \(67\.1 megapixels\)/)).toBeTruthy();
    expect(pngButton().disabled).toBe(false);
  });

  it("blocks a PNG that no browser could draw, with the reason, but leaves SVG available", async () => {
    const { user } = mount();
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "100" } });
    await user.selectOptions(panel().getByLabelText("Image width"), "3840");
    expect(panel().getByText(/no side may be longer than 16384 px/)).toBeTruthy();
    expect(pngButton().disabled).toBe(true);
    expect(svgButton().disabled).toBe(false);
  });
});

describe("export panel: PNG", () => {
  it("downloads image.png at the chosen size and reports it", async () => {
    const { user } = mount();
    await user.click(pngButton());
    await waitFor(() => expect(clicks).toEqual(["image.png"]));
    expect(await readFileText(blobs[0])).toBe("fake-png 1080x1080 image/png");
    expect(panel().getByText("Exported image.png (1080 x 1080 px).")).toBeTruthy();
    expect(panel().queryByRole("alert")).toBeNull();
    expect(pngButton().disabled).toBe(false);
  });

  it("names the file after the preset name", async () => {
    const { user } = mount();
    openTab("Setup");
    await user.type(screen.getByLabelText("Preset name"), "My scene");
    openTab("Export");
    await user.selectOptions(panel().getByLabelText("Image width"), "2160");
    await user.click(pngButton());
    await waitFor(() => expect(clicks).toEqual(["My-scene.png"]));
    expect(await readFileText(blobs[0])).toBe("fake-png 2160x2160 image/png");
  });

  it("shows the preset name in the file name field and lets the user name the export instead", async () => {
    const { user } = mount();
    openTab("Setup");
    await user.type(screen.getByLabelText("Preset name"), "My scene");
    openTab("Export");
    const field = panel().getByLabelText("File name") as HTMLInputElement;
    expect(field.value).toBe("My scene");
    await user.clear(field);
    await user.type(field, "poster v2");
    await user.click(pngButton());
    await waitFor(() => expect(clicks).toEqual(["poster-v2.png"]));
    // Once the user has named the export, later preset-name edits no longer change it.
    openTab("Setup");
    await user.type(screen.getByLabelText("Preset name"), " again");
    openTab("Export");
    expect((panel().getByLabelText("File name") as HTMLInputElement).value).toBe("poster v2");
  });

  it("exports a hex grid at its own aspect", async () => {
    const { user } = mount();
    await user.selectOptions(screen.getByLabelText("Grid"), "hex-pointy");
    await user.click(pngButton());
    await waitFor(() => expect(clicks).toHaveLength(1));
    const text = await readFileText(blobs[0]);
    const m = /^fake-png (\d+)x(\d+) /.exec(text)!;
    expect(Number(m[1])).toBe(1080);
    expect(Number(m[2])).not.toBe(1080);
  });

  it("shows an alert when the browser cannot encode the image, and downloads nothing", async () => {
    const { user } = mount();
    canvasBehavior.toBlobNull = true;
    await user.click(pngButton());
    expect((await panel().findByRole("alert")).textContent).toBe("The browser could not create an image this large. Choose a smaller width.");
    expect(clicks).toEqual([]);
    expect(pngButton().disabled).toBe(false); // usable again
  });

  it("shows a busy state while it works, then clears it", async () => {
    let release!: () => void;
    vi.spyOn(scheduler, "nextPaint").mockReturnValue(new Promise<void>((r) => { release = r; }));
    const { user } = mount();
    await user.click(pngButton());
    expect(pngButton().disabled).toBe(true);
    expect(svgButton().disabled).toBe(true);
    expect(panel().getByText("Creating the PNG...")).toBeTruthy();
    expect(screen.getByRole("region", { name: "Export image" }).getAttribute("aria-busy")).toBe("true");
    release();
    await waitFor(() => expect(clicks).toEqual(["image.png"]));
    expect(pngButton().disabled).toBe(false);
    expect(screen.getByRole("region", { name: "Export image" }).getAttribute("aria-busy")).toBe("false");
  });

  it("refuses to export a scene that has an error, naming the error", async () => {
    const { user } = mount();
    openTab("Setup");
    await user.clear(screen.getByLabelText("Rows"));
    openTab("Export");
    await user.click(pngButton());
    expect((await panel().findByRole("alert")).textContent).toBe("Cannot export: Rows must be a number from 1 to 10000");
    expect(clicks).toEqual([]);
  });
});

describe("export panel: names and stale messages", () => {
  it("uses the name restored from the autosaved draft for the file name", async () => {
    const store = createPresetStore(new MemoryStorage());
    store.saveDraft({ ...SHIPPED_PRESETS[3], name: "Restored one" });
    const user = userEvent.setup();
    render(<App store={store} exportStorage={new MemoryStorage()} />);
    openTab("Export");
    await user.click(pngButton());
    await waitFor(() => expect(clicks).toEqual(["Restored-one.png"]));
  });

  it("clears the Exported message when the scene changes", async () => {
    const { user } = mount();
    await user.click(pngButton());
    await waitFor(() => expect(panel().getByText(/^Exported image\.png/)).toBeTruthy());
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "5" } });
    expect(panel().queryByText(/^Exported image\.png/)).toBeNull();
  });

  it("clears the Exported message when the preset name changes", async () => {
    const { user } = mount();
    await user.click(pngButton());
    await waitFor(() => expect(panel().getByText(/^Exported image\.png/)).toBeTruthy());
    openTab("Setup");
    await user.type(screen.getByLabelText("Preset name"), "x");
    openTab("Export");
    expect(panel().queryByText(/^Exported image\.png/)).toBeNull();
  });
});

describe("export panel: SVG", () => {
  it("downloads image.svg with the scene background, sized to the chosen width", async () => {
    const { user } = mount();
    await user.click(svgButton());
    await waitFor(() => expect(clicks).toEqual(["image.svg"]));
    const text = await readFileText(blobs[0]);
    expect(blobs[0].type).toBe("image/svg+xml");
    expect(text).toContain('width="1080" height="1080" viewBox="0 0 1080 1080"');
    expect(text).toContain("<rect ");
    expect(text).toContain('data-shape="polygon"');
    expect(panel().getByText(/^Exported image\.svg \([\d,]+ bytes\)\.$/)).toBeTruthy();
  });

  it("uses the preset name for the file name and the title", async () => {
    const { user } = mount();
    openTab("Setup");
    await user.type(screen.getByLabelText("Preset name"), "Hex & rings");
    openTab("Export");
    await user.click(svgButton());
    await waitFor(() => expect(clicks).toEqual(["Hex-rings.svg"]));
    expect(await readFileText(blobs[0])).toContain("<title>Hex &amp; rings</title>");
  });

  it("leaves out the background rect when Transparent background is checked", async () => {
    const { user } = mount();
    await user.click(panel().getByLabelText("Transparent background"));
    await user.click(svgButton());
    await waitFor(() => expect(clicks).toHaveLength(1));
    expect(await readFileText(blobs[0])).not.toContain("<rect ");
  });
});

describe("export panel: settings and the rest of the app", () => {
  it("saves the settings under gcc.export.v1 only when they change, and restores them", async () => {
    const exportMem = new MemoryStorage();
    const { user, unmount } = mount(exportMem);
    expect(exportMem.getItem(EXPORT_SETTINGS_KEY)).toBeNull();
    await user.selectOptions(panel().getByLabelText("Image width"), "2160");
    await user.click(panel().getByLabelText("Transparent background"));
    expect(JSON.parse(exportMem.getItem(EXPORT_SETTINGS_KEY)!)).toEqual({ version: 1, width: 2160, transparent: true });
    // A new mount reads them back.
    unmount();
    render(<App store={createPresetStore(new MemoryStorage())} exportStorage={exportMem} />);
    openTab("Export");
    expect((panel().getByLabelText("Image width") as HTMLSelectElement).value).toBe("2160");
    expect((panel().getByLabelText("Transparent background") as HTMLInputElement).checked).toBe(true);
  });

  it("restores and saves a custom width, and does not save an invalid one", async () => {
    const exportMem = new MemoryStorage();
    const { user, unmount } = mount(exportMem);
    await user.selectOptions(panel().getByLabelText("Image width"), "custom");
    const field = panel().getByLabelText("Custom width (px)");
    fireEvent.change(field, { target: { value: "5000" } }); // one change at a time: typing would save the valid prefixes too
    expect(JSON.parse(exportMem.getItem(EXPORT_SETTINGS_KEY)!).width).toBe(5000);
    fireEvent.change(field, { target: { value: "99999" } });
    expect(panel().getByRole("alert").textContent).toBe("Width can be at most 8192 px");
    expect(JSON.parse(exportMem.getItem(EXPORT_SETTINGS_KEY)!).width).toBe(5000); // the invalid value was not saved
    fireEvent.change(field, { target: { value: "5000" } });
    unmount();
    render(<App store={createPresetStore(new MemoryStorage())} exportStorage={exportMem} />);
    openTab("Export");
    expect((panel().getByLabelText("Image width") as HTMLSelectElement).value).toBe("custom");
    expect((panel().getByLabelText("Custom width (px)") as HTMLInputElement).value).toBe("5000");
  });

  it("never touches the autosaved draft or the saved presets", async () => {
    const presetMem = new MemoryStorage();
    const { user } = mount(new MemoryStorage(), presetMem);
    const before = new Map(presetMem.data);
    await user.click(pngButton());
    await user.click(svgButton());
    await waitFor(() => expect(clicks).toHaveLength(2));
    expect(presetMem.data).toEqual(before);
  });

  it("does not change the scene: the on-screen canvas is not redrawn by an export", async () => {
    const { user } = mount();
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    const widthBefore = canvas.width;
    await user.click(pngButton());
    await waitFor(() => expect(clicks).toHaveLength(1));
    expect(canvas.width).toBe(widthBefore);
    expect(document.querySelectorAll("canvas")).toHaveLength(1); // the export canvas was never in the page
  });
});
