import { describe, expect, it } from "vitest";
import { migratePreset, parsePreset, PRESET_LIMITS, PRESET_VERSION, serializePreset } from "./schema";

const GOOD = () => ({
  version: 1,
  name: "Test scene",
  grid: { kind: "square", cols: 20, rows: 20 },
  seed: 1,
  background: { hue: 220, saturation: 0.3, lightness: 0.08 },
  layers: [
    { shape: "polygon", formulas: { sides: "6", size: "0.5 + 0.4 * noise(u * 4, v * 4)" } },
    { shape: "circle" },
  ],
  sliders: [{ name: "k1", value: 0.5, min: 0, max: 1, step: 0.01 }],
});

const errorsOf = (input: unknown): string[] => {
  const r = parsePreset(input);
  if (r.ok) throw new Error("expected the preset to be rejected");
  return r.errors;
};

describe("parsePreset", () => {
  it("accepts a good preset, fills in empty formulas and trims the name", () => {
    const r = parsePreset({ ...GOOD(), name: "  Test scene  " });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.preset.name).toBe("Test scene");
      expect(r.preset.layers[1]).toEqual({ shape: "circle", formulas: {} });
      expect(r.preset.version).toBe(PRESET_VERSION);
    }
  });

  it("allows a preset without a name", () => {
    const { name: _name, ...rest } = GOOD();
    const r = parsePreset(rest);
    expect(r.ok && r.preset.name).toBeUndefined();
  });

  it("rejects things that are not objects", () => {
    for (const bad of [null, [], "x", 3, undefined]) {
      expect(errorsOf(bad)).toEqual(["Preset must be a JSON object"]);
    }
  });

  it("reports a missing, malformed or newer version clearly", () => {
    const { version: _v, ...noVersion } = GOOD();
    expect(errorsOf(noVersion)[0]).toMatch(/Missing 'version'/);
    expect(errorsOf({ ...GOOD(), version: 0 })[0]).toMatch(/'version' must be a whole number/);
    expect(errorsOf({ ...GOOD(), version: 1.5 })[0]).toMatch(/'version' must be a whole number/);
    expect(errorsOf({ ...GOOD(), version: "1" })[0]).toMatch(/'version' must be a whole number/);
    expect(errorsOf({ ...GOOD(), version: 2 })[0]).toBe(
      "This preset has version 2, but this app only understands versions up to 1. Update the app to open it."
    );
  });

  it("explains grid problems with their path", () => {
    expect(errorsOf({ ...GOOD(), grid: { kind: "hex", cols: 20, rows: 20 } })).toEqual([
      'grid.kind: must be "square", "hex-flat" or "hex-pointy"',
    ]);
    expect(errorsOf({ ...GOOD(), grid: { kind: "square", cols: 2.5, rows: "3" } })).toEqual([
      "grid.cols: must be a whole number",
      "grid.rows: must be a number",
    ]);
    expect(errorsOf({ ...GOOD(), grid: { kind: "square", cols: 0, rows: 3 } })).toEqual(["grid.cols: must be at least 1"]);
  });

  it("rejects dimensions beyond core's cell limit", () => {
    expect(errorsOf({ ...GOOD(), grid: { kind: "square", cols: 5000, rows: 5000 } })).toEqual([
      "grid.cols: Grid too large: 5000 x 5000 exceeds the 2,000,000 cell limit",
    ]);
  });

  it("checks layers: shape in the registry, property names, formula text and length", () => {
    const layers = [{ shape: "heart", formulas: { nope: "1", size: 3 } }];
    expect(errorsOf({ ...GOOD(), layers })).toEqual([
      "layers[0].shape: unknown shape 'heart' (known: polygon, circle, oval, star, roundrect, ring)",
      "layers[0].formulas.nope: unknown property 'nope'",
      "layers[0].formulas.size: must be text",
    ]);
    const long = "1".repeat(PRESET_LIMITS.formulaLength + 1);
    expect(errorsOf({ ...GOOD(), layers: [{ shape: "circle", formulas: { size: long } }] })).toEqual([
      `layers[0].formulas.size: is too long (the limit is ${PRESET_LIMITS.formulaLength} characters)`,
    ]);
    expect(errorsOf({ ...GOOD(), layers: [{ shape: "circle", formulas: [1] }] })).toEqual([
      "layers[0].formulas: must be an object of property name to formula text",
    ]);
  });

  it("rejects a __proto__ formula key instead of silently dropping it", () => {
    const data = JSON.parse('{"version":1,"grid":{"kind":"square","cols":2,"rows":2},"seed":1,"background":{"hue":0,"saturation":0,"lightness":0},"layers":[{"shape":"circle","formulas":{"__proto__":"1"}}],"sliders":[]}');
    expect(errorsOf(data)).toEqual(["layers[0].formulas.__proto__: unknown property '__proto__'"]);
  });

  it("checks sliders: names, reserved names, ranges, steps, values and duplicates", () => {
    const sliders = [
      { name: "sin", value: 0.5, min: 0, max: 1, step: 0.01 },
      { name: "a b", value: 2, min: 1, max: 0, step: 0 },
      { name: "k1", value: 0.5, min: 0, max: 1, step: 0.01 },
      { name: "k1", value: 0.5, min: 0, max: 1, step: 0.01 },
    ];
    expect(errorsOf({ ...GOOD(), sliders })).toEqual([
      "sliders[0].name: Slider name 'sin' is reserved",
      "sliders[1].name: Invalid slider name 'a b'",
      "sliders[1].max: must be greater than min",
      "sliders[1].step: must be greater than 0",
      "sliders[1].value: must be between min and max",
      "sliders[3].name: duplicate slider name 'k1'",
    ]);
  });

  it("bounds cells x layers", () => {
    const circles = (n: number) => Array.from({ length: n }, () => ({ shape: "circle" }));
    const grid = (cols: number, rows: number) => ({ kind: "square", cols, rows });
    expect(parsePreset({ ...GOOD(), grid: grid(2000, 1000), layers: circles(1) }).ok).toBe(true);
    expect(errorsOf({ ...GOOD(), grid: grid(2000, 1000), layers: circles(3) })).toEqual([
      "layers: Too much work: 2000000 cells x 3 layers; limit is 4000000 cell-layers",
    ]);
    expect(parsePreset({ ...GOOD(), grid: grid(100, 100), layers: circles(32) }).ok).toBe(true);
  });

  it("reports a huge non-integer dimension once", () => {
    expect(errorsOf({ ...GOOD(), grid: { kind: "square", cols: 1e9 + 0.5, rows: 20 } })).toEqual(["grid.cols: must be a whole number"]);
  });

  it("enforces the count and name limits", () => {
    const layers = Array.from({ length: PRESET_LIMITS.layers + 1 }, () => ({ shape: "circle" }));
    expect(errorsOf({ ...GOOD(), layers })).toEqual([`layers: must have at most ${PRESET_LIMITS.layers} layers`]);
    const sliders = Array.from({ length: PRESET_LIMITS.sliders + 1 }, (_, i) => ({ name: `k${i}`, value: 0, min: 0, max: 1, step: 0.1 }));
    expect(errorsOf({ ...GOOD(), sliders })).toEqual([`sliders: must have at most ${PRESET_LIMITS.sliders} sliders`]);
    expect(errorsOf({ ...GOOD(), name: "x".repeat(PRESET_LIMITS.nameLength + 1) })).toEqual([
      `name: is too long (the limit is ${PRESET_LIMITS.nameLength} characters)`,
    ]);
    expect(errorsOf({ ...GOOD(), name: "   " })).toEqual(["name: must not be empty"]);
  });

  it("reports unknown keys and wrong top-level types", () => {
    expect(errorsOf({ ...GOOD(), slider: [] })).toEqual(['Unrecognized key: "slider"']);
    expect(errorsOf({ ...GOOD(), seed: "1", layers: "x", sliders: null })).toEqual([
      "seed: must be a number",
      "layers: must be a list",
      "sliders: must be a list",
    ]);
  });

  it("caps the number of reported problems", () => {
    const layers = Array.from({ length: 30 }, () => ({ shape: "heart" }));
    const errors = errorsOf({ ...GOOD(), layers });
    expect(errors).toHaveLength(21);
    expect(errors[20]).toBe("...and 10 more problems");
  });
});

describe("serializePreset", () => {
  it("writes version first, ends with a newline, and round-trips through parsePreset", () => {
    const parsed = parsePreset(GOOD());
    if (!parsed.ok) throw new Error("fixture must be valid");
    const text = serializePreset(parsed.preset);
    expect(text.endsWith("\n")).toBe(true);
    expect(Object.keys(JSON.parse(text))).toEqual(["version", "name", "grid", "seed", "background", "layers", "sliders"]);
    const again = parsePreset(JSON.parse(text));
    expect(again).toEqual(parsed);
  });

  it("omits the name when there is none", () => {
    const { name: _name, ...rest } = GOOD();
    const parsed = parsePreset(rest);
    if (!parsed.ok) throw new Error("fixture must be valid");
    expect("name" in JSON.parse(serializePreset(parsed.preset))).toBe(false);
  });
});

describe("layer names", () => {
  const withLayers = (layers: unknown[]) => ({ ...GOOD(), layers });

  it("accepts and trims a layer name", () => {
    const r = parsePreset(withLayers([{ shape: "circle", name: "  Eyes  " }, { shape: "polygon" }]));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.preset.layers[0]).toEqual({ shape: "circle", name: "Eyes", formulas: {} });
      expect("name" in r.preset.layers[1]!).toBe(false);
    }
  });

  it("rejects an empty or whitespace-only name", () => {
    expect(errorsOf(withLayers([{ shape: "circle", name: "" }]))).toEqual(["layers[0].name: must not be empty"]);
    expect(errorsOf(withLayers([{ shape: "circle", name: "   " }]))).toEqual(["layers[0].name: must not be empty"]);
  });

  it("limits the name length", () => {
    expect(PRESET_LIMITS.layerNameLength).toBe(40);
    expect(parsePreset(withLayers([{ shape: "circle", name: "x".repeat(40) }])).ok).toBe(true);
    expect(errorsOf(withLayers([{ shape: "circle", name: "x".repeat(41) }]))).toEqual([
      `layers[0].name: is too long (the limit is ${PRESET_LIMITS.layerNameLength} characters)`,
    ]);
    expect(errorsOf(withLayers([{ shape: "circle", name: 5 }]))).toEqual(["layers[0].name: must be text"]);
  });

  it("leaves a preset without names exactly as before", () => {
    const r = parsePreset(GOOD());
    if (!r.ok) throw new Error("fixture must be valid");
    expect(r.preset.layers.every((l) => !("name" in l))).toBe(true);
  });

  it("serializes the name after the shape and round-trips it", () => {
    const r = parsePreset(withLayers([{ shape: "circle", name: "Eyes", formulas: { size: "1" } }]));
    if (!r.ok) throw new Error("fixture must be valid");
    const text = serializePreset(r.preset);
    expect(Object.keys(JSON.parse(text).layers[0])).toEqual(["shape", "name", "formulas"]);
    expect(parsePreset(JSON.parse(text))).toEqual(r);
  });
});

describe("migratePreset", () => {
  const add = (d: Record<string, unknown>) => ({ ...d, added: true });
  it("runs each step from the file's version up to the target", () => {
    const r = migratePreset({ version: 1, x: 1 }, { 1: add, 2: (d) => ({ ...d, second: true }) }, 3);
    expect(r).toEqual({ ok: true, data: { version: 3, x: 1, added: true, second: true } });
  });

  it("leaves a current preset alone", () => {
    expect(migratePreset({ version: 1, x: 1 }, {}, 1)).toEqual({ ok: true, data: { version: 1, x: 1 } });
  });

  it("fails clearly when a step is missing", () => {
    const r = migratePreset({ version: 1 }, {}, 2);
    expect(r).toEqual({ ok: false, errors: ["Cannot upgrade a version 1 preset: no migration to version 2"] });
  });
});
