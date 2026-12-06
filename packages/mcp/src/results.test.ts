import { failure } from "@gcc/node";
import { describe, expect, it } from "vitest";
import { errorResult, failureResult, textResult } from "./results";

describe("textResult", () => {
  it("has a text block and the structured content, and is not an error", () => {
    const r = textResult("hello", { a: 1 });
    expect(r.content).toEqual([{ type: "text", text: "hello" }]);
    expect(r.structuredContent).toEqual({ a: 1 });
    expect(r.isError).toBeUndefined();
  });
});

describe("errorResult", () => {
  it("is a text block marked isError, with no structured content", () => {
    expect(errorResult("nope")).toEqual({ content: [{ type: "text", text: "nope" }], isError: true });
  });
});

describe("failureResult", () => {
  it("names the kind and keeps the library's sentence", () => {
    const r = failureResult(failure("limit", "Too much work: 9 cells"));
    expect(r.isError).toBe(true);
    expect(r.content).toHaveLength(1);
    expect((r.content[0] as { text: string }).text).toBe("Over a limit: Too much work: 9 cells");
  });

  it("lists several problems as bullets with a count", () => {
    const r = failureResult(failure("invalid", "grid.cols: must be at least 1", "seed: must be a number"));
    expect((r.content[0] as { text: string }).text).toBe("Invalid input (2 problems):\n- grid.cols: must be at least 1\n- seed: must be a number");
  });

  it("adds a recovery hint for formula errors", () => {
    const text = (failureResult(failure("evaluate", "layer 1, size: Unknown variable 'zzz' (chars 0-3)")).content[0] as { text: string }).text;
    expect(text).toContain("A formula could not be evaluated: layer 1, size: Unknown variable 'zzz' (chars 0-3)");
    expect(text).toContain("get_formula_reference");
  });

  it("uses a caller's hint when given", () => {
    const text = (failureResult(failure("invalid", "x"), "Try y.").content[0] as { text: string }).text;
    expect(text).toBe("Invalid input: x\nTry y.");
  });

  it("has a heading for every failure kind", () => {
    for (const kind of ["invalid", "io", "limit", "evaluate", "encode"] as const) {
      const text = (failureResult(failure(kind, "m")).content[0] as { text: string }).text;
      expect(text).toMatch(/^[A-Z][^:]+: m/);
    }
  });
});
