import { describe, expect, it } from "vitest";
import { CompletionContext, type CompletionResult } from "@codemirror/autocomplete";
import { EditorState } from "@codemirror/state";
import { formulaCompletionSource } from "./completions";
import { describeWord } from "./hover";
import { scanFormula } from "./scan";
import type { FormulaContext } from "./formulaContext";

const ctx: FormulaContext = { hex: false, sliders: [], guides: ["river"] };

function run(text: string): CompletionResult | null {
  const state = EditorState.create({ doc: text });
  return formulaCompletionSource(() => ctx)(new CompletionContext(state, text.length, false)) as CompletionResult | null;
}

describe("guide variables in the formula editor", () => {
  it("completes river_d, river_t and river_a with their help", () => {
    const r = run("riv");
    const opts = r!.options.filter((o) => o.label.startsWith("river_"));
    expect(opts.map((o) => o.label)).toEqual(["river_d", "river_t", "river_a"]);
    expect(opts[0].info).toContain("signed for closed paths; use abs(river_d)");
    expect(opts[0].detail).toBe("guide");
  });
  it("hover describes them", () => {
    expect(describeWord("river_d", false, ctx)).toContain("signed for closed paths; use abs(river_d)");
    expect(describeWord("river_a", false, ctx)).toMatch(/^river_a: /);
    expect(describeWord("river_x", false, ctx)).toBeNull();
  });
  it("highlights them", () => {
    expect(scanFormula("river_d * 2", ctx)).toEqual([{ from: 0, to: 7, kind: "guide" }, { from: 10, to: 11, kind: "number" }]);
  });
});
