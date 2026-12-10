import { parsePresetText, validatePresetText } from "@gcc/node";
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

  it("says there are no comparison or logical operators, and what to use instead", () => {
    expect(guide).toMatch(/no comparison/i);
    expect(guide).toContain("smoothstep");
  });

  it("points to get_formula_reference for the vocabulary instead of repeating it (it sits in two tool descriptions)", () => {
    expect(guide).toContain("get_formula_reference");
    expect(guide.length).toBeLessThan(600);
  });
});
