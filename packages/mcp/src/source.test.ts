import { serializePreset } from "@gcc/core";
import { makePreset } from "@gcc/node/testing";
import { describe, expect, it } from "vitest";
import { MCP_MAX_PRESET_CHARS } from "./limits";
import { pickSource, resolvePresetSource } from "./source";

describe("pickSource", () => {
  it("needs exactly one of preset and shipped", () => {
    expect(pickSource({})).toMatchObject({ ok: false, kind: "invalid" });
    expect((pickSource({}) as { errors: string[] }).errors[0]).toContain("'preset'");
    expect((pickSource({}) as { errors: string[] }).errors[0]).toContain("'shipped'");
    expect(pickSource({ preset: "{}", shipped: "noise-field" })).toMatchObject({ ok: false, errors: [expect.stringContaining("not both")] });
  });

  it("finds a shipped preset by slug or full name, and lists the slugs when unknown", () => {
    const bySlug = pickSource({ shipped: "honeycomb-flat" });
    expect(bySlug).toMatchObject({ ok: true, via: "shipped" });
    expect(pickSource({ shipped: "Honeycomb (flat-top hex grid)" })).toMatchObject({ ok: true, via: "shipped" });
    const unknown = pickSource({ shipped: "nope" });
    expect(unknown).toMatchObject({ ok: false, kind: "invalid" });
    expect((unknown as { errors: string[] }).errors[0]).toContain("'nope'");
    expect((unknown as { errors: string[] }).errors[0]).toContain("noise-field");
  });

  it("accepts the preset as JSON text or as an object", () => {
    const preset = makePreset();
    const asText = pickSource({ preset: serializePreset(preset) });
    const asObject = pickSource({ preset: JSON.parse(serializePreset(preset)) as Record<string, unknown> });
    expect(asText).toMatchObject({ ok: true, via: "inline" });
    expect(asObject).toMatchObject({ ok: true, via: "inline" });
    expect((asObject as { text: string }).text).toBe(JSON.stringify(JSON.parse(serializePreset(preset))));
  });

  it("refuses preset text over the limit as a limit failure", () => {
    const big = pickSource({ preset: " ".repeat(MCP_MAX_PRESET_CHARS + 1) });
    expect(big).toMatchObject({ ok: false, kind: "limit" });
    expect((big as { errors: string[] }).errors[0]).toContain("1,000,000");
  });
});

describe("resolvePresetSource", () => {
  it("returns the parsed preset for inline JSON and for a shipped name", () => {
    const preset = makePreset({ name: "Mine" });
    const inline = resolvePresetSource({ preset: JSON.parse(serializePreset(preset)) as Record<string, unknown> });
    expect(inline).toMatchObject({ ok: true, via: "inline", preset: { name: "Mine" } });
    const shipped = resolvePresetSource({ shipped: "noise-field" });
    expect(shipped).toMatchObject({ ok: true, via: "shipped", preset: { name: "Noise field (with sliders)" } });
  });

  it("reports schema problems with their field paths", () => {
    const r = resolvePresetSource({ preset: { version: 1, grid: { kind: "square", cols: 0, rows: 1 } } });
    expect(r).toMatchObject({ ok: false, kind: "invalid" });
    expect((r as { errors: string[] }).errors.join("\n")).toContain("grid.cols");
  });

  it("reports text that is not JSON", () => {
    expect(resolvePresetSource({ preset: "this is not json" })).toMatchObject({ ok: false, errors: [expect.stringContaining("not valid JSON")] });
  });
});
