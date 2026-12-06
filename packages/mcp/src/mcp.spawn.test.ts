import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { type Connected, connect, MCP_PATH } from "./testing/helpers";

// Task 9 smoke tests (the full stdio suite replaces this file in Task 10).
let running: Connected | undefined;
afterEach(async () => {
  await running?.close();
  running = undefined;
});

describe("the built bundle (assembly smoke test)", () => {
  it("is one ESM file with a node shebang and the SDK is not inside it", () => {
    const source = readFileSync(MCP_PATH, "utf8");
    expect(source.startsWith("#!/usr/bin/env node\n")).toBe(true);
    expect(source.lastIndexOf("#!")).toBe(0);
    expect(source).toContain("@modelcontextprotocol/server/stdio");
  });

  it("serves the seven tools and the server instructions", async () => {
    running = await connect();
    const { tools } = await running.client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual([
      "get_formula_reference", "list_saved_presets", "list_shipped_presets", "load_preset", "render_preset", "save_preset", "validate_preset",
    ]);
    expect(running.client.getInstructions()).toContain("Workflow:");
    expect(running.stderr()).toContain("ready on stdio");
  });
});
