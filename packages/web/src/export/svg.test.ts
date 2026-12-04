import { describe, expect, it, vi } from "vitest";
import { createSquareGrid, evaluateScene } from "@gcc/core";
import { readFileText } from "../files";
import { buildSvg } from "./svg";

const frameOf = (cols = 3, rows = 2) => {
  const grid = createSquareGrid(cols, rows);
  return { grid, scene: evaluateScene(grid, { layers: [{ shape: "polygon", formulas: { strokeWidth: "0.1" } }] }, { seed: 1 }) };
};

describe("buildSvg", () => {
  it("returns the SVG text and a blob with the right type and size", async () => {
    const r = buildSvg(frameOf(), { widthPx: 600, transparent: false, title: "My scene" });
    expect(r.text.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n<svg ')).toBe(true);
    expect(r.text).toContain('width="600" height="400"');
    expect(r.text).toContain("<title>My scene</title>");
    expect(r.text).toContain("<rect ");
    expect(r.blob.type).toBe("image/svg+xml");
    expect(r.bytes).toBe(r.blob.size);
    expect(await readFileText(r.blob)).toBe(r.text);
  });

  it("omits the background rect when transparent", () => {
    expect(buildSvg(frameOf(), { widthPx: 600, transparent: true }).text).not.toContain("<rect ");
  });
});

describe("buildSvg limits", () => {
  it("refuses an SVG over the hard ceiling with the explanation, without writing it", async () => {
    vi.resetModules();
    vi.doMock("@gcc/core", async (orig) => ({ ...(await orig<typeof import("@gcc/core")>()), estimateSvgBytes: () => 300_000_000 }));
    const { buildSvg: guarded } = await import("./svg");
    let failure: Error | undefined;
    try {
      guarded(frameOf(), { widthPx: 600, transparent: false });
    } catch (err) {
      failure = err as Error;
    }
    // Checked by name: resetModules gave the re-imported module its own ExportError class.
    expect(failure?.name).toBe("ExportError");
    expect(failure?.message).toMatch(/over the 200\.0 MB limit/);
    vi.doUnmock("@gcc/core");
  });

  it("still exports a large SVG (warn level) without refusing", async () => {
    vi.resetModules();
    vi.doMock("@gcc/core", async (orig) => ({ ...(await orig<typeof import("@gcc/core")>()), estimateSvgBytes: () => 50_000_000 }));
    const { buildSvg: guarded } = await import("./svg");
    expect(guarded(frameOf(), { widthPx: 600, transparent: false }).text).toContain("<svg");
    vi.doUnmock("@gcc/core");
  });
});
