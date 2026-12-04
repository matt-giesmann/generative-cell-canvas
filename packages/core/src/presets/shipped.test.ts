import { describe, expect, it } from "vitest";
import { createHexGrid } from "../grid/hex";
import { createSquareGrid } from "../grid/square";
import type { Grid } from "../grid/types";
import { parsePreset, serializePreset, type Preset } from "../preset/schema";
import { evaluateScene } from "../scene";
import { SHIPPED_PRESETS } from "./shipped";

function gridOf(p: Preset): Grid {
  const { kind, cols, rows } = p.grid;
  return kind === "square" ? createSquareGrid(cols, rows) : createHexGrid(cols, rows, kind === "hex-pointy" ? "pointy" : "flat");
}

function evaluate(p: Preset) {
  const nonFinite: string[] = [];
  const scene = evaluateScene(
    gridOf(p),
    { background: p.background, layers: p.layers },
    {
      seed: p.seed,
      sliders: Object.fromEntries(p.sliders.map((s) => [s.name, s.value])),
      onNonFinite: (layer, property) => nonFinite.push(`layer ${layer + 1} ${property}`),
    },
  );
  return { scene, nonFinite };
}

/** FNV-1a over `property=value;` text with values rounded to 6 decimals (and -0 folded into 0). */
function fingerprint(p: Preset): string {
  const { scene } = evaluate(p);
  const layers = scene.layers.map((layer) => {
    let h = 0x811c9dc5;
    for (const record of layer.records) {
      for (const [property, value] of Object.entries(record.values)) {
        for (const ch of `${property}=${(value + 0).toFixed(6)};`) {
          h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
        }
      }
    }
    return `${layer.shape} x${layer.records.length} ${(h >>> 0).toString(16).padStart(8, "0")}`;
  });
  return `${p.name}: ${p.grid.kind} ${p.grid.cols}x${p.grid.rows} seed ${p.seed} | ${layers.join(" | ")}`;
}

describe("SHIPPED_PRESETS", () => {
  it("has the expected presets, each with a unique non-empty name", () => {
    const names = SHIPPED_PRESETS.map((p) => p.name);
    expect(names).toEqual([
      "Hexagon rings (square grid)",
      "Honeycomb (flat-top hex grid)",
      "Honeycomb (pointy-top hex grid)",
      "Noise field (with sliders)",
    ]);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(SHIPPED_PRESETS.map((p) => [p.name, p] as const))("%s passes the schema unchanged and round-trips", (_name, preset) => {
    const parsed = parsePreset(preset);
    expect(parsed).toEqual({ ok: true, preset });
    expect(parsePreset(JSON.parse(serializePreset(preset)))).toEqual({ ok: true, preset });
  });

  it.each(SHIPPED_PRESETS.map((p) => [p.name, p] as const))("%s evaluates with no errors and no non-finite fallbacks", (_name, preset) => {
    expect(evaluate(preset).nonFinite).toEqual([]);
  });

  it("produces the same cell records as when the presets were recorded (fingerprints)", () => {
    expect(SHIPPED_PRESETS.map(fingerprint)).toMatchInlineSnapshot(`
      [
        "Hexagon rings (square grid): square 20x20 seed 1 | polygon x400 8961ed40 | polygon x400 0834571d",
        "Honeycomb (flat-top hex grid): hex-flat 16x14 seed 1 | polygon x224 ca5f7006 | circle x224 7469f653",
        "Honeycomb (pointy-top hex grid): hex-pointy 16x14 seed 1 | polygon x224 a1253871 | circle x224 cede1ab2",
        "Noise field (with sliders): square 24x24 seed 1 | circle x576 3c2cd836",
      ]
    `);
  });
});
