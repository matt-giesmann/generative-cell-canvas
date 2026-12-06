import { exportSize, SHIPPED_PRESETS } from "@gcc/core";
import { describe, expect, it } from "vitest";
import { renderPresetToPng } from "./png";
import { readPngHeader } from "./pngHeader";
import { closeTo, countColors, decodePng, evaluateDirect, hslToRgb, makePreset, pixelAt } from "./testing";

const RED = [255, 0, 0];
const GREEN = hslToRgb(120, 1, 0.25); // the background of makePreset(): about (0, 128, 0)

async function render(preset = makePreset(), options = {}) {
  const r = await renderPresetToPng(preset, { width: 64, ...options });
  if (!r.ok) throw new Error(r.errors.join("; "));
  return r;
}

describe("renderPresetToPng", () => {
  it("refuses a blocked image size before evaluating the scene", async () => {
    // The formula is broken: if the scene were evaluated first this would be an evaluate error, not a limit.
    const preset = makePreset({ layers: [{ shape: "circle", formulas: { size: "nope(" } }] });
    const r = await renderPresetToPng(preset, { width: 20_000 });
    expect(!r.ok && r.kind).toBe("limit");
  });

  it("draws the background and a full-cell circle at the right size", async () => {
    const r = await render();
    expect(r).toMatchObject({ ok: true, format: "png", width: 64, height: 64, warnings: [] });
    const header = readPngHeader(r.data);
    expect(header).toMatchObject({ width: 64, height: 64, bitDepth: 8 });
    const image = await decodePng(r.data);
    expect(closeTo(pixelAt(image, 0, 0), [...GREEN, 255], 2)).toBe(true);
    expect(closeTo(pixelAt(image, 63, 63), [...GREEN, 255], 2)).toBe(true);
    expect(closeTo(pixelAt(image, 32, 32), [...RED, 255], 2)).toBe(true);
  });

  it("parses core's hsl() strings with alpha: a half-transparent fill over a transparent canvas", async () => {
    const preset = makePreset({
      layers: [{ shape: "circle", formulas: { size: "1", fillHue: "0", fillSat: "1", fillLight: "0.5", fillAlpha: "0.5" } }],
    });
    const image = await decodePng((await render(preset, { transparent: true })).data);
    const [r, g, b, a] = pixelAt(image, 32, 32);
    expect(r).toBeGreaterThanOrEqual(250);
    expect(g).toBeLessThanOrEqual(5);
    expect(b).toBeLessThanOrEqual(5);
    expect(a).toBeGreaterThanOrEqual(126);
    expect(a).toBeLessThanOrEqual(130);
    expect(pixelAt(image, 0, 0)[3]).toBe(0);
  });

  it("is opaque everywhere by default and has clear corners when transparent", async () => {
    const opaque = await decodePng((await render()).data);
    expect(pixelAt(opaque, 0, 0)[3]).toBe(255);
    const clear = await decodePng((await render(makePreset(), { transparent: true })).data);
    expect(pixelAt(clear, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(pixelAt(clear, 63, 0)[3]).toBe(0);
    expect(pixelAt(clear, 32, 32)[3]).toBe(255);
    expect(readPngHeader(Buffer.from((await render(makePreset(), { transparent: true })).data))?.colorType).toBe(6);
  });

  it("uses the grid aspect for the height, like exportSize", async () => {
    const preset = SHIPPED_PRESETS[2]; // pointy hex: not square
    const r = await render(preset, { width: 200 });
    const expected = exportSize(evaluateDirect(preset).grid, 200);
    expect(r.width).toBe(200);
    expect(r.height).toBe(expected.height);
    expect(readPngHeader(r.data)).toMatchObject({ width: 200, height: expected.height });
    expect(r.height).not.toBe(200);
  });

  it("renders every shipped preset: background in the corner, many colours inside, clear when transparent", async () => {
    for (const preset of SHIPPED_PRESETS) {
      const bg = hslToRgb(preset.background.hue, preset.background.saturation, preset.background.lightness);
      const image = await decodePng((await render(preset, { width: 120 })).data);
      expect(closeTo(pixelAt(image, 0, 0), [...bg, 255], 3), `${preset.name} corner`).toBe(true);
      expect(countColors(image), `${preset.name} colours`).toBeGreaterThan(20);
      const clear = await decodePng((await render(preset, { width: 120, transparent: true })).data);
      expect(pixelAt(clear, 0, 0)[3], `${preset.name} transparent corner`).toBe(0);
      let drawn = 0;
      for (let i = 3; i < clear.data.length; i += 4) if (clear.data[i] > 0) drawn++;
      expect(drawn, `${preset.name} drawn pixels`).toBeGreaterThan(100);
    }
  });

  it("is deterministic in a process, and the seed override changes noise", async () => {
    const preset = SHIPPED_PRESETS[3];
    const a = await render(preset, { width: 100 });
    const b = await render(preset, { width: 100 });
    const c = await render(preset, { width: 100, seed: 7 });
    const same = await render(preset, { width: 100, seed: preset.seed });
    expect(Buffer.compare(a.data, b.data)).toBe(0);
    expect(Buffer.compare(a.data, same.data)).toBe(0);
    expect(Buffer.compare(a.data, c.data)).not.toBe(0);
  });

  it("refuses a size over the canvas limits before allocating anything", async () => {
    const r = await renderPresetToPng(makePreset(), { width: 20000 });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.kind).toBe("limit");
    expect(r.errors[0]).toContain("no side may be longer than 16384 px");
  });

  it("warns, and still renders, above the safe size", async () => {
    // 4200 x 4200 = 17.6 megapixels: over SAFE_EXPORT_AREA (16.7 M), under the limits.
    const r = await renderPresetToPng(makePreset(), { width: 4200 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.warnings).toHaveLength(1);
    expect(r.warnings[0]).toContain("Large image (17.6 megapixels)");
    expect(readPngHeader(r.data)).toMatchObject({ width: 4200, height: 4200 });
  });

  it("returns evaluation, limit and width problems as failures", async () => {
    const bad = await renderPresetToPng(makePreset({ layers: [{ shape: "circle", formulas: { size: "nope(" } }] }));
    expect(!bad.ok && bad.kind).toBe("evaluate");
    const many = await renderPresetToPng(makePreset({ grid: { kind: "square", cols: 10, rows: 10 } }), { maxCellLayers: 99 });
    expect(!many.ok && many.kind).toBe("limit");
    const width = await renderPresetToPng(makePreset(), { width: 0 });
    expect(!width.ok && width.kind).toBe("invalid");
  });
});
