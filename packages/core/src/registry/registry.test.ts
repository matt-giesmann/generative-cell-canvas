import { describe, it, expect } from "vitest";
import { LAYER_PROPERTIES, getProperty, listProperties } from "./properties";
import { SHAPES, getShape, listShapes } from "./shapes";

describe("property registry", () => {
  it("lists exactly the layer properties", () => {
    expect(listProperties().map((p) => p.name).sort()).toEqual(
      [
        "fillAlpha", "fillHue", "fillLight", "fillSat",
        "rotation", "sides", "size",
        "strokeAlign", "strokeAlpha", "strokeHue", "strokeLight", "strokeSat", "strokeWidth",
        "visible",
      ].sort()
    );
  });

  it("has unique names and defaults inside their own ranges", () => {
    const names = LAYER_PROPERTIES.map((p) => p.name);
    expect(new Set(names).size).toBe(names.length);
    for (const p of LAYER_PROPERTIES) {
      expect(Number.isFinite(p.default)).toBe(true);
      if (p.min !== undefined) expect(p.default).toBeGreaterThanOrEqual(p.min);
      if (p.max !== undefined) expect(p.default).toBeLessThanOrEqual(p.max);
      expect(p.description.length).toBeGreaterThan(0);
      expect(p.unit.length).toBeGreaterThan(0);
    }
  });

  it("has the documented defaults", () => {
    expect(getProperty("fillHue")?.default).toBe(200);
    expect(getProperty("size")?.default).toBe(1);
    expect(getProperty("sides")?.default).toBe(6);
    expect(getProperty("rotation")?.default).toBe(0);
    expect(getProperty("strokeWidth")?.default).toBe(0);
    expect(getProperty("strokeAlign")?.default).toBe(0);
    expect(getProperty("visible")?.default).toBe(1);
    expect(getProperty("fillAlpha")?.default).toBe(1);
    expect(getProperty("strokeAlpha")?.default).toBe(1);
  });

  it("looks properties up by exact own name only", () => {
    expect(getProperty("size")?.unit).toMatch(/fraction of cell/);
    expect(getProperty("nope")).toBeUndefined();
    expect(getProperty("constructor")).toBeUndefined();
    expect(getProperty("__proto__")).toBeUndefined();
  });

  it("is frozen", () => {
    expect(Object.isFrozen(LAYER_PROPERTIES)).toBe(true);
    expect(Object.isFrozen(LAYER_PROPERTIES[0])).toBe(true);
  });
});

describe("shape registry", () => {
  it("lists polygon and circle", () => {
    expect(listShapes().map((s) => s.name)).toEqual(["polygon", "circle"]);
  });

  it("describes how each shape uses sides", () => {
    expect(getShape("polygon")?.usesSides).toBe(true);
    expect(getShape("circle")?.usesSides).toBe(false);
  });

  it("looks shapes up by exact own name only", () => {
    expect(getShape("star")).toBeUndefined();
    expect(getShape("constructor")).toBeUndefined();
    expect(getShape("toString")).toBeUndefined();
  });

  it("is frozen with a description for each shape", () => {
    expect(Object.isFrozen(SHAPES)).toBe(true);
    for (const s of SHAPES) expect(s.description.length).toBeGreaterThan(0);
  });
});
