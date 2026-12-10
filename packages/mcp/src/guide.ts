import { describeConstants, describeFunctions, describeProperties, describeShapes, describeVariables } from "@gcc/node";

/** A small valid preset for tool descriptions. A test parses and validates it. */
export const PRESET_SKELETON = JSON.stringify({
  version: 1,
  name: "Dots",
  grid: { kind: "square", cols: 12, rows: 12 },
  seed: 1,
  background: { hue: 220, saturation: 0.4, lightness: 0.1 },
  layers: [{ shape: "circle", formulas: { size: "0.4 + 0.5 * noise(u * 4, v * 4)", fillHue: "x * 20" } }],
  sliders: [],
});

/**
 * The formula language in a few lines, built from the library's own tables so it cannot drift. Used inside tool
 * descriptions, so it stays short: full text per entry is in get_formula_reference.
 */
export function buildFormulaGuide(): string {
  const variables = describeVariables()
    .map((v) => `${v.name}${v.hexOnly ? " (hex grids only)" : ""}`)
    .join(", ");
  const functions = describeFunctions().map((f) => f.signature).join(", ");
  const constants = describeConstants().map((c) => c.name).join(", ");
  const properties = describeProperties().map((p) => p.name).join(", ");
  const shapes = describeShapes().map((s) => s.name).join(", ");
  return [
    "Formulas are math expressions evaluated once per cell, in a layer's 'formulas' object (property name to expression).",
    `Variables: ${variables}, and the names of the preset's sliders and equations. Constants: ${constants}.`,
    `Functions: ${functions}. Arithmetic with + - * / and parentheses works.`,
    "There are NO comparison or logical operators (no <, >, ==, &&, ||, ?:) and no other functions: anything not listed is rejected. Build conditions from min, max, clamp, smoothstep, floor, mod and abs.",
    "Equations: the preset's optional 'equations' list of { name, formula } defines shared values that formulas and other equations use by name.",
    "A layer's 'mask' property shows the shape where its value is above 0.5; empty properties use their defaults.",
    `Shapes: ${shapes}. Properties: ${properties}; each shape uses only some (get_formula_reference: which, and meaning, range, default).`,
    `Minimal valid preset: ${PRESET_SKELETON}`,
  ].join("\n");
}
