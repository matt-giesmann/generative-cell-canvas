import { SHIPPED_PRESETS } from "@gcc/core";
import { describe, expect, it } from "vitest";
import { findShippedPreset, listShippedPresets } from "./shipped";

describe("listShippedPresets", () => {
  it("lists every shipped preset with a unique, file-name-safe slug", () => {
    const list = listShippedPresets();
    expect(list).toHaveLength(SHIPPED_PRESETS.length);
    const slugs = list.map((p) => p.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(slugs).toEqual(["hexagon-rings", "honeycomb-flat", "honeycomb-pointy", "noise-field"]);
  });

  it("describes each preset", () => {
    const flat = listShippedPresets().find((p) => p.slug === "honeycomb-flat");
    expect(flat).toMatchObject({
      name: "Honeycomb (flat-top hex grid)",
      grid: { kind: "hex-flat", cols: 16, rows: 14 },
      layers: 2,
      sliders: 0,
    });
    expect(flat?.preset).toBe(SHIPPED_PRESETS[1]);
  });
});

describe("findShippedPreset", () => {
  it("finds by slug, by full name and ignores case and surrounding spaces", () => {
    expect(findShippedPreset("honeycomb-flat")?.preset).toBe(SHIPPED_PRESETS[1]);
    expect(findShippedPreset("  Honeycomb-Flat ")?.slug).toBe("honeycomb-flat");
    expect(findShippedPreset("noise field (with sliders)")?.slug).toBe("noise-field");
  });

  it("returns undefined for an unknown name", () => {
    expect(findShippedPreset("honeycomb")).toBeUndefined();
    expect(findShippedPreset("")).toBeUndefined();
  });
});
