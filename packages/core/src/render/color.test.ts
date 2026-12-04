import { describe, it, expect } from "vitest";
import { hsla, hslaParts, hslPartsToHex } from "./color";

describe("hsla", () => {
  it("formats an hsl() string with alpha, scaling 0-1 values to percentages", () => {
    expect(hsla(200, 0.7, 0.5, 1)).toBe("hsl(200 70% 50% / 1)");
    expect(hsla(0, 0, 1, 0.25)).toBe("hsl(0 0% 100% / 0.25)");
  });

  it("clamps saturation, lightness and alpha to 0-1", () => {
    expect(hsla(10, 2, -1, 5)).toBe("hsl(10 100% 0% / 1)");
    expect(hsla(10, -0.5, 3, -2)).toBe("hsl(10 0% 100% / 0)");
  });

  it("passes the hue through unchanged (CSS wraps it)", () => {
    expect(hsla(-30, 0.5, 0.5, 1)).toBe("hsl(-30 50% 50% / 1)");
    expect(hsla(720, 0.5, 0.5, 1)).toBe("hsl(720 50% 50% / 1)");
    expect(hsla(12.5, 0.5, 0.5, 1)).toBe("hsl(12.5 50% 50% / 1)");
  });

  it("avoids floating point noise in percentages", () => {
    expect(hsla(0, 0.7, 0.07, 1)).toBe("hsl(0 70% 7% / 1)");
    expect(hsla(0, 0.123456, 0.5, 0.25)).toBe("hsl(0 12.346% 50% / 0.25)");
  });
});

describe("hslaParts", () => {
  it("returns the numbers hsla prints", () => {
    expect(hslaParts(200, 0.7, 0.5, 1)).toEqual({ hue: 200, saturation: 70, lightness: 50, alpha: 1 });
    expect(hslaParts(-30, 2, -1, 0.123456)).toEqual({ hue: -30, saturation: 100, lightness: 0, alpha: 0.1235 });
  });
});

describe("hslPartsToHex", () => {
  const hex = (hue: number, saturation: number, lightness: number) => hslPartsToHex({ hue, saturation, lightness });

  it("converts the primaries and greys", () => {
    expect(hex(0, 100, 50)).toBe("#ff0000");
    expect(hex(120, 100, 50)).toBe("#00ff00");
    expect(hex(240, 100, 50)).toBe("#0000ff");
    expect(hex(0, 0, 100)).toBe("#ffffff");
    expect(hex(0, 0, 0)).toBe("#000000");
    expect(hex(0, 0, 7)).toBe("#121212");
  });

  it("matches hand-checked CSS conversions", () => {
    expect(hex(200, 70, 50)).toBe("#269dd9");
    expect(hex(120, 70, 60)).toBe("#52e052");
  });

  it("wraps the hue like CSS and survives a non-finite hue", () => {
    expect(hex(-120, 100, 50)).toBe(hex(240, 100, 50));
    expect(hex(480, 100, 50)).toBe(hex(120, 100, 50));
    expect(hex(360, 100, 50)).toBe(hex(0, 100, 50));
    expect(hex(NaN, 100, 50)).toBe(hex(0, 100, 50));
  });

  it("always gives a valid #rrggbb, even for non-finite saturation or lightness", () => {
    const parts = hslaParts(30, NaN, NaN, 1);
    expect(parts.saturation).toBe(0);
    expect(parts.lightness).toBe(0);
    expect(hslPartsToHex(parts)).toMatch(/^#[0-9a-f]{6}$/);
    expect(hslPartsToHex({ hue: 30, saturation: NaN, lightness: NaN })).toMatch(/^#[0-9a-f]{6}$/);
  });
});
