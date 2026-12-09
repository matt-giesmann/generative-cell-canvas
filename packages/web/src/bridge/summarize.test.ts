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
