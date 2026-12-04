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

/** Value text for the fingerprint: 6 decimals, with every zero (including -0 and -1e-9) written as 0.000000. */
export function fixed6(value: number): string {
  const text = value.toFixed(6);
  return text === "-0.000000" ? "0.000000" : text;
}

function fnv(text: string, h: number): number {
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return h;
}

/**
 * FNV-1a (32 bit) per layer over `property=value;` text for every record's property values, preceded by the
 * record's cell (cx, cy, and col, row, q, s where present). The preset's background is hashed into a separate
 * `bg` part, so grid orientation, cell placement and background changes are all noticed.
 */
function fingerprint(p: Preset): string {
  const { scene } = evaluate(p);
  const layers = scene.layers.map((layer) => {
    let h = 0x811c9dc5;
    for (const record of layer.records) {
      const cell = record.cell;
      const parts: [string, number | undefined][] = [
        ["cx", cell.cx], ["cy", cell.cy], ["col", cell.col], ["row", cell.row], ["q", cell.q], ["s", cell.s],
      ];
      for (const [name, value] of parts) if (value !== undefined) h = fnv(`${name}=${fixed6(value)};`, h);
      for (const [property, value] of Object.entries(record.values)) h = fnv(`${property}=${fixed6(value)};`, h);
    }
    return `${layer.shape} x${layer.records.length} ${(h >>> 0).toString(16).padStart(8, "0")}`;
  });
  const { hue, saturation, lightness } = p.background;
  const bg = (fnv(`bg=${fixed6(hue)},${fixed6(saturation)},${fixed6(lightness)};`, 0x811c9dc5) >>> 0).toString(16).padStart(8, "0");
  return `${p.name}: ${p.grid.kind} ${p.grid.cols}x${p.grid.rows} seed ${p.seed} bg ${bg} | ${layers.join(" | ")}`;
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

  it("fixed6 folds every negative zero into 0.000000", () => {
    expect(fixed6(-0)).toBe("0.000000");
    expect(fixed6(-1e-9)).toBe("0.000000");
    expect(fixed6(1e-9)).toBe("0.000000");
    expect(fixed6(-0.5)).toBe("-0.500000");
  });

  it("fingerprints change when a formula, the background hue or the grid kind changes", () => {
    const base = SHIPPED_PRESETS[1]!;
    const seen = new Set([fingerprint(base)]);
    const formula = { ...base, layers: [{ ...base.layers[0]!, formulas: { ...base.layers[0]!.formulas, size: "0.93" } }, base.layers[1]!] };
    const bg = { ...base, background: { ...base.background, hue: base.background.hue + 1 } };
    const kind = { ...base, grid: { ...base.grid, kind: "hex-pointy" as const } };
    for (const variant of [formula, bg, kind]) seen.add(fingerprint(variant));
    expect(seen.size).toBe(4);
    expect(fingerprint(base)).toBe(fingerprint(base));
  });

  it("produces the same cell records as when the presets were recorded (fingerprints)", () => {
    expect(SHIPPED_PRESETS.map(fingerprint)).toMatchInlineSnapshot(`
      [
        "Hexagon rings (square grid): square 20x20 seed 1 bg 9e81c0cb | polygon x400 7cf012b4 | polygon x400 19834015",
        "Honeycomb (flat-top hex grid): hex-flat 16x14 seed 1 bg 585d6457 | polygon x224 68dc60ed | circle x224 aa6dc25a",
        "Honeycomb (pointy-top hex grid): hex-pointy 16x14 seed 1 bg 585d6457 | polygon x224 f5d42a6c | circle x224 653b70a9",
        "Noise field (with sliders): square 24x24 seed 1 bg 876f9d6d | circle x576 302c3c5e",
      ]
    `);
  });
});
