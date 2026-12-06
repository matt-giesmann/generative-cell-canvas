import { describe, expect, it } from "vitest";
import * as node from "./index";

describe("@gcc/node public API", () => {
  it("exports exactly the documented functions and constants", () => {
    expect(Object.keys(node).sort()).toEqual([
      "DEFAULT_MAX_CELL_LAYERS",
      "DEFAULT_RENDER_WIDTH",
      "MAX_PRESET_CHARS",
      "MAX_RENDER_WIDTH",
      "MAX_SEED",
      "MIN_RENDER_WIDTH",
      "MIN_SEED",
      "buildFrame",
      "checkRenderWidth",
      "checkSeed",
      "createPresetGrid",
      "describeConstants",
      "describeEvalError",
      "describeFsError",
      "describeFunctions",
      "describeProperties",
      "describeShapes",
      "describeVariables",
      "failure",
      "findShippedPreset",
      "formulaReference",
      "listShippedPresets",
      "loadPresetFile",
      "parsePresetText",
      "readPngHeader",
      "readPresetFileText",
      "renderPresetToPng",
      "renderPresetToSvg",
      "validatePreset",
      "validatePresetText",
    ]);
  });

  it("does not load the native canvas module just by being imported", async () => {
    // The module is loaded with a dynamic import inside renderPresetToPng only; importing the index must not need it.
    const source = await import("node:fs/promises").then((fs) => fs.readFile(new URL("./png.ts", import.meta.url), "utf8"));
    expect(source).not.toMatch(/^import .* from "@napi-rs\/canvas"/m);
    expect(source).toMatch(/await import\("@napi-rs\/canvas"\)/);
  });
});
