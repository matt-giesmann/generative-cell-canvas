import { describe, expect, it } from "vitest";
import { describeEditOp, describeEditOps, isEditOp } from "./editUsage";
import { EDIT_OPS, editSchema } from "./edits";

const fieldsOf = (op: string): string[] => {
  const s = editSchema.options.find((o) => (o as unknown as { shape: { op: { value: string } } }).shape.op.value === op)!;
  return Object.keys((s as unknown as { shape: Record<string, unknown> }).shape).filter((k) => k !== "op");
};

describe("describeEditOp", () => {
  it("has a usage line for every op, starting with the op name", () => {
    for (const op of EDIT_OPS) expect(describeEditOp(op).startsWith(`${op} {`), op).toBe(true);
  });

  it("mentions every field of the strict schema, marks optional ones with ?", () => {
    for (const op of EDIT_OPS) for (const f of fieldsOf(op)) expect(describeEditOp(op), `${op}.${f}`).toMatch(new RegExp(`[{;] ${f}\\??:`));
    expect(describeEditOp("setFormula")).toContain("layer: int >=0");
    expect(describeEditOp("setShape")).toContain("polygon?:");
    expect(describeEditOp("setShape")).toContain("shape: string");
    expect(describeEditOp("addLayer")).toContain("at?:");
  });

  it("carries types, enums, limits and the descriptions of the schema", () => {
    expect(describeEditOp("setGrid")).toContain("kind?: square|hex-flat|hex-pointy");
    expect(describeEditOp("setGrid")).toContain("cols?: int 1..");
    expect(describeEditOp("setLayerHidden")).toContain("hidden: boolean");
    expect(describeEditOp("addPolygon")).toContain("fillRule?: nonzero|evenodd - nonzero (default) or evenodd");
    expect(describeEditOp("addPolygon")).toContain("points?: array of [x, y] (3 to 256)");
    expect(describeEditOp("setFormula")).toContain('"" clears the property');
    expect(describeEditOp("setSlider")).toContain("at least one field besides name");
    expect(describeEditOp("addGuide")).toContain("path: string (max 4000 chars)");
    expect(describeEditOp("addGuide")).toContain("name_d (distance, negative inside a closed path)");
    expect(describeEditOp("setGuide")).toContain("at least one field besides name");
    expect(describeEditOp("removeGuide")).toBe("removeGuide { name: string (max 64 chars) }");
  });

  it("is deterministic, and describeEditOps is one line per op in EDIT_OPS order", () => {
    expect(describeEditOps()).toBe(describeEditOps());
    const lines = describeEditOps().split("\n");
    expect(lines).toHaveLength(EDIT_OPS.length);
    lines.forEach((l, i) => expect(l.startsWith(EDIT_OPS[i]!)).toBe(true));
  });

  it("isEditOp recognises the op names", () => {
    expect(isEditOp("setSeed")).toBe(true);
    expect(isEditOp("nope")).toBe(false);
    expect(isEditOp(3)).toBe(false);
  });
});
