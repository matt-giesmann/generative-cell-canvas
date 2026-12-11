import { describe, expect, it } from "vitest";
import { pathToPoints, PRESET_LIMITS } from "@gcc/core";
import { STARTER_SHAPES } from "./starterShapes";

describe("starter shapes", () => {
  it("are leaf, heart, cross and drop with unique names", () => {
    expect(STARTER_SHAPES.map((s) => s.name)).toEqual(["Leaf", "Heart", "Cross", "Drop"]);
    expect(new Set(STARTER_SHAPES.map((s) => s.name)).size).toBe(STARTER_SHAPES.length);
  });

  for (const s of STARTER_SHAPES) {
    it(`${s.name} parses and flattens to one closed outline within the limits`, () => {
      const r = pathToPoints(s.path, PRESET_LIMITS.polygonPoints);
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      expect(r.points.length).toBeGreaterThanOrEqual(3);
      expect(r.points.length).toBeLessThanOrEqual(PRESET_LIMITS.polygonPoints);
      const xs = r.points.map((p) => p[0]), ys = r.points.map((p) => p[1]);
      // normalised to the bounding box: the longer side spans -1..1
      expect(Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))).toBeCloseTo(2, 5);
      expect(s.path.length).toBeLessThan(400);
    });
  }
});
