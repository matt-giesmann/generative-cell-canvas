import { describeFunctions, describeVariables, parsePresetText, validatePresetText } from "@gcc/node";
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
