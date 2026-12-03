import { describe, it, expect } from "vitest";
import { hsla } from "./color";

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
