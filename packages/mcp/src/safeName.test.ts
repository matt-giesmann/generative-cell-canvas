import { describe, expect, it } from "vitest";
import { safePresetFileName } from "./safeName";

describe("safePresetFileName", () => {
  it("turns a name into a .gcc.json file name", () => {
    expect(safePresetFileName("My preset")).toBe("My-preset.gcc.json");
    expect(safePresetFileName("Hexagon rings (square grid)")).toBe("Hexagon-rings-square-grid.gcc.json");
  });

  it("strips an extension the caller typed", () => {
    expect(safePresetFileName("dots.json")).toBe("dots.gcc.json");
    expect(safePresetFileName("dots.gcc.json")).toBe("dots.gcc.json");
    expect(safePresetFileName("DOTS.JSON")).toBe("DOTS.gcc.json");
  });

  it("never lets a path through", () => {
    for (const hostile of ["../../evil", "..\\..\\evil", "a/b", "a\\b", "C:\\Windows\\x", "/etc/passwd", "..", ".", "...", "a/../../b", "\\\\server\\share\\x"]) {
      const name = safePresetFileName(hostile);
      expect(name, hostile).toMatch(/^[A-Za-z0-9._-]+\.gcc\.json$/);
      expect(name, hostile).not.toMatch(/[\\/:]/);
      expect(name.startsWith("."), hostile).toBe(false);
      expect(name.slice(0, -".gcc.json".length), hostile).not.toMatch(/^\.+$/);
    }
    expect(safePresetFileName("../../evil")).toBe("evil.gcc.json");
  });

  it("falls back when nothing usable is left", () => {
    expect(safePresetFileName("")).toBe("preset.gcc.json");
    expect(safePresetFileName(undefined)).toBe("preset.gcc.json");
    expect(safePresetFileName("日本語")).toBe("preset.gcc.json");
    expect(safePresetFileName("///")).toBe("preset.gcc.json");
    expect(safePresetFileName(".json")).toBe("preset.gcc.json");
  });

  it("reduces accented letters", () => {
    expect(safePresetFileName("café")).toBe("cafe.gcc.json");
  });

  it("prefixes Windows device names, also with an extension part", () => {
    for (const n of ["con", "NUL", "com1", "LPT9", "aux", "prn", "nul.txt", "COM1.v2"]) {
      expect(safePresetFileName(n), n).toMatch(/^preset-/);
    }
    expect(safePresetFileName("console")).toBe("console.gcc.json");
  });

  it("cuts long names and does not leave a trailing dot or dash", () => {
    const name = safePresetFileName("x".repeat(200));
    expect(name).toBe(`${"x".repeat(60)}.gcc.json`);
    expect(safePresetFileName(`${"y".repeat(59)}-tail`)).toBe(`${"y".repeat(59)}.gcc.json`);
  });
});
