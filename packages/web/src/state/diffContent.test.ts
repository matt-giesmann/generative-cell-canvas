import { describe, expect, it } from "vitest";
import { diffContent } from "./diffContent";
import type { Content, EquationState, LayerState, PolygonState, SliderState } from "./editorState";

const layer = (id: number, shape = "polygon", formulas: Record<string, string> = {}, name?: string): LayerState => ({ id, shape, formulas, ...(name !== undefined ? { name } : {}) });
const slider = (id: number, name: string, value = 0.5): SliderState => ({ id, name, value, min: 0, max: 10, step: 0.1 });
const eq = (id: number, name: string, formula = "u"): EquationState => ({ id, name, formula });
const poly = (id: number, name: string, points: [number, number][] = [[0, 0], [1, 0], [0, 1]], fillRule: PolygonState["fillRule"] = "nonzero"): PolygonState => ({ id, name, points, fillRule });
const base = (over: Partial<Content> = {}): Content => ({
  gridKind: "square",
  colsText: "20",
  rowsText: "20",
  seed: 1,
  background: { hue: 10, saturation: 20, lightness: 30 },
  layers: [layer(1), layer(2)],
  sliders: [slider(10, "scale", 4)],
  equations: [],
  polygons: [],
  guides: [],
  ...over,
});

describe("diffContent", () => {
  it("returns nothing for identical content", () => {
    expect(diffContent(base(), base())).toEqual([]);
  });

  it("reports grid kind, columns, rows and seed", () => {
    const d = diffContent(base(), base({ gridKind: "hex-flat", colsText: "30", rowsText: "25", seed: 7 }));
    expect(d).toEqual([
      { label: "Grid", before: "square", after: "hex-flat" },
      { label: "Columns", before: "20", after: "30" },
      { label: "Rows", before: "20", after: "25" },
      { label: "Seed", before: "1", after: "7" },
    ]);
  });

  it("reports each changed background channel", () => {
    const d = diffContent(base(), base({ background: { hue: 10, saturation: 50, lightness: 31 } }));
    expect(d).toEqual([
      { label: "Background saturation", before: "20", after: "50" },
      { label: "Background lightness", before: "30", after: "31" },
    ]);
  });

  it("reports a formula edit with 1-based layer numbers and (none) for an unset formula", () => {
    const next = base({ layers: [layer(1), layer(2, "polygon", { fillHue: "b" })] });
    expect(diffContent(base(), next)).toEqual([{ label: "Layer 2 · fillHue", before: "(none)", after: "b" }]);
    const prev = base({ layers: [layer(1, "polygon", { fillHue: "a" }), layer(2)] });
    expect(diffContent(prev, base({ layers: [layer(1, "polygon", { fillHue: "c" }), layer(2)] }))).toEqual([
      { label: "Layer 1 · fillHue", before: "a", after: "c" },
    ]);
  });

  it("treats a missing and a blank formula as the same", () => {
    expect(diffContent(base(), base({ layers: [layer(1, "polygon", { x: "" }), layer(2)] }))).toEqual([]);
  });

  it("reports a shape change", () => {
    expect(diffContent(base(), base({ layers: [layer(1, "circle"), layer(2)] }))).toEqual([
      { label: "Layer 1 · shape", before: "polygon", after: "circle" },
    ]);
  });

  it("reports an added and a removed layer", () => {
    expect(diffContent(base(), base({ layers: [layer(1), layer(2), layer(3)] }))).toEqual([{ label: "Layer 3 added", before: "", after: "" }]);
    expect(diffContent(base(), base({ layers: [layer(2)] }))).toEqual([{ label: "Layer 1 removed", before: "", after: "" }]);
  });

  it("reports a move once, not as edits", () => {
    expect(diffContent(base(), base({ layers: [layer(2), layer(1)] }))).toEqual([{ label: "Layers reordered", before: "", after: "" }]);
  });

  it("reports slider value, range changes, add, remove and rename", () => {
    expect(diffContent(base(), base({ sliders: [slider(10, "scale", 6)] }))).toEqual([{ label: "Slider scale", before: "4", after: "6" }]);
    expect(diffContent(base(), base({ sliders: [{ ...slider(10, "scale", 4), max: 20 }] }))).toEqual([
      { label: "Slider scale max", before: "10", after: "20" },
    ]);
    expect(diffContent(base(), base({ sliders: [slider(10, "scale", 4), slider(11, "k1")] }))).toEqual([{ label: "Slider k1 added", before: "", after: "" }]);
    expect(diffContent(base(), base({ sliders: [] }))).toEqual([{ label: "Slider scale removed", before: "", after: "" }]);
    expect(diffContent(base(), base({ sliders: [slider(10, "size", 4)] }))).toEqual([{ label: "Slider scale -> size", before: "scale", after: "size" }]);
  });

  it("matches sliders by name when the ids differ (a preset reload)", () => {
    expect(diffContent(base(), base({ sliders: [slider(99, "scale", 4)] }))).toEqual([]);
    expect(diffContent(base(), base({ sliders: [slider(99, "scale", 5)] }))).toEqual([{ label: "Slider scale", before: "4", after: "5" }]);
  });

  it("summarises a whole-scene replacement as one change plus the non-layer changes", () => {
    const next = base({ gridKind: "hex-pointy", layers: [layer(5, "circle"), layer(6)] });
    const d = diffContent(base(), next);
    expect(d[0]).toEqual({ label: "Scene replaced", before: "", after: "" });
    expect(d).toContainEqual({ label: "Grid", before: "square", after: "hex-pointy" });
    expect(d.some((c) => /^Layer \d/.test(c.label))).toBe(false);
  });

  it("is not a replacement when a layer is added to an empty scene", () => {
    expect(diffContent(base({ layers: [] }), base({ layers: [layer(1)] }))).toEqual([{ label: "Layer 1 added", before: "", after: "" }]);
  });

  it("caps at 8 changes plus a final 'and N more'", () => {
    const formulas: Record<string, string> = {};
    for (let i = 0; i < 12; i++) formulas[`p${i}`] = "x";
    const d = diffContent(base(), base({ layers: [layer(1, "polygon", formulas), layer(2)] }));
    expect(d).toHaveLength(9);
    expect(d[8]).toEqual({ label: "...and 4 more", before: "", after: "" });
  });
});

describe("diffContent layer names", () => {
  it("labels a named layer with its name", () => {
    const d = diffContent(
      base({ layers: [layer(1, "polygon", {}, "Eyes"), layer(2)] }),
      base({ layers: [layer(1, "polygon", { size: "1" }, "Eyes"), layer(2)] })
    );
    expect(d).toEqual([{ label: 'Layer 1 "Eyes" · size', before: "(none)", after: "1" }]);
  });

  it("reports a rename as its own change", () => {
    expect(diffContent(base(), base({ layers: [layer(1), layer(2, "polygon", {}, "Eyes")] }))).toEqual([
      { label: "Layer 2 name", before: "(none)", after: "Eyes" },
    ]);
    expect(diffContent(base({ layers: [layer(1, "polygon", {}, "A"), layer(2)] }), base({ layers: [layer(1, "polygon", {}, "B"), layer(2)] }))).toEqual([
      { label: "Layer 1 name", before: "A", after: "B" },
    ]);
  });

  it("treats a blank name as none", () => {
    expect(diffContent(base(), base({ layers: [layer(1, "polygon", {}, "  "), layer(2)] }))).toEqual([]);
  });

  describe("equations", () => {
    it("reports an added and a removed equation", () => {
      expect(diffContent(base(), base({ equations: [eq(1, "n")] }))).toEqual([{ label: "Equation n added", before: "", after: "" }]);
      expect(diffContent(base({ equations: [eq(1, "n")] }), base())).toEqual([{ label: "Equation n removed", before: "", after: "" }]);
    });

    it("reports a formula change as Equation n with before and after", () => {
      expect(diffContent(base({ equations: [eq(1, "n", "u")] }), base({ equations: [eq(1, "n", "u * 2")] }))).toEqual([
        { label: "Equation n", before: "u", after: "u * 2" },
      ]);
      expect(diffContent(base({ equations: [eq(1, "n", "u")] }), base({ equations: [eq(1, "n", " ")] }))).toEqual([
        { label: "Equation n", before: "u", after: "(none)" },
      ]);
    });

    it("reports a rename (matched by id) as Equation a -> b", () => {
      expect(diffContent(base({ equations: [eq(1, "a")] }), base({ equations: [eq(1, "b")] }))).toEqual([
        { label: "Equation a -> b", before: "a", after: "b" },
      ]);
    });

    it("matches by name when every id is new (a reload) and sees no change when equal", () => {
      expect(diffContent(base({ equations: [eq(1, "n")] }), base({ equations: [eq(7, "n")] }))).toEqual([]);
      expect(diffContent(base({ equations: [eq(1, "n", "u")] }), base({ equations: [eq(7, "n", "v")] }))).toEqual([
        { label: "Equation n", before: "u", after: "v" },
      ]);
    });
  });
  describe("polygons", () => {
    const sq: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]];
    it("reports an added and a removed polygon", () => {
      expect(diffContent(base(), base({ polygons: [poly(1, "A")] }))).toEqual([{ label: "Polygon A added", before: "", after: "" }]);
      expect(diffContent(base({ polygons: [poly(1, "A")] }), base())).toEqual([{ label: "Polygon A removed", before: "", after: "" }]);
    });

    it("reports a changed point count, or edited points when the count is equal", () => {
      expect(diffContent(base({ polygons: [poly(1, "A")] }), base({ polygons: [poly(1, "A", sq)] }))).toEqual([
        { label: "Polygon A: points changed (3 -> 4)", before: "", after: "" },
      ]);
      expect(diffContent(base({ polygons: [poly(1, "A")] }), base({ polygons: [poly(1, "A", [[0, 0], [1, 0], [0, 2]])] }))).toEqual([
        { label: "Polygon A: points edited", before: "", after: "" },
      ]);
      expect(diffContent(base({ polygons: [poly(1, "A")] }), base({ polygons: [poly(1, "A", [[0, 0], [1, 0], [0, 1]])] }))).toEqual([]);
    });

    it("reports a fill rule change", () => {
      expect(diffContent(base({ polygons: [poly(1, "A")] }), base({ polygons: [poly(1, "A", undefined, "evenodd")] }))).toEqual([
        { label: "Polygon A: fill rule nonzero -> evenodd", before: "", after: "" },
      ]);
    });

    it("reports a rename by id, and the layers that follow it are not a second change", () => {
      const prev = base({ polygons: [poly(1, "A")], layers: [layer(1, "custom"), layer(2)].map((l, i) => (i === 0 ? { ...l, polygon: "A" } : l)) });
      const next = base({ polygons: [poly(1, "B")], layers: [layer(1, "custom"), layer(2)].map((l, i) => (i === 0 ? { ...l, polygon: "B" } : l)) });
      expect(diffContent(prev, next)).toEqual([{ label: "Polygon A -> B", before: "A", after: "B" }]);
    });

    it("matches by name when the ids all changed (a preset reload)", () => {
      expect(diffContent(base({ polygons: [poly(1, "A")] }), base({ polygons: [poly(7, "A")] }))).toEqual([]);
      expect(diffContent(base({ polygons: [poly(1, "A")] }), base({ polygons: [poly(7, "A", sq)] }))).toEqual([
        { label: "Polygon A: points changed (3 -> 4)", before: "", after: "" },
      ]);
    });

    it("reports a layer pointing at another polygon", () => {
      const withPoly = (name: string) => base({ polygons: [poly(1, "A"), poly(2, "B")], layers: [{ ...layer(1, "custom"), polygon: name }, layer(2)] });
      expect(diffContent(withPoly("A"), withPoly("B"))).toEqual([{ label: "Layer 1 · polygon", before: "A", after: "B" }]);
    });

    it("switching a layer to custom reports the shape and its polygon", () => {
      const prev = base({ polygons: [poly(1, "A")] });
      const next = base({ polygons: [poly(1, "A")], layers: [{ ...layer(1, "custom"), polygon: "A" }, layer(2)] });
      expect(diffContent(prev, next)).toEqual([
        { label: "Layer 1 · shape", before: "polygon", after: "custom" },
        { label: "Layer 1 · polygon", before: "(none)", after: "A" },
      ]);
    });
  });
});

describe("diffContent path polygons", () => {
  const withPath = (id: number, name: string, path: string): PolygonState => ({ ...poly(id, name), path });
  it("says when a path changed, when a polygon went from points to a path and back", () => {
    const a = withPath(1, "Leaf", "M0 0 H1 V1 Z");
    expect(diffContent(base({ polygons: [a] }), base({ polygons: [withPath(1, "Leaf", "M0 0 H2 V2 Z")] })).map((c) => c.label)).toEqual(["Polygon Leaf: path changed"]);
    expect(diffContent(base({ polygons: [poly(1, "Leaf")] }), base({ polygons: [a] })).map((c) => c.label)).toEqual(["Polygon Leaf: now a path"]);
    expect(diffContent(base({ polygons: [a] }), base({ polygons: [poly(1, "Leaf")] })).map((c) => c.label)).toEqual(["Polygon Leaf: now points"]);
    expect(diffContent(base({ polygons: [a] }), base({ polygons: [{ ...a }] }))).toEqual([]);
  });
});
