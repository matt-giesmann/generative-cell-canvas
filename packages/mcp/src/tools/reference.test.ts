import { formulaReference } from "@gcc/node";
import { describe, expect, it } from "vitest";
import { handleReference } from "./reference";

const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content.map((c) => c.text ?? "").join("\n");

describe("handleReference", () => {
  const ref = formulaReference();

  it("returns every topic by default, in text and structured form", () => {
    const r = handleReference({});
    const s = r.structuredContent as Record<string, Array<{ name: string }>>;
    expect(Object.keys(s).sort()).toEqual(["constants", "functions", "properties", "shapes", "variables"]);
    expect(s.functions.map((f) => f.name)).toEqual(ref.functions.map((f) => f.name));
    for (const f of ref.functions) expect(text(r)).toContain(f.name);
    for (const p of ref.properties) expect(text(r)).toContain(p.name);
    for (const sh of ref.shapes) expect(text(r)).toContain(sh.name);
    for (const v of ref.variables) expect(text(r)).toContain(v.name);
    for (const c of ref.constants) expect(text(r)).toContain(c.name);
  });

  it("returns one topic only", () => {
    const r = handleReference({ topic: "shapes" });
    expect(Object.keys(r.structuredContent as object)).toEqual(["shapes"]);
    expect(text(r)).toContain("circle");
    for (const name of ["oval", "star", "roundrect", "ring"]) expect(text(r)).toContain(`- ${name}`);
    expect(text(r)).toContain("- star (uses: sides, innerRatio):");
    expect(text(r)).toContain("- roundrect (uses: aspect, corner):");
    expect(text(r)).toContain("- polygon (uses: sides):");
    expect(text(r)).not.toMatch(/- circle \(uses/);
    expect(text(r)).not.toContain("smoothstep");
  });

  it("marks hex-only variables", () => {
    expect(text(handleReference({ topic: "variables" }))).toMatch(/\bq\b.*hex/i);
  });

  it("says that equations are variables too, in the variables topic and in the full reference", () => {
    expect(text(handleReference({ topic: "variables" }))).toMatch(/equation/i);
    const all = text(handleReference({}));
    expect(all).toMatch(/Equations/);
    expect(all).toContain("equations");
  });

  it("repeats the no-comparison-operators rule in the full reference", () => {
    expect(text(handleReference({}))).toMatch(/no comparison/i);
    expect(text(handleReference({}))).toContain("smoothstep");
  });

  it("explains the mask property in the full reference (the tool descriptions only point here)", () => {
    expect(text(handleReference({}))).toMatch(/'mask' shows the shape where its value is above 0\.5/);
  });

  it("rejects an unknown topic as an error result (the handler is also called without schema validation)", () => {
    expect(handleReference({ topic: "nope" as never }).isError).toBe(true);
  });
});
