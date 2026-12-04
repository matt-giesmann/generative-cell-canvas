import { describe, expect, it, vi } from "vitest";
import { createSquareGrid, evaluateScene } from "@gcc/core";
import { readFileText } from "../files";
import { canvasBehavior, contextOf } from "../test/fakeCanvas";
import { ExportError } from "./errors";
import { renderPng } from "./png";

const frameOf = (cols = 4, rows = 2) => {
  const grid = createSquareGrid(cols, rows);
  return { grid, scene: evaluateScene(grid, { layers: [{ shape: "polygon" }] }, { seed: 1 }) };
};

describe("renderPng", () => {
  it("renders at the requested width with the grid aspect and returns a PNG blob", async () => {
    const canvas = document.createElement("canvas");
    const r = await renderPng(frameOf(4, 2), { widthPx: 400, transparent: false }, () => canvas);
    expect([r.width, r.height]).toEqual([400, 200]);
    expect(r.blob.type).toBe("image/png");
    expect(await readFileText(r.blob)).toBe("fake-png 400x200 image/png");
    const ctx = contextOf(canvas);
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 0, 400, 200);
    expect(ctx.fill).toHaveBeenCalledTimes(8);
  });

  it("scales the drawing with the size (coordinates are in target pixels)", async () => {
    const canvas = document.createElement("canvas");
    await renderPng(frameOf(1, 1), { widthPx: 300, transparent: false }, () => canvas);
    expect(contextOf(canvas).translate).toHaveBeenCalledWith(150, 150);
  });

  it("skips the background fill when transparent", async () => {
    const canvas = document.createElement("canvas");
    await renderPng(frameOf(), { widthPx: 400, transparent: true }, () => canvas);
    expect(contextOf(canvas).fillRect).not.toHaveBeenCalled();
    expect(contextOf(canvas).fill).toHaveBeenCalled();
  });

  it("releases the canvas memory afterwards", async () => {
    const canvas = document.createElement("canvas");
    await renderPng(frameOf(), { widthPx: 400, transparent: false }, () => canvas);
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });

  it("refuses a size over the browser limits without creating a canvas", async () => {
    const create = vi.fn(() => document.createElement("canvas"));
    await expect(renderPng(frameOf(1, 100), { widthPx: 3840, transparent: false }, create)).rejects.toThrow(ExportError);
    await expect(renderPng(frameOf(1, 100), { widthPx: 3840, transparent: false }, create)).rejects.toThrow(/no side may be longer than 16384 px/);
    expect(create).not.toHaveBeenCalled();
  });

  it("explains a canvas that cannot be created, and still releases it", async () => {
    const canvas = document.createElement("canvas");
    canvasBehavior.noContext = true;
    await expect(renderPng(frameOf(), { widthPx: 400, transparent: false }, () => canvas)).rejects.toThrow(/browser could not create an image this large/);
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });

  it("explains a toBlob that returns null", async () => {
    const canvas = document.createElement("canvas");
    canvasBehavior.toBlobNull = true;
    await expect(renderPng(frameOf(), { widthPx: 400, transparent: false }, () => canvas)).rejects.toThrow(/browser could not create an image this large/);
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });

  it("detects a canvas that silently failed (the opaque background reads back transparent)", async () => {
    canvasBehavior.deadCanvas = true;
    await expect(renderPng(frameOf(), { widthPx: 400, transparent: false }, () => document.createElement("canvas"))).rejects.toThrow(/browser could not create an image this large/);
  });

  it("does not run the read-back check for a transparent export (alpha 0 is correct there)", async () => {
    canvasBehavior.deadCanvas = true;
    const r = await renderPng(frameOf(), { widthPx: 400, transparent: true }, () => document.createElement("canvas"));
    expect(r.width).toBe(400);
  });

  it("turns an error thrown while drawing into an ExportError and releases the canvas", async () => {
    const canvas = document.createElement("canvas");
    contextOf(canvas).fillRect.mockImplementation(() => { throw new Error("boom"); });
    await expect(renderPng(frameOf(), { widthPx: 400, transparent: false }, () => canvas)).rejects.toThrow("Could not draw the image: boom");
    expect([canvas.width, canvas.height]).toEqual([0, 0]);
  });
});
