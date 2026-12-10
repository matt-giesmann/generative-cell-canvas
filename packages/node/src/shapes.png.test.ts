import { describe, expect, it } from "vitest";
import { renderPresetToPng } from "./png";
import { decodePng, makePreset, pixelAt, type DecodedImage } from "./testing";

// 64 x 64 px, one cell, transparent background: alpha 255 where the shape is drawn, 0 elsewhere. Center (32, 32).
async function image(shape: string, formulas: Record<string, string>): Promise<DecodedImage> {
  const preset = makePreset({ layers: [{ shape, formulas: { fillHue: "0", fillSat: "1", fillLight: "0.5", ...formulas } }] });
  const r = await renderPresetToPng(preset, { width: 64, transparent: true });
  if (!r.ok) throw new Error(r.errors.join("; "));
  return decodePng(r.data);
}
const on = (img: DecodedImage, x: number, y: number) => pixelAt(img, x, y)[3] === 255;
const off = (img: DecodedImage, x: number, y: number) => pixelAt(img, x, y)[3] === 0;

describe("canvas pixels of the parametric shapes", () => {
  it("oval: the longer side is the size, the shorter follows aspect", async () => {
    const img = await image("oval", { aspect: "2" });
    expect(on(img, 32, 32) && on(img, 3, 32) && on(img, 60, 32) && on(img, 32, 20) && on(img, 32, 44)).toBe(true);
    expect(off(img, 32, 8) && off(img, 32, 56) && off(img, 3, 3)).toBe(true);
    const tall = await image("oval", { aspect: "0.5" });
    expect(on(tall, 32, 3) && on(tall, 32, 60) && off(tall, 8, 32) && off(tall, 56, 32)).toBe(true);
  });

  it("roundrect: rounded corners at the default, square at corner 0, a circle at corner 1", async () => {
    const round = await image("roundrect", {});
    expect(on(round, 32, 32) && on(round, 4, 32) && on(round, 32, 4) && off(round, 1, 1) && off(round, 62, 62)).toBe(true);
    const square = await image("roundrect", { corner: "0" });
    expect(on(square, 1, 1) && on(square, 62, 62) && on(square, 1, 62)).toBe(true);
    const circle = await image("roundrect", { corner: "1" });
    expect(on(circle, 32, 32) && off(circle, 6, 6) && off(circle, 58, 6)).toBe(true);
  });

  it("star: tips reach the circumscribed circle and the notches between them stay empty", async () => {
    const img = await image("star", { sides: "5", innerRatio: "0.4" });
    expect(on(img, 32, 32) && on(img, 58, 32)).toBe(true); // first tip points right; 26 px out on a 32 px radius
    // At 36 degrees (between two tips) the star only reaches 0.4 * 32 = 12.8 px: 22 px out is outside.
    const x = Math.round(32 + 22 * Math.cos(Math.PI / 5));
    const y = Math.round(32 + 22 * Math.sin(Math.PI / 5));
    expect(off(img, x, y)).toBe(true);
    expect(off(img, 1, 1)).toBe(true);
  });

  it("ring: the hole is transparent and the band is filled", async () => {
    const img = await image("ring", { innerRatio: "0.5" });
    expect(off(img, 32, 32) && off(img, 40, 32) && off(img, 32, 24)).toBe(true); // inside the hole (radius 16)
    expect(on(img, 32 + 24, 32) && on(img, 32, 32 - 24) && on(img, 32 - 28, 32)).toBe(true); // band 16..32
    expect(off(img, 2, 2)).toBe(true);
  });

  it("strokeAlign puts the stroke inside, around, or outside the outline", async () => {
    // fillAlpha 0, size 0.5 (outline at 16 px from the center), strokeWidth 0.1 (a 6.4 px band).
    const base = { fillAlpha: "0", strokeWidth: "0.1", strokeAlpha: "1", size: "0.5", innerRatio: "0.5", sides: "4" };
    for (const shape of ["oval", "roundrect", "ring"]) {
      const inward = await image(shape, { ...base, strokeAlign: "0" });
      const outward = await image(shape, { ...base, strokeAlign: "1" });
      // Along +x the outline is at x = 32 + 16.
      expect(on(inward, 32 + 14, 32), `${shape} inward just inside`).toBe(true);
      expect(off(inward, 32 + 19, 32), `${shape} inward just outside`).toBe(true);
      expect(on(outward, 32 + 19, 32), `${shape} outward just outside`).toBe(true);
      expect(off(outward, 32 + 13, 32), `${shape} outward just inside`).toBe(true);
    }
  });

  it("strokeAlign on a star moves its edges, not just its tips", async () => {
    const base = { fillAlpha: "0", strokeWidth: "0.1", strokeAlpha: "1", size: "0.5", innerRatio: "0.5", sides: "4" };
    // Edge from the tip (16, 0) to the inner vertex (5.66, 5.66): midpoint (10.83, 2.83), outward normal (0.48, 0.877).
    const at = (offset: number) => [Math.floor(32 + 10.83 + 0.48 * offset), Math.floor(32 + 2.83 + 0.877 * offset)] as const;
    const inward = await image("star", { ...base, strokeAlign: "0" });
    const outward = await image("star", { ...base, strokeAlign: "1" });
    const [ix, iy] = at(-3.2);
    const [ox, oy] = at(3.2);
    expect(on(inward, ix, iy) && off(inward, ox, oy)).toBe(true);
    expect(on(outward, ox, oy) && off(outward, ix, iy)).toBe(true);
  });
});

describe("canvas pixels of custom polygons", () => {
  // A pentagram drawn as one self-crossing outline: nonzero fills the middle pentagon, evenodd leaves it empty.
  const STAR: [number, number][] = [0, 2, 4, 1, 3].map((k) => [Math.sin((2 * Math.PI * k) / 5), -Math.cos((2 * Math.PI * k) / 5)]);
  async function custom(fillRule: "nonzero" | "evenodd" | undefined, formulas: Record<string, string> = {}): Promise<DecodedImage> {
    const preset = makePreset({
      polygons: [{ name: "Star", points: STAR, ...(fillRule ? { fillRule } : {}) }],
      layers: [{ shape: "custom", polygon: "Star", formulas: { fillHue: "0", fillSat: "1", fillLight: "0.5", ...formulas } }],
    });
    const r = await renderPresetToPng(preset, { width: 64, transparent: true });
    if (!r.ok) throw new Error(r.errors.join("; "));
    return decodePng(r.data);
  }

  it("fills the overlap with nonzero (the default) and leaves it empty with evenodd", async () => {
    for (const rule of [undefined, "nonzero"] as const) {
      const img = await custom(rule);
      expect(on(img, 32, 32)).toBe(true); // the middle pentagon
      expect(on(img, 32, 6)).toBe(true); // near the top tip (radius 32)
      expect(off(img, 2, 2)).toBe(true);
    }
    const eo = await custom("evenodd");
    expect(off(eo, 32, 32)).toBe(true);
    expect(on(eo, 32, 6)).toBe(true);
  });

  it("puts the farthest point on the circumscribed radius and honours rotation", async () => {
    const img = await custom(undefined, { size: "1" });
    expect(on(img, 32, 8) && off(img, 3, 3)).toBe(true); // the top tip is 32 px from the centre, at the image edge
    const turned = await custom(undefined, { rotation: "pi" });
    expect(on(turned, 32, 56) && off(turned, 32, 8)).toBe(true); // tip now at the bottom; at the top only the notch between two tips
  });

  it("strokeAlign moves the outline: an outward stroke covers pixels just outside the tip", async () => {
    const base = { fillAlpha: "0", strokeWidth: "0.1", strokeAlpha: "1", size: "0.5" };
    const inward = await custom(undefined, { ...base, strokeAlign: "0" });
    const outward = await custom(undefined, { ...base, strokeAlign: "1" });
    // The top tip is at y = 32 - 16 = 16; a 6.4 px band lies below it inward and above it outward (the miter at the tip is sharp; the outward one also covers the middle, as the offset of a self-crossing outline does).
    expect(on(inward, 32, 20) && off(inward, 32, 12)).toBe(true);
    expect(on(outward, 32, 12)).toBe(true);
  });

  it("a scene naming an unknown polygon fails with the layer number, in buildFrame and in the PNG", async () => {
    const preset = makePreset({ layers: [{ shape: "circle", formulas: {} }, { shape: "custom", polygon: "Nope", formulas: {} }] });
    const r = await renderPresetToPng(preset, { width: 64 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join(" ")).toMatch(/layer 2: unknown polygon 'Nope'/i);
  });
});
