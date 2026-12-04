import { describe, expect, it } from "vitest";
import { MemoryStorage } from "../test/memoryStorage";
import { DEFAULT_EXPORT_SETTINGS, EXPORT_SETTINGS_KEY, loadExportSettings, saveExportSettings } from "./settings";

describe("export settings", () => {
  it("starts with the defaults", () => {
    expect(loadExportSettings(new MemoryStorage())).toEqual({ width: 1080, transparent: false });
    expect(DEFAULT_EXPORT_SETTINGS).toEqual({ width: 1080, transparent: false });
    expect(loadExportSettings(null)).toEqual(DEFAULT_EXPORT_SETTINGS);
  });

  it("round-trips under a versioned key", () => {
    const mem = new MemoryStorage();
    expect(saveExportSettings(mem, { width: 3840, transparent: true })).toBe(true);
    expect(EXPORT_SETTINGS_KEY).toBe("gcc.export.v1");
    expect(JSON.parse(mem.getItem(EXPORT_SETTINGS_KEY)!)).toEqual({ version: 1, width: 3840, transparent: true });
    expect(loadExportSettings(mem)).toEqual({ width: 3840, transparent: true });
  });

  it("falls back field by field for invalid data", () => {
    const mem = new MemoryStorage();
    mem.setItem(EXPORT_SETTINGS_KEY, JSON.stringify({ version: 1, width: 10, transparent: true }));
    expect(loadExportSettings(mem)).toEqual({ width: 1080, transparent: true });
    mem.setItem(EXPORT_SETTINGS_KEY, JSON.stringify({ version: 1, width: 5000.5, transparent: "yes" }));
    expect(loadExportSettings(mem)).toEqual(DEFAULT_EXPORT_SETTINGS);
    mem.setItem(EXPORT_SETTINGS_KEY, JSON.stringify({ version: 2, width: 3840, transparent: true }));
    expect(loadExportSettings(mem)).toEqual(DEFAULT_EXPORT_SETTINGS);
    mem.setItem(EXPORT_SETTINGS_KEY, "{ nope");
    expect(loadExportSettings(mem)).toEqual(DEFAULT_EXPORT_SETTINGS);
    mem.setItem(EXPORT_SETTINGS_KEY, "null");
    expect(loadExportSettings(mem)).toEqual(DEFAULT_EXPORT_SETTINGS);
  });

  it("copes with blocked or full storage", () => {
    const mem = new MemoryStorage();
    mem.failWrites = true;
    expect(saveExportSettings(mem, { width: 2160, transparent: false })).toBe(false);
    expect(saveExportSettings(null, { width: 2160, transparent: false })).toBe(false);
    mem.failReads = true;
    expect(loadExportSettings(mem)).toEqual(DEFAULT_EXPORT_SETTINGS);
  });
});
