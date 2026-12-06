import { describe, expect, it, vi } from "vitest";

vi.mock("@gcc/core", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@gcc/core")>();
  return { ...actual, estimateSvgBytes: vi.fn(() => 300_000_000) };
});

import { renderPresetToSvg } from "./svg";
import { makePreset } from "./testing";

describe("renderPresetToSvg size limits", () => {
  it("refuses an SVG whose estimate is over the ceiling, with core's message", () => {
    const r = renderPresetToSvg(makePreset());
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.kind).toBe("limit");
    expect(r.errors[0]).toContain("over the 200.0 MB limit");
  });
});
