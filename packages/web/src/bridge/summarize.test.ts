import { describe, expect, it } from "vitest";
import type { Edit } from "@gcc/bridge";
import { summarizeEdits } from "./summarize";

const f = (layer: number, property: string): Edit => ({ op: "setFormula", layer, property, formula: "1" });

describe("summarizeEdits", () => {
  it("counts the edits and names what they touch, layers 1-based like the app", () => {
    expect(summarizeEdits([f(0, "size"), { op: "setSeed", seed: 3 }, { op: "setBackground", hue: 10 }])).toBe("3 edits: layer 1 size, seed, background");
  });

  it("says '1 edit' for one", () => {
    expect(summarizeEdits([{ op: "setSeed", seed: 3 }])).toBe("1 edit: seed");
  });

  it("names each kind of operation", () => {
    expect(
      summarizeEdits([{ op: "setShape", layer: 1, shape: "circle" }, { op: "addLayer" }, { op: "removeLayer", layer: 2 }, { op: "moveLayer", layer: 0, to: 1 }])
    ).toBe("4 edits: layer 2 shape, add layer, remove layer 3, move layer 1");
    expect(
      summarizeEdits([{ op: "addSlider", name: "k" }, { op: "setSlider", name: "k", value: 1 }, { op: "removeSlider", name: "j" }, { op: "setGrid", cols: 3 }])
    ).toBe("4 edits: add slider k, slider k, remove slider j, grid");
  });

  it("names hiding and showing a layer 1-based", () => {
    expect(summarizeEdits([{ op: "setLayerHidden", layer: 1, hidden: true }])).toBe("1 edit: hid layer 2");
    expect(summarizeEdits([{ op: "setLayerHidden", layer: 0, hidden: false }])).toBe("1 edit: showed layer 1");
  });

  it("names the polygon operations and a layer set to a polygon", () => {
    const tri: [number, number][] = [[0, 0], [1, 0], [0, 1]];
    expect(summarizeEdits([{ op: "addPolygon", name: "Star", points: tri }])).toBe("1 edit: added polygon Star");
    expect(summarizeEdits([{ op: "setPolygon", name: "Star", points: tri }])).toBe("1 edit: edited polygon Star");
    expect(summarizeEdits([{ op: "setPolygon", name: "Star", fillRule: "evenodd" }])).toBe("1 edit: edited polygon Star");
    expect(summarizeEdits([{ op: "setPolygon", name: "a", newName: " b " }])).toBe("1 edit: renamed polygon a to b");
    expect(summarizeEdits([{ op: "setPolygon", name: "a", newName: "b", points: tri }])).toBe("1 edit: edited polygon a");
    expect(summarizeEdits([{ op: "removePolygon", name: "Star" }])).toBe("1 edit: removed polygon Star");
    expect(summarizeEdits([{ op: "setShape", layer: 1, shape: "custom", polygon: "Star" }])).toBe("1 edit: set layer 2 to polygon Star");
    expect(summarizeEdits([{ op: "setShape", layer: 1, shape: "circle" }])).toBe("1 edit: layer 2 shape");
  });

  it("names the equation operations", () => {
    expect(summarizeEdits([{ op: "addEquation", name: "n", formula: "1" }])).toBe("1 edit: added equation n");
    expect(summarizeEdits([{ op: "setEquation", name: "n", formula: "2" }])).toBe("1 edit: changed equation n");
    expect(summarizeEdits([{ op: "setEquation", name: "n", newName: "wave" }])).toBe("1 edit: renamed equation n to wave");
    expect(summarizeEdits([{ op: "setEquation", name: "n", newName: "n", formula: "2" }])).toBe("1 edit: changed equation n");
    expect(summarizeEdits([{ op: "removeEquation", name: "n" }])).toBe("1 edit: removed equation n");
  });

  it("says what a rename did, layers 1-based", () => {
    expect(summarizeEdits([{ op: "setLayerName", layer: 1, name: "Eyes" }])).toBe("1 edit: renamed layer 2 to Eyes");
    expect(summarizeEdits([{ op: "setLayerName", layer: 1, name: "" }])).toBe("1 edit: cleared the name of layer 2");
    expect(summarizeEdits([{ op: "setLayerName", layer: 1, name: "  " }])).toBe("1 edit: cleared the name of layer 2");
    expect(summarizeEdits([{ op: "setLayerName", layer: 0, name: " Eyes " }, { op: "addLayer", name: "x" }])).toBe("2 edits: renamed layer 1 to Eyes, add layer");
  });

  it("shortens a long layer name like other names", () => {
    expect(summarizeEdits([{ op: "setLayerName", layer: 0, name: "n".repeat(40) }])).toBe(`1 edit: renamed layer 1 to ${"n".repeat(17)}...`);
  });

  it("lists a repeated target once but still counts every edit", () => {
    expect(summarizeEdits([f(0, "size"), f(0, "size"), { op: "setSeed", seed: 1 }, { op: "setSeed", seed: 2 }])).toBe("4 edits: layer 1 size, seed");
  });

  it("is capped at 80 characters with an ellipsis", () => {
    const edits = Array.from({ length: 30 }, (_, i) => f(i, "rotation"));
    const s = summarizeEdits(edits);
    expect(s.length).toBeLessThanOrEqual(80);
    expect(s.startsWith("30 edits: layer 1 rotation, layer 2 rotation")).toBe(true);
    expect(s.endsWith("...")).toBe(true);
  });

  it("does not echo formula text or slider names beyond 20 characters (the line is a label, not a log)", () => {
    const s = summarizeEdits([{ op: "setFormula", layer: 0, property: "size", formula: "SECRET_FORMULA" }, { op: "addSlider", name: "n".repeat(60) }]);
    expect(s).not.toContain("SECRET_FORMULA");
    expect(s.length).toBeLessThanOrEqual(80);
  });
});

describe("summarizeEdits with paths", () => {
  it("names a polygon given as a path like one given as points", () => {
    expect(summarizeEdits([{ op: "addPolygon", name: "Leaf", path: "M0 0 H1 V1 Z" }])).toBe("1 edit: added polygon Leaf");
    expect(summarizeEdits([{ op: "setPolygon", name: "a", newName: "b", path: "M0 0 H1 V1 Z" }])).toBe("1 edit: edited polygon a");
    expect(summarizeEdits([{ op: "setPolygon", name: "a", path: "M0 0 H1 V1 Z" }])).toBe("1 edit: edited polygon a");
  });
});
