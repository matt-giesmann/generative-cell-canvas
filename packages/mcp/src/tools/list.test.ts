import { listShippedPresets, parsePresetText } from "@gcc/node";
import { describe, expect, it } from "vitest";
import { handleListShipped } from "./list";

describe("handleListShipped", () => {
  it("lists every shipped preset with slug, name, grid, layers and sliders, and no JSON by default", () => {
    const r = handleListShipped({});
    const s = r.structuredContent as { presets: Array<Record<string, unknown>> };
    expect(s.presets.map((p) => p.slug)).toEqual(listShippedPresets().map((p) => p.slug));
    expect(s.presets[0]).toMatchObject({ slug: "hexagon-rings", name: "Hexagon rings (square grid)", layers: expect.any(Number), sliders: expect.any(Number) });
    expect(s.presets[0]).not.toHaveProperty("json");
    expect(r.isError).toBeUndefined();
    const text = (r.content[0] as { text: string }).text;
    for (const p of listShippedPresets()) expect(text).toContain(p.slug);
  });

  it("includes complete, valid preset JSON on request", () => {
    const r = handleListShipped({ include_json: true });
    const s = r.structuredContent as { presets: Array<{ slug: string; json: string }> };
    expect(s.presets).toHaveLength(listShippedPresets().length);
    for (const p of s.presets) {
      expect(parsePresetText(p.json).ok, p.slug).toBe(true);
    }
    expect((r.content[0] as { text: string }).text).toContain('"version"');
  });
});
