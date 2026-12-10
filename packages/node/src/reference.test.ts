import {
  BUILTIN_VARIABLES, CONSTANT_DOCS, FUNCTION_ARITY, FUNCTION_DOCS, HEX_VARIABLES, listProperties, listShapes,
} from "@gcc/core";
import { describe, expect, it } from "vitest";
import {
  describeConstants, describeFunctions, describeProperties, describeShapes, describeVariables, formulaReference,
} from "./reference";

describe("formula reference", () => {
  it("lists every function with signature, description and arity", () => {
    const fns = describeFunctions();
    expect(fns.map((f) => f.name)).toEqual(Object.keys(FUNCTION_DOCS));
    const smooth = fns.find((f) => f.name === "smoothstep");
    expect(smooth).toEqual({
      name: "smoothstep",
      signature: "smoothstep(e0, e1, x)",
      description: expect.stringContaining("smooth"),
      arity: 3,
    });
    for (const f of fns) expect(f.arity).toEqual(FUNCTION_ARITY[f.name]);
    expect(fns.find((f) => f.name === "rand")?.arity).toEqual([2, 3]);
    expect(fns.find((f) => f.name === "fbm")?.arity).toEqual([3, 4]);
  });

  it("lists variables, marking the hex-only ones", () => {
    const vars = describeVariables();
    expect(vars.map((v) => v.name)).toEqual([...BUILTIN_VARIABLES, ...HEX_VARIABLES]);
    expect(vars.find((v) => v.name === "u")?.hexOnly).toBe(false);
    expect(vars.find((v) => v.name === "q")?.hexOnly).toBe(true);
    for (const v of vars) expect(v.description).not.toBe("");
  });

  it("lists constants with their values", () => {
    const consts = describeConstants();
    expect(consts.map((c) => c.name).sort()).toEqual(Object.keys(CONSTANT_DOCS).sort());
    expect(consts.find((c) => c.name === "pi")?.value).toBe(Math.PI);
  });

  it("lists properties and shapes from the registries", () => {
    expect(describeProperties().map((p) => p.name)).toEqual(listProperties().map((p) => p.name));
    expect(describeProperties().find((p) => p.name === "sides")).toMatchObject({ default: 6, min: 3, max: 64, unit: "count" });
    expect(describeShapes().map((s) => s.name)).toEqual(listShapes().map((s) => s.name));
    expect(describeShapes().find((s) => s.name === "polygon")?.usesSides).toBe(true);
    const byName = (n: string) => describeShapes().find((s) => s.name === n);
    expect(byName("circle")?.properties).toEqual([]);
    expect(byName("star")).toMatchObject({ usesSides: true, properties: ["sides", "innerRatio"] });
    expect(byName("roundrect")?.properties).toEqual(["aspect", "corner"]);
    expect(describeShapes().map((s) => s.name)).toEqual(["polygon", "circle", "oval", "star", "roundrect", "ring", "custom"]);
  });

  it("formulaReference bundles all five lists", () => {
    const ref = formulaReference();
    expect(Object.keys(ref).sort()).toEqual(["constants", "functions", "properties", "shapes", "variables"]);
    expect(ref.functions).toEqual(describeFunctions());
  });
});
