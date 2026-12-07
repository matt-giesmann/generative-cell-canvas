import { describe, expect, it } from "vitest";
import { blobToBase64 } from "./base64";

describe("blobToBase64", () => {
  it("encodes the bytes without the data URL prefix", async () => {
    const blob = new Blob([Uint8Array.of(0, 1, 2, 250, 251, 255)], { type: "image/png" });
    const text = await blobToBase64(blob);
    expect(text).toBe("AAEC+vv/");
    expect(Array.from(Buffer.from(text, "base64"))).toEqual([0, 1, 2, 250, 251, 255]);
  });

  it("encodes an empty blob as an empty string", async () => {
    expect(await blobToBase64(new Blob([]))).toBe("");
  });

  it("encodes text blobs the same way Buffer does", async () => {
    expect(await blobToBase64(new Blob(["fake-png 10x10"]))).toBe(Buffer.from("fake-png 10x10").toString("base64"));
  });
});
