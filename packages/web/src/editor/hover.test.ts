import { describe, expect, it } from "vitest";
import { CONSTANT_DOCS, FUNCTION_DOCS, VARIABLE_DOCS } from "@gcc/core";
import { describeWord } from "./hover";

const ctx = { hex: false, sliders: ["k1"] };

describe("describeWord", () => {
  it("describes functions only when they are called", () => {
    expect(describeWord("sin", true, ctx)).toBe(`${FUNCTION_DOCS.sin.signature}: ${FUNCTION_DOCS.sin.description}`);
    expect(describeWord("sin", false, ctx)).toBeNull();
  });
  it("describes variables, constants and sliders", () => {
    expect(describeWord("x", false, ctx)).toBe(`x: ${VARIABLE_DOCS.x}`);
    expect(describeWord("pi", false, ctx)).toBe(`pi = 3.14159: ${CONSTANT_DOCS.pi}`);
    expect(describeWord("k1", false, ctx)).toBe("k1: slider");
  });
  it("says q and s need a hex grid", () => {
    expect(describeWord("q", false, ctx)).toBe("q: only available on hex grids");
    expect(describeWord("q", false, { ...ctx, hex: true })).toBe(`q: ${VARIABLE_DOCS.q}`);
  });
  it("has nothing to say about unknown names", () => {
    expect(describeWord("nope", false, ctx)).toBeNull();
  });
});

describe("describeWord equations", () => {
  it("describes an equation name", async () => {
    const { describeWord } = await import("./hover");
    expect(describeWord("wave", false, { hex: false, sliders: [], equations: ["wave"] })).toBe("wave: equation");
  });
});
