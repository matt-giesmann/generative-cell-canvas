import { describe, expect, it } from "vitest";
import { createHexGrid } from "../grid/hex";
import { createSquareGrid } from "../grid/square";
import {
  describeExportRisk, EXPORT_WIDTH_PRESETS, exportSize, MAX_EXPORT_AREA, MAX_EXPORT_SIDE, MAX_EXPORT_WIDTH,
  MIN_EXPORT_WIDTH, parseExportWidth, SAFE_EXPORT_AREA,
} from "./size";

describe("limits", () => {
  it("are the documented values", () => {
    expect(EXPORT_WIDTH_PRESETS).toEqual([1080, 2160, 3840]);
    expect([MIN_EXPORT_WIDTH, MAX_EXPORT_WIDTH]).toEqual([64, 8192]);
    expect(MAX_EXPORT_SIDE).toBe(16384);
    expect(MAX_EXPORT_AREA).toBe(134_217_728);
    expect(SAFE_EXPORT_AREA).toBe(4096 * 4096);
    expect(MAX_EXPORT_WIDTH).toBeLessThanOrEqual(MAX_EXPORT_SIDE);
    expect(Object.isFrozen(EXPORT_WIDTH_PRESETS)).toBe(true);
  });
});

describe("exportSize", () => {
  it("is square for a square grid", () => {
    expect(exportSize(createSquareGrid(20, 20), 1080)).toEqual({ width: 1080, height: 1080 });
  });

  it("follows the grid aspect for a rectangular square-cell grid", () => {
    expect(exportSize(createSquareGrid(4, 3), 1200)).toEqual({ width: 1200, height: 900 });
  });

  it("follows the hex grid's non-square aspect", () => {
    const grid = createHexGrid(16, 14, "flat"); // 24.5 x 25.1147 grid units
    expect(exportSize(grid, 1080)).toEqual({ width: 1080, height: 1107 });
    expect(exportSize(grid, 1080).height).toBe(Math.round((1080 * grid.height) / grid.width));
    const pointy = createHexGrid(16, 14, "pointy");
    const s = exportSize(pointy, 2160);
    expect(s.height).toBe(Math.round((2160 * pointy.height) / pointy.width));
    expect(s.height).not.toBe(2160);
  });

  it("rounds the width, keeps at least 1 px of height, and rejects bad widths", () => {
    expect(exportSize(createSquareGrid(1, 1), 100.4)).toEqual({ width: 100, height: 100 });
    expect(exportSize(createSquareGrid(100, 1), 64).height).toBe(1);
    for (const bad of [0, -5, NaN, Infinity, 0.4]) {
      expect(() => exportSize(createSquareGrid(1, 1), bad)).toThrow(RangeError);
    }
  });
});

describe("parseExportWidth", () => {
  it("accepts whole numbers in range, ignoring surrounding spaces", () => {
    expect(parseExportWidth("1080")).toEqual({ ok: true, width: 1080 });
    expect(parseExportWidth(" 64 ")).toEqual({ ok: true, width: 64 });
    expect(parseExportWidth("8192")).toEqual({ ok: true, width: 8192 });
  });

  it("explains every rejection", () => {
    const err = (t: string) => {
      const r = parseExportWidth(t);
      if (r.ok) throw new Error("expected a rejection");
      return r.error;
    };
    for (const bad of ["", "  ", "abc", "10.5", "-100", "1e3", "12px", "0x10"]) {
      expect(err(bad)).toBe("Enter the width as a whole number of pixels");
    }
    expect(err("63")).toBe("Width must be at least 64 px");
    expect(err("0")).toBe("Width must be at least 64 px");
    expect(err("8193")).toBe("Width can be at most 8192 px");
    expect(err("99999999999999999999999")).toBe("Width can be at most 8192 px");
  });
});

describe("describeExportRisk", () => {
  it("is ok, with a summary of pixels, megapixels and memory, for a normal size", () => {
    expect(describeExportRisk({ width: 1080, height: 1080 })).toEqual({
      level: "ok",
      summary: "1080 x 1080 px (1.2 megapixels, about 4.7 MB of memory)",
      message: null,
    });
    expect(describeExportRisk({ width: 3840, height: 3840 })).toEqual({
      level: "ok",
      summary: "3840 x 3840 px (14.7 megapixels, about 59.0 MB of memory)",
      message: null,
    });
  });

  it("warns above SAFE_EXPORT_AREA, still allowing the export", () => {
    const r = describeExportRisk({ width: 8192, height: 8192 });
    expect(r.level).toBe("warn");
    expect(r.summary).toBe("8192 x 8192 px (67.1 megapixels, about 268.4 MB of memory)");
    expect(r.message).toMatch(/^Large image \(67\.1 megapixels\)\./);
    expect(r.message).toMatch(/Safari on iPhone and iPad/);
    expect(describeExportRisk({ width: 4096, height: 4096 }).level).toBe("ok"); // exactly the safe area
    expect(describeExportRisk({ width: 4096, height: 4097 }).level).toBe("warn");
  });

  it("blocks a side longer than MAX_EXPORT_SIDE, whatever the area", () => {
    const r = describeExportRisk({ width: 3840, height: 384000 });
    expect(r.level).toBe("blocked");
    expect(r.message).toBe(
      "The image would be 3840 x 384000 px, but no side may be longer than 16384 px (a browser cannot draw more). Choose a smaller width."
    );
    expect(describeExportRisk({ width: 16384, height: 100 }).level).toBe("ok");
    expect(describeExportRisk({ width: 16385, height: 100 }).level).toBe("blocked");
  });

  it("blocks an area over MAX_EXPORT_AREA", () => {
    const r = describeExportRisk({ width: 16000, height: 8400 }); // 134.4 megapixels, both sides in range
    expect(r.level).toBe("blocked");
    expect(r.message).toBe("The image would have 134.4 megapixels; the limit is 134.2. Choose a smaller width.");
    expect(describeExportRisk({ width: 16384, height: 8192 }).level).toBe("warn"); // exactly the area limit
  });
});
