/** A small valid preset for the server instructions. A test parses and validates it. */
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
 * The formula language in a few lines, for the tool descriptions that take a preset. Everything else (functions,
 * variables, constants, properties, shapes, equations) is in get_formula_reference, which is built from the
 * library's own tables; the skeleton is in the server instructions.
 */
export function buildFormulaGuide(): string {
  return [
    "Formulas are math expressions evaluated once per cell, in a layer's 'formulas' object (property name to expression).",
    "There are NO comparison or logical operators (no <, >, ==, &&, ||, ?:): build conditions from min, max, clamp, smoothstep, floor, mod and abs.",
    "Variables, functions, constants, layer properties and shapes: get_formula_reference.",
  ].join(" ");
}
