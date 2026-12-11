import { describeEditOp, EDIT_OPS } from "@gcc/bridge";
import { describe, expect, it } from "vitest";
import { handleEditReference } from "./editReference";

const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content.map((c) => c.text ?? "").join("\n");

describe("handleEditReference", () => {
  it("returns every op by default", () => {
    const r = handleEditReference({});
    expect(r.isError).toBeFalsy();
    for (const op of EDIT_OPS) expect(text(r), op).toContain(describeEditOp(op));
    expect((r.structuredContent as { ops: Array<{ op: string }> }).ops.map((o) => o.op)).toEqual([...EDIT_OPS]);
  });

  it("returns one op", () => {
    const r = handleEditReference({ op: "setGrid" });
    expect(text(r)).toContain(describeEditOp("setGrid"));
    expect(text(r)).not.toContain("setSeed");
    expect((r.structuredContent as { ops: unknown[] }).ops).toHaveLength(1);
  });

  it("refuses an unknown op and lists the valid ones", () => {
    const r = handleEditReference({ op: "explode" });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("explode");
    for (const op of EDIT_OPS) expect(text(r)).toContain(op);
  });
});
