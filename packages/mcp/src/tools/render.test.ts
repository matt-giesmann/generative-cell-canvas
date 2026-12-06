import { exportSize, renderSceneToSvg, serializePreset } from "@gcc/core";
import { createPresetGrid, findShippedPreset, readPngHeader } from "@gcc/node";
import { closeTo, decodePng, evaluateDirect, hslToRgb, makePreset, pixelAt } from "@gcc/node/testing";
import { describe, expect, it } from "vitest";
import { MCP_DEFAULT_WIDTH, MCP_MAX_CELL_LAYERS, MCP_MAX_PIXELS, MCP_MAX_SVG_CELL_LAYERS, MCP_MAX_WIDTH } from "../limits";
import type { ImageBlock, TextBlock } from "../results";
import { handleRender } from "./render";

const asObject = (p: ReturnType<typeof makePreset>) => JSON.parse(serializePreset(p)) as Record<string, unknown>;
const texts = (r: { content: Array<{ type: string; text?: string }> }) => r.content.filter((c) => c.type === "text").map((c) => c.text as string);

describe("handleRender", () => {
  it("returns the PNG as an image block, then a text summary, and structured content", async () => {
    const r = await handleRender({ preset: asObject(makePreset({ name: "Dot" })), width: 64 });
    expect(r.isError).toBeUndefined();
    expect(r.content).toHaveLength(2);
    const image = r.content[0] as ImageBlock;
    expect(image.type).toBe("image");
    expect(image.mimeType).toBe("image/png");
    const bytes = Buffer.from(image.data, "base64");
    expect(readPngHeader(bytes)).toMatchObject({ width: 64, height: 64, bitDepth: 8 });
    const summary = (r.content[1] as TextBlock).text;
    expect(summary).toContain('"Dot"');
    expect(summary).toContain("64 x 64");
    expect(r.structuredContent).toMatchObject({ name: "Dot", width: 64, height: 64, bytes: bytes.byteLength, seed: 1, transparent: false, svgIncluded: false, warnings: [] });
    expect(JSON.stringify(r.structuredContent)).not.toContain(image.data.slice(0, 40)); // no base64 duplicate in structured content
  });

  it("draws what the preset says (background and cell colours)", async () => {
    const r = await handleRender({ preset: asObject(makePreset()), width: 40 });
    const image = await decodePng(Buffer.from((r.content[0] as ImageBlock).data, "base64"));
    const bg = hslToRgb(120, 1, 0.25);
    expect(closeTo(pixelAt(image, 0, 0), [...bg, 255], 3)).toBe(true);
    expect(closeTo(pixelAt(image, 20, 20), [255, 0, 0, 255], 2)).toBe(true);
  });

  it("renders a shipped preset by slug and by name with the same bytes", async () => {
    const a = await handleRender({ shipped: "noise-field", width: 96 });
    const b = await handleRender({ shipped: "Noise field (with sliders)", width: 96 });
    expect((a.content[0] as ImageBlock).data).toBe((b.content[0] as ImageBlock).data);
  });

  it("uses the default width when none is given", async () => {
    const r = await handleRender({ shipped: "hexagon-rings" });
    const { grid } = evaluateDirect(findShippedPreset("hexagon-rings")!.preset);
    expect(readPngHeader(Buffer.from((r.content[0] as ImageBlock).data, "base64"))!.width).toBe(exportSize(grid, MCP_DEFAULT_WIDTH).width);
  });

  it("honours transparent and seed", async () => {
    const opaque = await handleRender({ shipped: "honeycomb-pointy", width: 120 });
    const clear = await handleRender({ shipped: "honeycomb-pointy", width: 120, transparent: true });
    const corner = async (r: typeof opaque) => pixelAt(await decodePng(Buffer.from((r.content[0] as ImageBlock).data, "base64")), 0, 0);
    expect((await corner(opaque))[3]).toBe(255);
    expect((await corner(clear))[3]).toBe(0);
    expect(clear.structuredContent).toMatchObject({ transparent: true });

    const s1 = await handleRender({ shipped: "noise-field", width: 96, seed: 1 });
    const s2 = await handleRender({ shipped: "noise-field", width: 96, seed: 2 });
    const s1again = await handleRender({ shipped: "noise-field", width: 96, seed: 1 });
    expect((s1.content[0] as ImageBlock).data).not.toBe((s2.content[0] as ImageBlock).data);
    expect((s1.content[0] as ImageBlock).data).toBe((s1again.content[0] as ImageBlock).data);
    expect(s2.structuredContent).toMatchObject({ seed: 2 });
  });

  it("adds the SVG as a third text block, equal to core's writer, only when asked", async () => {
    const preset = makePreset({ name: "Dot" });
    const r = await handleRender({ preset: asObject(preset), width: 64, svg: true });
    expect(r.content).toHaveLength(3);
    const { grid, scene } = evaluateDirect(preset);
    expect((r.content[2] as TextBlock).text).toBe(renderSceneToSvg(grid, scene, { width: 64, transparent: false, title: "Dot" }));
    expect(r.structuredContent).toMatchObject({ svgIncluded: true });
    expect((await handleRender({ preset: asObject(preset), width: 64 })).content).toHaveLength(2);
  });

  it("keeps the PNG and reports a warning when only the SVG is over its limit", async () => {
    const cols = 100;
    const rows = Math.floor(MCP_MAX_SVG_CELL_LAYERS / cols) + 1; // just over the SVG limit, far under the PNG limit
    const r = await handleRender({ preset: asObject(makePreset({ grid: { kind: "square", cols, rows } })), width: 100, svg: true });
    expect(r.isError).toBeUndefined();
    expect(r.content[0].type).toBe("image");
    expect(r.content).toHaveLength(2);
    const s = r.structuredContent as { svgIncluded: boolean; warnings: string[] };
    expect(s.svgIncluded).toBe(false);
    expect(s.warnings.join("\n")).toContain("SVG was not included");
    expect(texts(r).join("\n")).toContain("SVG was not included");
  });

  it("refuses a width over the limit, or not a whole number, as an error result", async () => {
    for (const width of [MCP_MAX_WIDTH + 1, 0, 1.5, -3, Number.NaN]) {
      const r = await handleRender({ shipped: "noise-field", width });
      expect(r.isError, String(width)).toBe(true);
      expect(texts(r)[0]).toContain(String(MCP_MAX_WIDTH));
    }
    expect((await handleRender({ shipped: "noise-field", width: MCP_MAX_WIDTH, seed: 1.5 })).isError).toBe(true);
  });

  it("refuses an image with too many pixels even when the width is allowed (a tall grid)", async () => {
    const preset = makePreset({ grid: { kind: "square", cols: 1, rows: 60 } });
    const size = exportSize(createPresetGrid(preset.grid), MCP_MAX_WIDTH);
    expect(size.width * size.height).toBeGreaterThan(MCP_MAX_PIXELS); // the premise of the test
    const r = await handleRender({ preset: asObject(preset), width: MCP_MAX_WIDTH });
    expect(r.isError).toBe(true);
    expect(texts(r)[0]).toContain("3,000,000");
  });

  it("refuses too much work before rendering, naming the limit", async () => {
    const rows = Math.ceil(MCP_MAX_CELL_LAYERS / 100) + 1;
    const r = await handleRender({ preset: asObject(makePreset({ grid: { kind: "square", cols: 100, rows } })), width: 100 });
    expect(r.isError).toBe(true);
    expect(texts(r)[0]).toContain("Too much work");
    expect(texts(r)[0]).toContain("250,000");
  });

  it("refuses a PNG over the byte limit with advice (noisy preset)", async () => {
    // Measured in Task 11: a 100 x 100 grid of noisy circles at the maximum width encodes to about 2.5 MB, over the 2,000,000 byte limit.
    const noisy = makePreset({
      grid: { kind: "square", cols: 100, rows: 100 },
      layers: [{ shape: "circle", formulas: { size: "0.9", fillHue: "noise(x * 7.3, y * 5.1) * 360", fillSat: "1", fillLight: "0.3 + 0.4 * noise(y * 3.7, x * 2.9)", rotation: "noise(x, y) * 6" } }],
    });
    const r = await handleRender({ preset: asObject(noisy), width: MCP_MAX_WIDTH });
    expect(r.isError).toBe(true);
    expect(texts(r)[0]).toContain("2,000,000");
    expect(texts(r)[0]).toMatch(/width/);
    // The same preset at the default width is under the limit and is returned.
    const ok = await handleRender({ preset: asObject(noisy) });
    expect(ok.isError).toBeUndefined();
  });

  it("renders every shipped preset at the maximum width (the pixel limit must not refuse what we ship)", async () => {
    for (const slug of ["hexagon-rings", "honeycomb-flat", "honeycomb-pointy", "noise-field"]) {
      const r = await handleRender({ shipped: slug, width: MCP_MAX_WIDTH });
      expect(r.isError, slug).toBeUndefined();
    }
  });

  it("maps library failures to isError results with the library's sentences", async () => {
    const bad = await handleRender({ preset: { version: 1, grid: { kind: "square", cols: 0, rows: 1 } } });
    expect(bad.isError).toBe(true);
    expect(texts(bad).join("\n")).toContain("grid.cols");
    expect(texts(bad).join("\n")).toContain("list_shipped_presets");

    const formula = await handleRender({ preset: asObject(makePreset({ layers: [{ shape: "circle", formulas: { size: "zzz" } }] })), width: 32 });
    expect(formula.isError).toBe(true);
    expect(texts(formula)[0]).toContain("layer 1, size: Unknown variable 'zzz'");
    expect(texts(formula)[0]).toContain("get_formula_reference");

    expect((await handleRender({})).isError).toBe(true);
    expect((await handleRender({ shipped: "nope" })).isError).toBe(true);
  });

  it("reports non-finite values as warnings and still renders", async () => {
    const r = await handleRender({ preset: asObject(makePreset({ layers: [{ shape: "circle", formulas: { size: "1 / 0" } }] })), width: 32 });
    expect(r.isError).toBeUndefined();
    expect((r.structuredContent as { warnings: string[] }).warnings.length).toBeGreaterThan(0);
    expect(texts(r)[0]).toContain("Warning");
  });
});
