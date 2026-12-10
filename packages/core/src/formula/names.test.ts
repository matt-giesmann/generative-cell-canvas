import { describe, expect, it } from "vitest";
import { FUNCTION_ARITY } from "./functions";
import {
  BUILTIN_VARIABLES, CONSTANT_DOCS, CONSTANT_VALUES, FUNCTION_DOCS, HEX_VARIABLES, VARIABLE_DOCS,
} from "./names";

describe("formula names and docs", () => {
  it("documents every variable, and nothing else", () => {
    expect(Object.keys(VARIABLE_DOCS).sort()).toEqual([...BUILTIN_VARIABLES, ...HEX_VARIABLES].sort());
  });

  it("documents every constant", () => {
    expect(Object.keys(CONSTANT_DOCS).sort()).toEqual(Object.keys(CONSTANT_VALUES).sort());
    expect(CONSTANT_VALUES).toEqual({ pi: Math.PI, e: Math.E });
  });

  it("documents every function, with a signature that matches its arity", () => {
    expect(Object.keys(FUNCTION_DOCS).sort()).toEqual(Object.keys(FUNCTION_ARITY).sort());
    for (const [name, doc] of Object.entries(FUNCTION_DOCS)) {
      const m = /^(\w+)\(([^)]*)\)$/.exec(doc.signature);
      expect(m, `signature of ${name}`).not.toBeNull();
      expect(m![1]).toBe(name);
      const count = m![2].split(",").length;
      const arity = FUNCTION_ARITY[name];
      if (typeof arity === "number") expect(count).toBe(arity);
      else {
        expect(count).toBe(arity[1]);
        expect(m![2]).toMatch(/seed\?$/);
      }
      expect(doc.description.length).toBeGreaterThan(0);
    }
  });
});
