import { createCanvas } from "@napi-rs/canvas";
import { describe, expect, it } from "vitest";
import { readPngHeader } from "./pngHeader";

describe("readPngHeader", () => {
  it("reads size, bit depth and colour type", () => {
    const png = createCanvas(30, 20).toBuffer("image/png");
    const header = readPngHeader(png);
    expect(header).toMatchObject({ width: 30, height: 20, bitDepth: 8 });
    expect([2, 6]).toContain(header?.colorType);
  });

  it("returns null for anything else", () => {
    expect(readPngHeader(new Uint8Array(0))).toBeNull();
    expect(readPngHeader(Buffer.from("<svg></svg> and some more padding text"))).toBeNull();
    const png = createCanvas(4, 4).toBuffer("image/png");
    expect(readPngHeader(png.subarray(0, 20))).toBeNull();
  });
});
