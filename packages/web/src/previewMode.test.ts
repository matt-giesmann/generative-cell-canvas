import { describe, expect, it } from "vitest";
import { DEFAULT_PREVIEW_MODE, PREVIEW_MODE_KEY, loadPreviewMode, savePreviewMode } from "./previewMode";
import { MemoryStorage } from "./test/memoryStorage";

describe("previewMode storage", () => {
  it("defaults to fit", () => {
    expect(DEFAULT_PREVIEW_MODE).toBe("fit");
    expect(loadPreviewMode(new MemoryStorage())).toBe("fit");
    expect(loadPreviewMode(null)).toBe("fit");
  });
  it("round-trips each mode", () => {
    for (const mode of ["fit", "sharp", "fixed"] as const) {
      const mem = new MemoryStorage();
      expect(savePreviewMode(mem, mode)).toBe(true);
      expect(loadPreviewMode(mem)).toBe(mode);
    }
  });
  it("falls back to fit for a bad value or a blocked store", () => {
    const mem = new MemoryStorage();
    mem.data.set(PREVIEW_MODE_KEY, "huge");
    expect(loadPreviewMode(mem)).toBe("fit");
    mem.data.set(PREVIEW_MODE_KEY, "");
    expect(loadPreviewMode(mem)).toBe("fit");
    mem.data.set(PREVIEW_MODE_KEY, "sharp");
    mem.failReads = true;
    expect(loadPreviewMode(mem)).toBe("fit");
  });
  it("reports a failed save without throwing", () => {
    const mem = new MemoryStorage();
    mem.failWrites = true;
    expect(savePreviewMode(mem, "sharp")).toBe(false);
    expect(savePreviewMode(null, "sharp")).toBe(false);
  });
});
