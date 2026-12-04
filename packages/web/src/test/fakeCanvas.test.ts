import { describe, expect, it } from "vitest";
import { readFileText } from "../files";
import { canvasBehavior, contextOf } from "./fakeCanvas";

const toBlob = (canvas: HTMLCanvasElement, type?: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type));

describe("fake canvas", () => {
  it("encodes a fake PNG that records the size at the time of the call", async () => {
    const canvas = document.createElement("canvas");
    canvas.width = 30;
    canvas.height = 20;
    const pending = toBlob(canvas, "image/png");
    canvas.width = 0;
    const blob = await pending;
    expect(await readFileText(blob!)).toBe("fake-png 30x20 image/png");
    expect(blob!.type).toBe("image/png");
  });

  it("can be told to fail", async () => {
    const canvas = document.createElement("canvas");
    canvasBehavior.toBlobNull = true;
    expect(await toBlob(canvas, "image/png")).toBeNull();
    canvasBehavior.toBlobNull = false;
    canvasBehavior.noContext = true;
    expect(canvas.getContext("2d")).toBeNull();
  });

  it("reads back an opaque pixel unless the canvas is dead, and the switches reset after each test", () => {
    const canvas = document.createElement("canvas");
    expect(canvasBehavior).toEqual({ toBlobNull: false, noContext: false, deadCanvas: false });
    const ctx = contextOf(canvas) as unknown as CanvasRenderingContext2D;
    expect(ctx.getImageData(0, 0, 1, 1).data[3]).toBe(255);
    canvasBehavior.deadCanvas = true;
    expect(ctx.getImageData(0, 0, 1, 1).data[3]).toBe(0);
  });
});
