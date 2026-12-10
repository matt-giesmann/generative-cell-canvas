import { describeFunctions, describeProperties, describeShapes, describeVariables, parsePresetText, validatePresetText } from "@gcc/node";
import { describe, expect, it } from "vitest";
import { buildFormulaGuide, PRESET_SKELETON } from "./guide";

describe("PRESET_SKELETON", () => {
  it("is a valid preset (schema and formulas), so the example in the tool descriptions cannot rot", () => {
    expect(parsePresetText(PRESET_SKELETON).ok).toBe(true);
    expect(validatePresetText(PRESET_SKELETON).ok).toBe(true);
  });
});

describe("buildFormulaGuide", () => {
  const guide = buildFormulaGuide();

  it("names every function and variable the library knows", () => {
    for (const f of describeFunctions()) expect(guide, f.name).toContain(f.name);
    for (const v of describeVariables()) expect(guide, v.name).toContain(v.name);
  });

  it("names every shape and property, and says each shape uses only some properties", () => {
    for (const s of describeShapes()) expect(guide, s.name).toContain(s.name);
    for (const p of describeProperties()) expect(guide, p.name).toContain(p.name);
    expect(guide).toMatch(/Shapes: polygon, circle, oval, star, roundrect, ring, custom\./);
    expect(guide).toMatch(/each shape uses only some/);
  });

  it("mentions equations", () => {
    expect(guide).toMatch(/equations/);
  });

  it("says there are no comparison or logical operators, and what to use instead", () => {
    expect(guide).toMatch(/no comparison/i);
    expect(guide).toContain("smoothstep");
    expect(guide).toContain("mask");
    expect(guide).toContain("0.5");
  });

  it("is short enough to sit in a tool description", () => {
    expect(guide.length).toBeLessThan(3500);
  });
});
