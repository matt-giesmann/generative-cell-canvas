import { describe, expect, it } from "vitest";
import * as limits from "./limits";

describe("limits (measured in the real-run task; change them only with new measurements)", () => {
  it("pins the render limits", () => {
    expect({
      MCP_DEFAULT_WIDTH: limits.MCP_DEFAULT_WIDTH,
      MCP_MAX_WIDTH: limits.MCP_MAX_WIDTH,
      MCP_MAX_PIXELS: limits.MCP_MAX_PIXELS,
      MCP_MAX_PNG_BYTES: limits.MCP_MAX_PNG_BYTES,
      MCP_MAX_CELL_LAYERS: limits.MCP_MAX_CELL_LAYERS,
      MCP_MAX_SVG_CELL_LAYERS: limits.MCP_MAX_SVG_CELL_LAYERS,
      MCP_MAX_SVG_CHARS: limits.MCP_MAX_SVG_CHARS,
      MCP_MAX_PRESET_CHARS: limits.MCP_MAX_PRESET_CHARS,
    }).toEqual({
      MCP_DEFAULT_WIDTH: 800,
      MCP_MAX_WIDTH: 1600,
      MCP_MAX_PIXELS: 3_000_000,
      MCP_MAX_PNG_BYTES: 2_000_000,
      MCP_MAX_CELL_LAYERS: 250_000,
      MCP_MAX_SVG_CELL_LAYERS: 10_000,
      MCP_MAX_SVG_CHARS: 1_000_000,
      MCP_MAX_PRESET_CHARS: 1_000_000,
    });
  });
});
