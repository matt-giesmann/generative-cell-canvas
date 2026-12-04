import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadText, readFileText, safeFileName } from "./files";

afterEach(() => vi.restoreAllMocks());

describe("safeFileName", () => {
  it("makes a .gcc.json name from the preset name", () => {
    expect(safeFileName("My scene!")).toBe("My-scene.gcc.json");
    expect(safeFileName("  ../x  ")).toBe("x.gcc.json");
    expect(safeFileName("a/b\\c")).toBe("a-b-c.gcc.json");
    expect(safeFileName("Honeycomb (flat-top hex grid)")).toBe("Honeycomb-flat-top-hex-grid.gcc.json");
  });
  it("falls back to preset", () => {
    expect(safeFileName("")).toBe("preset.gcc.json");
    expect(safeFileName(undefined)).toBe("preset.gcc.json");
    expect(safeFileName("???")).toBe("preset.gcc.json");
  });
  it("prefixes Windows reserved device names", () => {
    expect(safeFileName("CON")).toBe("preset-CON.gcc.json");
    expect(safeFileName("nul")).toBe("preset-nul.gcc.json");
    expect(safeFileName("COM1")).toBe("preset-COM1.gcc.json");
    expect(safeFileName("Lpt9")).toBe("preset-Lpt9.gcc.json");
    expect(safeFileName("aux.")).toBe("preset-aux.gcc.json");
    expect(safeFileName("CONSOLE")).toBe("CONSOLE.gcc.json");
    expect(safeFileName("COM0")).toBe("COM0.gcc.json");
  });
  it("limits the length", () => {
    expect(safeFileName("a".repeat(200)).length).toBeLessThanOrEqual(60 + ".gcc.json".length);
  });
});

describe("downloadText", () => {
  it("creates a blob URL, clicks a download link with the file name, and revokes the URL", async () => {
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => { created.push(b); return "blob:test"; });
    URL.revokeObjectURL = vi.fn();
    const clicks: { download: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ download: this.download, href: this.href });
    });
    downloadText("x.gcc.json", '{"a":1}');
    expect(clicks).toEqual([{ download: "x.gcc.json", href: "blob:test" }]);
    expect(created[0].type).toBe("application/json");
    expect(await readFileText(created[0])).toBe('{"a":1}');
    await new Promise((r) => setTimeout(r, 5));
    expect(URL.revokeObjectURL).not.toHaveBeenCalled(); // the browser may still be starting the download
    await new Promise((r) => setTimeout(r, 1000));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
    expect(document.querySelector("a[download]")).toBeNull(); // the link is removed again
  });
});

describe("readFileText", () => {
  it("reads a file as text", async () => {
    expect(await readFileText(new File(["héllo"], "a.json"))).toBe("héllo");
  });
});
