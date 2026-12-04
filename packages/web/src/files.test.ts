import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadBlob, downloadText, readFileText, safeFileName } from "./files";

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
  it("prefixes reserved device names followed by a dot and anything", () => {
    expect(safeFileName("con.v2")).toBe("preset-con.v2.gcc.json");
    expect(safeFileName("NUL.x")).toBe("preset-NUL.x.gcc.json");
    expect(safeFileName("com1")).toBe("preset-com1.gcc.json");
    expect(safeFileName("COM1.v2", ".png", "image")).toBe("image-COM1.v2.png");
    expect(safeFileName("console")).toBe("console.gcc.json");
    expect(safeFileName("my.con")).toBe("my.con.gcc.json");
  });
  it("turns accented letters into plain ones, and falls back when nothing ASCII is left", () => {
    expect(safeFileName("café")).toBe("cafe.gcc.json");
    expect(safeFileName("Crème brûlée")).toBe("Creme-brulee.gcc.json");
    expect(safeFileName("日本語")).toBe("preset.gcc.json");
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

describe("safeFileName with an extension and fallback", () => {
  it("builds image names", () => {
    expect(safeFileName("My scene!", ".png", "image")).toBe("My-scene.png");
    expect(safeFileName("  ../x  ", ".svg", "image")).toBe("x.svg");
    expect(safeFileName("", ".png", "image")).toBe("image.png");
    expect(safeFileName(undefined, ".svg", "image")).toBe("image.svg");
    expect(safeFileName("???", ".png", "image")).toBe("image.png");
    expect(safeFileName("CON", ".png", "image")).toBe("image-CON.png");
  });
  it("keeps the JSON defaults", () => {
    expect(safeFileName("a")).toBe("a.gcc.json");
    expect(safeFileName("")).toBe("preset.gcc.json");
    expect(safeFileName("nul")).toBe("preset-nul.gcc.json");
  });
});

describe("downloadBlob", () => {
  it("downloads the blob itself under the file name and revokes the URL after 1000 ms", () => {
    vi.useFakeTimers();
    try {
      const created: Blob[] = [];
      URL.createObjectURL = vi.fn((b: Blob) => { created.push(b); return "blob:img"; });
      URL.revokeObjectURL = vi.fn();
      const clicks: { download: string; href: string }[] = [];
      vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
        clicks.push({ download: this.download, href: this.href });
      });
      const blob = new Blob(["x"], { type: "image/png" });
      downloadBlob("a.png", blob);
      expect(clicks).toEqual([{ download: "a.png", href: "blob:img" }]);
      expect(created[0]).toBe(blob);
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1000);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:img");
      expect(document.querySelector("a[download]")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("readFileText", () => {
  it("reads a file as text", async () => {
    expect(await readFileText(new File(["héllo"], "a.json"))).toBe("héllo");
  });
});
