import { describe, expect, it, vi } from "vitest";
import { estimateSvgBytes } from "@gcc/core";
import { computeFrame } from "./evaluate";
import { runCanvasJob, type CanvasJob, type DrawingSurface } from "./canvasJob";
import { initialState, reducer } from "./state/editorState";
import { makeFakeContext } from "./test/fakeCanvas";

const BITMAP = { sentinel: true } as unknown as ImageBitmap;

function factory() {
  const made: { width: number; height: number; ctx: ReturnType<typeof makeFakeContext>; surface: DrawingSurface }[] = [];
  const make = vi.fn((width: number, height: number) => {
    const ctx = makeFakeContext();
    const surface = { getContext: () => ctx, transferToImageBitmap: vi.fn(() => BITMAP) } as unknown as DrawingSurface;
    made.push({ width, height, ctx, surface });
    return surface;
  });
  return { make, made };
}

const job = (input = initialState(), extra: Partial<CanvasJob> = {}): CanvasJob => ({ id: 7, input, targetWidth: 600, ...extra });

describe("runCanvasJob", () => {
  it("draws a good frame into a canvas of the frame size and hands back the bitmap", () => {
    const { make, made } = factory();
    const out = runCanvasJob(job(), make);
    const expected = computeFrame(initialState());
    if (!expected.ok || !out.ok) throw new Error("fixture must be ok");
    expect(out.id).toBe(7);
    expect([out.width, out.height]).toEqual([expected.frame.width, expected.frame.height]);
    expect(make).toHaveBeenCalledWith(expected.frame.width, expected.frame.height);
    expect(out.bitmap).toBe(BITMAP);
    expect(made[0].ctx.fillRect).toHaveBeenCalled();
    expect(out.grid).toEqual({ cols: 20, rows: 20, width: expected.frame.grid.width, height: expected.frame.grid.height });
    expect(out.warnings).toEqual(expected.frame.warnings);
    expect(out.svgBytes).toBe(estimateSvgBytes(expected.frame.scene));
    expect(out.viewLayers).toBeUndefined();
  });

  it("carries the warnings of the frame", () => {
    const { make } = factory();
    const out = runCanvasJob(job(reducer(initialState(), { type: "setCols", text: "20000" })), make);
    expect(out.ok && out.warnings).toContain("columns limited to 10000");
  });

  it("reports an error with the same fields as computeFrame, drawing nothing", () => {
    const { make } = factory();
    const broken = reducer(initialState(), { type: "setFormula", index: 0, property: "size", text: "nope(" });
    const out = runCanvasJob(job(broken), make);
    const expected = computeFrame(broken);
    expect(out.ok).toBe(false);
    const { id, ...rest } = out;
    expect(id).toBe(7);
    expect(rest).toEqual(expected);
    expect(make).not.toHaveBeenCalled();
  });

  it("with a spotlight, draws only the visible layers but sizes the SVG for the unfiltered scene", () => {
    const { make, made } = factory();
    const input = initialState();
    const full = computeFrame(input);
    const lit = runCanvasJob(job(input, { visible: [0] }), make);
    const plain = runCanvasJob(job(input), factory().make);
    if (!full.ok || !lit.ok || !plain.ok) throw new Error("fixture must be ok");
    expect(lit.viewLayers).toEqual([0]);
    expect(lit.svgBytes).toBe(estimateSvgBytes(full.frame.scene));
    expect(lit.svgBytes).toBe(plain.svgBytes);
    const filtered = computeFrame(input, 600, [0]);
    expect(filtered.ok && estimateSvgBytes(filtered.frame.scene)).toBeLessThan(lit.svgBytes ?? 0);
    expect(made).toHaveLength(1);
  });

  it("fails with a message when the canvas has no 2d context", () => {
    const surface = { getContext: () => null, transferToImageBitmap: vi.fn() } as unknown as DrawingSurface;
    const out = runCanvasJob(job(), () => surface);
    expect(out.ok).toBe(false);
    expect(!out.ok && out.error).toMatch(/2d/i);
  });
});

describe("msPerCellLayer", () => {
  const one = (cols: string, rows: string) => {
    const s = reducer(reducer(initialState(), { type: "setCols", text: cols }), { type: "setRows", text: rows });
    return { ...s, layers: s.layers.slice(0, 1) };
  };
  it("is measured only above the warning size", () => {
    const { make } = factory();
    const small = runCanvasJob(job(one("10", "10")), make);
    const large = runCanvasJob(job(one("120", "100")), make);
    expect(small.ok && small.msPerCellLayer).toBeUndefined();
    expect(large.ok && typeof large.msPerCellLayer).toBe("number");
    expect(large.ok && (large.msPerCellLayer ?? 0) > 0).toBe(true);
  });
});
