import { serializePreset } from "@gcc/core";
import { makePreset } from "@gcc/node/testing";
import { describe, expect, it } from "vitest";
import { MCP_MAX_CELL_LAYERS } from "../limits";
import { handleValidate } from "./validate";

const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content.map((c) => c.text ?? "").join("\n");

describe("handleValidate", () => {
  it("reports a valid preset with a summary", () => {
    const r = handleValidate({ preset: JSON.parse(serializePreset(makePreset({ name: "Dots", grid: { kind: "hex-flat", cols: 4, rows: 3 } }))) as Record<string, unknown> });
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent).toMatchObject({ valid: true, name: "Dots", grid: { kind: "hex-flat", cols: 4, rows: 3 }, layers: 1, sliders: 0, errors: [], warnings: [] });
    expect(text(r)).toContain('Valid preset "Dots"');
    expect(text(r)).toContain("hex-flat");
  });

  it("validates a shipped preset by name", () => {
    expect(handleValidate({ shipped: "honeycomb-pointy" }).structuredContent).toMatchObject({ valid: true });
  });

  it("reports schema problems as data (valid: false, not isError) with their field paths", () => {
    const r = handleValidate({ preset: { version: 1, grid: { kind: "square", cols: 0, rows: 1 } } });
    expect(r.isError).toBeUndefined();
    const s = r.structuredContent as { valid: boolean; errors: string[] };
    expect(s.valid).toBe(false);
    expect(s.errors.join("\n")).toContain("grid.cols");
    expect(text(r)).toContain("Invalid preset");
    expect(text(r)).toContain("grid.cols");
  });

  it("finds formula errors the schema cannot see (syntax, unknown names, q on a square grid)", () => {
    const bad = (formula: string) =>
      handleValidate({ preset: JSON.parse(serializePreset(makePreset({ layers: [{ shape: "circle", formulas: { size: formula } }] }))) as Record<string, unknown> });
    expect((bad("nope(").structuredContent as { errors: string[] }).errors[0]).toContain("layer 1, size");
    expect((bad("zzz + 1").structuredContent as { errors: string[] }).errors[0]).toContain("Unknown variable 'zzz'");
    expect((bad("q").structuredContent as { errors: string[] }).errors[0]).toContain("Unknown variable 'q'");
    expect(text(bad("zzz"))).toContain("get_formula_reference");
  });

  it("warns when render_preset would refuse the size, but the preset is still valid", () => {
    const rows = Math.ceil(MCP_MAX_CELL_LAYERS / 100) + 1;
    const r = handleValidate({ preset: JSON.parse(serializePreset(makePreset({ grid: { kind: "square", cols: 100, rows } }))) as Record<string, unknown> });
    const s = r.structuredContent as { valid: boolean; warnings: string[] };
    expect(s.valid).toBe(true);
    expect(s.warnings[0]).toContain("render_preset");
    expect(s.warnings[0]).toContain("250,000");
  });

  it("treats a request problem as an error: neither or both inputs, an unknown shipped name", () => {
    expect(handleValidate({}).isError).toBe(true);
    expect(handleValidate({ shipped: "nope" }).isError).toBe(true);
    expect(handleValidate({ shipped: "noise-field", preset: "{}" }).isError).toBe(true);
  });

  it("reports text that is not JSON as invalid data", () => {
    const r = handleValidate({ preset: "{nope" });
    expect(r.isError).toBeUndefined();
    expect((r.structuredContent as { errors: string[] }).errors[0]).toContain("not valid JSON");
  });
});
