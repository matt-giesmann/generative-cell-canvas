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
      "layers[0].shape: unknown shape 'heart' (known: polygon, circle, oval, star, roundrect, ring, custom)",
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
    expect(PRESET_LIMITS.cellLayers).toBe(1_500_000);
    // exactly at the ceiling is allowed, one cell over is refused
    expect(parsePreset({ ...GOOD(), grid: grid(1500, 1000), layers: circles(1) }).ok).toBe(true);
    expect(parsePreset({ ...GOOD(), grid: grid(750, 1000), layers: circles(2) }).ok).toBe(true);
    expect(errorsOf({ ...GOOD(), grid: grid(1501, 1000), layers: circles(1) })).toEqual([
      "layers: Too much work: 1501000 cells x 1 layers; limit is 1500000 cell-layers",
    ]);
    expect(errorsOf({ ...GOOD(), grid: grid(2000, 1000), layers: circles(3) })).toEqual([
      "layers: Too much work: 2000000 cells x 3 layers; limit is 1500000 cell-layers",
    ]);
    // no 100 x 100 clamp
    expect(parsePreset({ ...GOOD(), grid: grid(150, 150), layers: circles(32) }).ok).toBe(true);
  });

  it("bounds each side", () => {
    const grid = (cols: number, rows: number) => ({ kind: "square", cols, rows });
    expect(parsePreset({ ...GOOD(), grid: grid(10_000, 1) }).ok).toBe(true);
    expect(errorsOf({ ...GOOD(), grid: grid(10_001, 1) })).toEqual(["grid.cols: Grid too large: 10001 x 1; each side can be at most 10,000"]);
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

describe("polygons", () => {
  const TRI = [[0, -1], [1, 1], [-1, 1]];
  const withPolys = (polygons: unknown, layers: unknown[] = [{ shape: "circle" }]) => ({ ...GOOD(), polygons, layers });
  const custom = (polygon?: string) => ({ shape: "custom", ...(polygon !== undefined ? { polygon } : {}) });

  it("has the limits", () => {
    expect(PRESET_LIMITS.polygons).toBe(16);
    expect(PRESET_LIMITS.polygonPoints).toBe(256);
    expect(PRESET_LIMITS.polygonNameLength).toBe(40);
    expect(PRESET_LIMITS.polygonCoordinate).toBe(4);
  });

  it("accepts polygons and a custom layer that names one", () => {
    const r = parsePreset(withPolys([{ name: "  Tri  ", points: TRI }], [custom("Tri")]));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.preset.polygons).toEqual([{ name: "Tri", points: TRI }]);
      expect(r.preset.layers[0]).toEqual({ shape: "custom", polygon: "Tri", formulas: {} });
    }
  });

  it("leaves old presets without the key", () => {
    const r = parsePreset(GOOD());
    expect(r.ok && "polygons" in r.preset).toBe(false);
    expect(r.ok && r.preset.layers.every((l) => !("polygon" in l))).toBe(true);
  });

  it("limits the list, the points and the coordinates", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => ({ name: `P${i}`, points: TRI }));
    expect(parsePreset(withPolys(many(16))).ok).toBe(true);
    expect(errorsOf(withPolys(many(17)))).toEqual(["polygons: must have at most 16 polygons"]);
    const pts = (n: number) => Array.from({ length: n }, (_, i) => [Math.cos(i), Math.sin(i)]);
    expect(parsePreset(withPolys([{ name: "A", points: pts(256) }])).ok).toBe(true);
    expect(errorsOf(withPolys([{ name: "A", points: pts(257) }]))).toEqual(["polygons[0].points: must have at most 256 points"]);
    expect(errorsOf(withPolys([{ name: "A", points: pts(2) }]))).toEqual(["polygons[0].points: must have at least 3 points"]);
    expect(parsePreset(withPolys([{ name: "A", points: [[4, -4], [-4, 4], [0, 0]] }])).ok).toBe(true);
    expect(errorsOf(withPolys([{ name: "A", points: [[4.5, 0], [0, 1], [1, 1]] }]))).toEqual([
      "polygons[0].points[0][0]: must be between -4 and 4",
    ]);
  });

  it("rejects non-finite and malformed points", () => {
    expect(errorsOf(withPolys([{ name: "A", points: [[0, 0], [1, null], [1, 1]] }]))[0]).toMatch(/^polygons\[0\]\.points\[1\]\[1\]: /);
    expect(errorsOf(withPolys([{ name: "A", points: [[0, 0], [1, 2, 3], [1, 1]] }]))[0]).toMatch(/^polygons\[0\]\.points\[1\]: /);
    expect(errorsOf(withPolys([{ name: "A", points: [[0, 0], "x", [1, 1]] }]))[0]).toMatch(/^polygons\[0\]\.points\[1\]: /);
    expect(errorsOf(withPolys([{ name: "A", points: "no" }]))[0]).toMatch(/^polygons\[0\]\.points: /);
    expect(errorsOf(withPolys("no"))[0]).toMatch(/^polygons: /);
    expect(errorsOf(withPolys([{ name: "A", points: TRI, extra: 1 }]))[0]).toMatch(/^polygons\[0\]: /);
  });

  it("checks the names: trimmed, 1 to 40, unique", () => {
    expect(errorsOf(withPolys([{ name: "   ", points: TRI }]))).toEqual(["polygons[0].name: must not be empty"]);
    expect(errorsOf(withPolys([{ name: 3, points: TRI }]))).toEqual(["polygons[0].name: must be text"]);
    expect(parsePreset(withPolys([{ name: "x".repeat(40), points: TRI }])).ok).toBe(true);
    expect(errorsOf(withPolys([{ name: "x".repeat(41), points: TRI }]))).toEqual([
      "polygons[0].name: is too long (the limit is 40 characters)",
    ]);
    expect(errorsOf(withPolys([{ name: "A", points: TRI }, { name: " A ", points: TRI }]))).toEqual([
      "polygons[1].name: duplicate polygon name 'A'",
    ]);
    expect(parsePreset(withPolys([{ name: "A", points: TRI }, { name: "a", points: TRI }])).ok).toBe(true);
  });

  it("accepts the two fill rules, nothing else", () => {
    for (const fillRule of ["nonzero", "evenodd"]) expect(parsePreset(withPolys([{ name: "A", points: TRI, fillRule }])).ok).toBe(true);
    expect(errorsOf(withPolys([{ name: "A", points: TRI, fillRule: "zigzag" }]))).toEqual([
      'polygons[0].fillRule: must be "nonzero" or "evenodd"',
    ]);
  });

  it("requires a polygon on a custom layer and checks it exists", () => {
    expect(errorsOf(withPolys([{ name: "A", points: TRI }], [{ shape: "circle" }, custom()]))).toEqual([
      "layers[1].polygon: required when the shape is 'custom'",
    ]);
    expect(errorsOf(withPolys([{ name: "A", points: TRI }], [{ shape: "circle" }, custom("Foo")]))).toEqual([
      "layers[1].polygon: unknown polygon 'Foo'",
    ]);
    expect(errorsOf({ ...GOOD(), layers: [custom("Foo")] })).toEqual(["layers[0].polygon: unknown polygon 'Foo'"]);
    expect(errorsOf(withPolys([{ name: "A", points: TRI }], [{ shape: "custom", polygon: "" }]))[0]).toMatch(/^layers\[0\]\.polygon: /);
    expect(errorsOf(withPolys([{ name: "A", points: TRI }], [{ shape: "custom", polygon: 4 }]))).toEqual(["layers[0].polygon: must be text"]);
  });

  it("rejects a polygon key on a shape that is not custom", () => {
    expect(errorsOf(withPolys([{ name: "A", points: TRI }], [{ shape: "circle", polygon: "A" }]))).toEqual([
      "layers[0].polygon: only applies to the 'custom' shape",
    ]);
  });

  it("serializes polygon right after shape, omits empty lists and the default fill rule, and round-trips", () => {
    const r = parsePreset(withPolys([{ name: "A", points: TRI, fillRule: "nonzero" }, { name: "B", points: TRI, fillRule: "evenodd" }], [custom("A")]));
    if (!r.ok) throw new Error(r.errors.join("; "));
    const json = JSON.parse(serializePreset(r.preset));
    expect(Object.keys(json)).toEqual(["version", "name", "grid", "seed", "background", "layers", "sliders", "polygons"]);
    expect(Object.keys(json.layers[0])).toEqual(["shape", "polygon", "formulas"]);
    expect(json.polygons).toEqual([{ name: "A", points: TRI }, { name: "B", points: TRI, fillRule: "evenodd" }]);
    expect(Object.keys(json.polygons[1])).toEqual(["name", "points", "fillRule"]);
    const again = parsePreset(json);
    if (!again.ok) throw new Error("round trip");
    expect(again.preset.polygons?.map((p) => p.name)).toEqual(["A", "B"]);
    const empty = parsePreset(withPolys([]));
    if (!empty.ok) throw new Error("empty list is fine");
    expect("polygons" in JSON.parse(serializePreset(empty.preset))).toBe(false);
  });

  it("puts the name after the polygon key when a layer has both", () => {
    const r = parsePreset(withPolys([{ name: "A", points: TRI }], [{ shape: "custom", polygon: "A", name: "Mine" }]));
    if (!r.ok) throw new Error("valid");
    expect(Object.keys(JSON.parse(serializePreset(r.preset)).layers[0])).toEqual(["shape", "polygon", "name", "formulas"]);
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

describe("layer hidden", () => {
  const base = (layer: object) => ({
    version: 1, grid: { kind: "square", cols: 2, rows: 2 }, seed: 1,
    background: { hue: 0, saturation: 0, lightness: 0.1 }, sliders: [], layers: [layer],
  });
  it("is optional and accepted as a boolean", () => {
    const r = parsePreset(base({ shape: "circle", hidden: true, formulas: {} }));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.preset.layers[0].hidden).toBe(true);
    expect(parsePreset(base({ shape: "circle", formulas: {} })).ok).toBe(true);
  });
  it("rejects a non-boolean", () => {
    expect(parsePreset(base({ shape: "circle", hidden: "yes", formulas: {} })).ok).toBe(false);
  });
  it("serializes only true, between name and formulas", () => {
    const r = parsePreset(base({ shape: "circle", name: "A", hidden: true, formulas: {} }));
    if (!r.ok) throw new Error("parse");
    const layer = JSON.parse(serializePreset(r.preset)).layers[0];
    expect(Object.keys(layer)).toEqual(["shape", "name", "hidden", "formulas"]);
    const f = parsePreset(base({ shape: "circle", hidden: false, formulas: {} }));
    if (!f.ok) throw new Error("parse");
    expect("hidden" in JSON.parse(serializePreset(f.preset)).layers[0]).toBe(false);
  });
});

describe("polygon paths", () => {
  const SQ = "M0 0 H10 V10 H0 Z";
  const withPolys = (polygons: unknown, layers: unknown[] = [{ shape: "custom", polygon: "A" }]) => ({ ...GOOD(), polygons, layers });

  it("accepts a path entry and keeps the path as written", () => {
    const r = parsePreset(withPolys([{ name: "A", path: SQ, fillRule: "evenodd" }]));
    if (!r.ok) throw new Error(r.errors.join("; "));
    expect(r.preset.polygons).toEqual([{ name: "A", path: SQ, fillRule: "evenodd" }]);
  });

  it("needs points or a path, and not both", () => {
    expect(errorsOf(withPolys([{ name: "A" }]))).toEqual(["polygons[0]: give points or a path"]);
    expect(errorsOf(withPolys([{ name: "A", path: SQ, points: [[0, 0], [1, 0], [1, 1]] }]))).toEqual(["polygons[0]: give either points or a path, not both"]);
  });

  it("fails a bad path with the character position", () => {
    expect(errorsOf(withPolys([{ name: "A", path: "M 1 2 L 3 x" }]))).toEqual(["polygons[0].path: Expected a number, found 'x' at character 11"]);
    expect(errorsOf(withPolys([{ name: "A", path: 5 }]))).toEqual(["polygons[0].path: must be text"]);
    expect(errorsOf(withPolys([{ name: "A", path: "M0 0 L1 0 L1 1 Z M3 3 L4 3 L4 4 Z" }]))[0]).toMatch(/^polygons\[0\]\.path: Only one outline/);
    expect(errorsOf(withPolys([{ name: "A", path: "M0 0 L1 0" }]))[0]).toMatch(/^polygons\[0\]\.path: /);
  });

  it("serializes the path in place of points and round-trips", () => {
    const r = parsePreset(withPolys([{ name: "A", path: SQ }, { name: "B", path: SQ, fillRule: "evenodd" }]));
    if (!r.ok) throw new Error(r.errors.join("; "));
    const json = JSON.parse(serializePreset(r.preset));
    expect(json.polygons).toEqual([{ name: "A", path: SQ }, { name: "B", path: SQ, fillRule: "evenodd" }]);
    expect(Object.keys(json.polygons[1])).toEqual(["name", "path", "fillRule"]);
    const again = parsePreset(json);
    expect(again.ok && again.preset.polygons).toEqual(r.preset.polygons);
  });
});

describe("guides", () => {
  const withGuides = (guides: unknown, extra: Record<string, unknown> = {}) => ({ ...GOOD(), guides, ...extra });

  it("accepts guides, keeps them, and old presets load without them", () => {
    const g = [{ name: "river", path: "M0 0.5 C0.3 0 0.7 1 1 0.5" }];
    const r = parsePreset(withGuides(g));
    expect(r.ok && r.preset.guides).toEqual(g);
    const old = parsePreset(GOOD());
    expect(old.ok && old.preset.guides).toBeUndefined();
  });

  it("round-trips through serializePreset, and omits an empty list", () => {
    const g = [{ name: "river", path: "M0 0.5 L1 0.5" }, { name: "ring", path: "M0.5 0.2 A0.3 0.3 0 1 1 0.5 0.8 A0.3 0.3 0 1 1 0.5 0.2 Z" }];
    const r = parsePreset(withGuides(g));
    if (!r.ok) throw new Error(r.errors.join());
    const text = serializePreset(r.preset);
    expect(parsePreset(JSON.parse(text))).toEqual(r);
    expect(serializePreset({ ...r.preset, guides: [] })).not.toContain("guides");

  });

  it("refuses unknown keys, bad names, bad paths, too many guides and too long paths", () => {
    expect(errorsOf(withGuides([{ name: "g", path: "M0 0 L1 1", extra: 1 }])).join()).toMatch(/guides\[0\]/);
    expect(errorsOf(withGuides([{ name: "a b", path: "M0 0 L1 1" }])).join()).toMatch(/guides\[0\]\.name: Invalid guide name/);
    expect(errorsOf(withGuides([{ name: "g", path: "M 0 0 L 1 x" }])).join()).toMatch(/guides\[0\]\.path: .*character 11/);
    expect(errorsOf(withGuides([{ name: "g", path: "M0.5 0.5" }])).join()).toMatch(/no length/);
    const nine = Array.from({ length: 9 }, (_, i) => ({ name: `g${i}`, path: "M0 0 L1 1" }));
    expect(errorsOf(withGuides(nine)).join()).toMatch(/at most 8 guides/);
    expect(errorsOf(withGuides([{ name: "g", path: `M0 0 L1 1${" ".repeat(PRESET_LIMITS.guidePathLength)}` }])).join()).toMatch(/too long/);
  });

  it("keeps names unique across sliders, equations and guides, and refuses generated-name collisions", () => {
    const g = { name: "river", path: "M0 0 L1 1" };
    expect(errorsOf(withGuides([g, g])).join()).toMatch(/guides\[1\]\.name: duplicate guide name 'river'/);
    expect(errorsOf(withGuides([g], { sliders: [{ name: "river", value: 0.5, min: 0, max: 1, step: 0.1 }] })).join()).toMatch(/guides\[0\]\.name: guide name 'river' is already used by a slider/);
    expect(errorsOf(withGuides([g], { equations: [{ name: "river", formula: "1" }] })).join()).toMatch(/already used by an equation/);
    expect(errorsOf(withGuides([g], { sliders: [{ name: "river_d", value: 0.5, min: 0, max: 1, step: 0.1 }] })).join()).toMatch(/sliders\[0\]\.name: slider name 'river_d' is already used by guide 'river'/);
    expect(errorsOf(withGuides([g], { equations: [{ name: "river_t", formula: "1" }] })).join()).toMatch(/equations\[0\]\.name: equation name 'river_t' is already used by guide 'river'/);
  });
});
