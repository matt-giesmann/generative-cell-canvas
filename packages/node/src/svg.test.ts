import { renderSceneToSvg, SHIPPED_PRESETS } from "@gcc/core";
import { describe, expect, it } from "vitest";
import { checkRenderWidth, DEFAULT_RENDER_WIDTH } from "./renderTypes";
import { renderPresetToSvg } from "./svg";
import { evaluateDirect, makePreset } from "./testing";

const text = (data: Uint8Array) => Buffer.from(data).toString("utf8");

describe("renderPresetToSvg", () => {
  it("matches renderSceneToSvg called directly, for every shipped preset", () => {
    for (const preset of SHIPPED_PRESETS) {
      const { grid, scene } = evaluateDirect(preset);
      const expected = renderSceneToSvg(grid, scene, { width: 500, transparent: false, title: preset.name });
      const r = renderPresetToSvg(preset, { width: 500 });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(text(r.data)).toBe(expected);
      expect(r.format).toBe("svg");
      expect(r.warnings).toEqual([]);
    }
  });

  it("reports the nominal size like exportSize does (hex grids are not square)", () => {
    const r = renderPresetToSvg(SHIPPED_PRESETS[2], { width: 800 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.width).toBe(800);
    expect(r.height).not.toBe(800);
    expect(text(r.data)).toContain(`viewBox="0 0 800 ${r.height}"`);
  });

  it("defaults to 1080 pixels wide", () => {
    const r = renderPresetToSvg(makePreset());
    expect(r.ok && r.width).toBe(DEFAULT_RENDER_WIDTH);
    expect(DEFAULT_RENDER_WIDTH).toBe(1080);
  });

  it("omits the background rectangle when transparent", () => {
    const opaque = renderPresetToSvg(makePreset());
    const clear = renderPresetToSvg(makePreset(), { transparent: true });
    expect(opaque.ok && text(opaque.data)).toContain("<rect");
    expect(clear.ok && text(clear.data)).not.toContain("<rect");
  });

  it("applies the seed override, and is deterministic", () => {
    const preset = SHIPPED_PRESETS[3];
    const a = renderPresetToSvg(preset, { width: 300 });
    const b = renderPresetToSvg(preset, { width: 300 });
    const c = renderPresetToSvg(preset, { width: 300, seed: 99 });
    expect(a.ok && b.ok && c.ok).toBe(true);
    if (!(a.ok && b.ok && c.ok)) return;
    expect(Buffer.compare(a.data, b.data)).toBe(0);
    expect(Buffer.compare(a.data, c.data)).not.toBe(0);
    const { grid, scene } = evaluateDirect(preset, 99);
    expect(text(c.data)).toBe(renderSceneToSvg(grid, scene, { width: 300, title: preset.name }));
  });

  it("returns evaluation errors and limit errors as failures", () => {
    const bad = renderPresetToSvg(makePreset({ layers: [{ shape: "circle", formulas: { size: "nope(" } }] }));
    expect(!bad.ok && bad.kind).toBe("evaluate");
    const big = renderPresetToSvg(makePreset({ grid: { kind: "square", cols: 10, rows: 10 } }), { maxCellLayers: 50 });
    expect(!big.ok && big.kind).toBe("limit");
  });

  it("rejects a bad width without evaluating", () => {
    for (const width of [0, -5, 1.5, NaN, 100001]) {
      const r = renderPresetToSvg(makePreset(), { width });
      expect(r.ok).toBe(false);
      if (!r.ok) expect(r.kind).toBe("invalid");
    }
  });
});

describe("checkRenderWidth", () => {
  it("accepts whole numbers from 1 to 100000", () => {
    expect(checkRenderWidth(1)).toBeNull();
    expect(checkRenderWidth(100000)).toBeNull();
    expect(checkRenderWidth(1080)).toBeNull();
    expect(checkRenderWidth(0)?.errors[0]).toBe("width must be a whole number from 1 to 100000 (got 0)");
  });
});
