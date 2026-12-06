import { SHIPPED_PRESETS, type Preset } from "@gcc/core";

/** File-name-safe names for the shipped presets, keyed by the preset's exact name. A new shipped preset needs an entry (a test checks). */
const SLUGS: Readonly<Record<string, string>> = {
  "Hexagon rings (square grid)": "hexagon-rings",
  "Honeycomb (flat-top hex grid)": "honeycomb-flat",
  "Honeycomb (pointy-top hex grid)": "honeycomb-pointy",
  "Noise field (with sliders)": "noise-field",
};

export interface ShippedPresetInfo {
  slug: string;
  name: string;
  grid: Preset["grid"];
  layers: number;
  sliders: number;
  preset: Preset;
}

/** The presets that ship with the app, with a slug each, in the app's order. */
export function listShippedPresets(): ShippedPresetInfo[] {
  return SHIPPED_PRESETS.map((preset) => {
    const name = preset.name ?? "";
    const slug = SLUGS[name];
    if (slug === undefined) throw new Error(`No slug for the shipped preset '${name}': add it to SLUGS in shipped.ts`);
    return { slug, name, grid: preset.grid, layers: preset.layers.length, sliders: preset.sliders.length, preset };
  });
}

/** Find a shipped preset by slug or by its full name, ignoring case and surrounding spaces. */
export function findShippedPreset(query: string): ShippedPresetInfo | undefined {
  const wanted = query.trim().toLowerCase();
  if (wanted === "") return undefined;
  return listShippedPresets().find((p) => p.slug === wanted || p.name.toLowerCase() === wanted);
}
