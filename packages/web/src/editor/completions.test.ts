import { describe, expect, it } from "vitest";
import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { FUNCTION_DOCS } from "@gcc/core";
import { formulaCompletionSource } from "./completions";
import type { FormulaContext } from "./formulaContext";

const base: FormulaContext = { hex: false, sliders: ["k1"] };

function run(text: string, ctx: FormulaContext = base, explicit = false): CompletionResult | null {
  const state = EditorState.create({ doc: text });
  return formulaCompletionSource(() => ctx)(new CompletionContext(state, text.length, explicit)) as CompletionResult | null;
}
const labels = (r: CompletionResult | null) => (r ? r.options.map((o) => o.label) : []);

describe("formulaCompletionSource", () => {
  it("offers every function, constant, built-in variable and slider", () => {
    const r = run("si");
    expect(r?.from).toBe(0);
    for (const name of [...Object.keys(FUNCTION_DOCS), "pi", "e", "x", "y", "u", "v", "r", "theta", "t", "k1"]) {
      expect(labels(r)).toContain(name);
    }
  });

  it("completes only the word before the cursor", () => {
    expect(run("0.5 * si")?.from).toBe(6);
  });

  it("offers q and s only on hex grids", () => {
    expect(labels(run("q"))).not.toContain("q");
    expect(labels(run("q", { ...base, hex: true }))).toEqual(expect.arrayContaining(["q", "s"]));
  });

  it("types options and adds help", () => {
    const sin = run("si")!.options.find((o) => o.label === "sin")!;
    expect(sin.type).toBe("function");
    expect(sin.detail).toBe(FUNCTION_DOCS.sin.signature);
    expect(sin.info).toBe(FUNCTION_DOCS.sin.description);
    expect(sin.apply).toBe("sin(");
    expect(run("k")!.options.find((o) => o.label === "k1")!.detail).toBe("slider");
  });

  it("stays quiet where completion makes no sense", () => {
    expect(run("2e")).toBeNull(); // the e of an exponent
    expect(run("1 + ")).toBeNull(); // nothing typed yet
    expect(run("1 + ", base, true)).not.toBeNull(); // unless asked with Ctrl-Space
  });

  it("offers equation names, skipping blank ones", () => {
    const r = run("w", { hex: false, sliders: [], equations: ["wave", "  ", ""] });
    expect(labels(r)).toContain("wave");
    expect(r?.options.find((o) => o.label === "wave")?.detail).toBe("equation");
    expect(labels(r).filter((l) => l.trim() === "")).toEqual([]);
  });
});
