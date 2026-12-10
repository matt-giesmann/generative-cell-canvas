import {
  BUILTIN_VARIABLES, FUNCTION_DOCS, HEX_VARIABLES, listProperties, listShapes,
} from "@gcc/core";
import { listShippedPresets } from "@gcc/node";
import { describe, expect, it } from "vitest";
import { run } from "../main";
import { createTestIo } from "../testing/helpers";

async function list(topic: string, json = false) {
  const t = createTestIo();
  const code = await run(["list", topic, ...(json ? ["--json"] : [])], t.io);
  return { code, out: t.stdoutText(), err: t.stderr() };
}

describe("list (text)", () => {
  it("prints shipped presets with their slugs", async () => {
    const { code, out, err } = await list("presets");
    expect(code).toBe(0);
    expect(err).toBe("");
    const lines = out.trimEnd().split("\n");
    expect(lines[0]).toMatch(/^SLUG\s+NAME\s+GRID\s+LAYERS\s+SLIDERS$/);
    expect(lines).toHaveLength(1 + listShippedPresets().length);
    expect(lines[2]).toMatch(/^honeycomb-flat\s+Honeycomb \(flat-top hex grid\)\s+hex-flat 16 x 14\s+2\s+0$/);
  });

  it("prints every function with its signature and description", async () => {
    const { out } = await list("functions");
    const lines = out.trimEnd().split("\n");
    expect(lines[0]).toMatch(/^SIGNATURE\s+DESCRIPTION$/);
    expect(lines).toHaveLength(1 + Object.keys(FUNCTION_DOCS).length);
    expect(out).toContain("smoothstep(e0, e1, x)");
  });

  it("prints variables, constants, properties and shapes", async () => {
    const variables = (await list("variables")).out;
    for (const name of [...BUILTIN_VARIABLES, ...HEX_VARIABLES]) expect(variables).toMatch(new RegExp(`^${name}\\s`, "m"));
    expect(variables.split("\n")[0]).toMatch(/^NAME\s+SCOPE\s+DESCRIPTION$/);
    expect(variables).toMatch(/^q\s+hex grids\s/m);

    const constants = (await list("constants")).out;
    expect(constants).toMatch(/^pi\s+3\.14159/m);

    const properties = (await list("properties")).out;
    expect(properties.split("\n")[0]).toMatch(/^NAME\s+DEFAULT\s+RANGE\s+UNIT\s+DESCRIPTION$/);
    expect(properties.trimEnd().split("\n")).toHaveLength(1 + listProperties().length);
    expect(properties).toMatch(/^sides\s+6\s+3 to 64\s+count\s/m);
    expect(properties).toMatch(/^fillHue\s+200\s+any\s/m);

    const shapes = (await list("shapes")).out;
    expect(shapes.trimEnd().split("\n")).toHaveLength(1 + listShapes().length);
    expect(shapes.split("\n")[0]).toMatch(/^NAME\s+PROPERTIES\s+DESCRIPTION$/);
    expect(shapes).toMatch(/^polygon\s+sides\s/m);
    expect(shapes).toMatch(/^circle\s+-\s/m);
    expect(shapes).toMatch(/^star\s+sides, innerRatio\s/m);
    expect(shapes).toMatch(/^roundrect\s+aspect, corner\s/m);
    for (const name of ["oval", "star", "roundrect", "ring"]) expect(shapes).toMatch(new RegExp(`^${name}\\s`, "m"));
    expect(properties).toMatch(/^aspect\s+1\s+0\.1 to 10\s/m);
    expect(properties).toMatch(/^innerRatio\s/m);
    expect(properties).toMatch(/^corner\s/m);
  });
});

describe("list --json", () => {
  it("prints arrays of objects", async () => {
    const presets = JSON.parse((await list("presets", true)).out);
    expect(presets).toHaveLength(listShippedPresets().length);
    expect(presets[1]).toEqual({
      slug: "honeycomb-flat",
      name: "Honeycomb (flat-top hex grid)",
      grid: { kind: "hex-flat", cols: 16, rows: 14 },
      layers: 2,
      sliders: 0,
    });
    const functions = JSON.parse((await list("functions", true)).out);
    expect(functions.map((f: { name: string }) => f.name)).toEqual(Object.keys(FUNCTION_DOCS));
    expect(functions[0]).toHaveProperty("arity");
    const variables = JSON.parse((await list("variables", true)).out);
    expect(variables.find((v: { name: string }) => v.name === "q")).toMatchObject({ hexOnly: true });
    expect(JSON.parse((await list("constants", true)).out)[0]).toMatchObject({ name: "pi", value: Math.PI });
    expect(JSON.parse((await list("properties", true)).out)).toHaveLength(listProperties().length);
    expect(JSON.parse((await list("shapes", true)).out).map((s: { name: string }) => s.name)).toEqual(listShapes().map((s) => s.name));
  });
});
