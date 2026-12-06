import { hsla } from "@gcc/core";
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";

describe("@napi-rs/canvas as the Node renderer (gate)", () => {
  it("creates a canvas and encodes a PNG", () => {
    const png = createCanvas(8, 4).toBuffer("image/png");
    expect([...png.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10]);
  });

  it("parses the colour strings core's hsla() produces, including the alpha", () => {
    const canvas = createCanvas(4, 4);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = hsla(0, 1, 0.5, 0.5); // "hsl(0 100% 50% / 0.5)": half transparent red
    ctx.fillRect(0, 0, 4, 4);
    const [r, g, b, a] = ctx.getImageData(1, 1, 1, 1).data;
    expect(r).toBeGreaterThanOrEqual(250);
    expect(g).toBeLessThanOrEqual(5);
    expect(b).toBeLessThanOrEqual(5);
    expect(a).toBeGreaterThanOrEqual(126);
    expect(a).toBeLessThanOrEqual(130);
  });

  it("supports every canvas member renderScene uses, and a PNG round trip keeps pixels", async () => {
    const canvas = createCanvas(16, 16);
    const ctx = canvas.getContext("2d");
    for (const name of [
      "fillRect", "save", "restore", "translate", "rotate", "beginPath", "moveTo", "lineTo", "closePath", "arc", "fill", "stroke",
    ] as const) {
      expect(typeof ctx[name]).toBe("function");
    }
    ctx.lineJoin = "miter";
    ctx.miterLimit = 10;
    expect(ctx.lineJoin).toBe("miter");
    expect(ctx.miterLimit).toBe(10);
    ctx.fillStyle = hsla(120, 1, 0.25, 1); // rgb(0, 128, 0)
    ctx.fillRect(0, 0, 16, 16);
    const image = await loadImage(canvas.toBuffer("image/png"));
    const copy = createCanvas(image.width, image.height);
    copy.getContext("2d").drawImage(image, 0, 0);
    const [r, g, b, a] = copy.getContext("2d").getImageData(8, 8, 1, 1).data;
    expect([r, b, a]).toEqual([0, 0, 255]);
    expect(Math.abs(g - 128)).toBeLessThanOrEqual(2);
  });
});
