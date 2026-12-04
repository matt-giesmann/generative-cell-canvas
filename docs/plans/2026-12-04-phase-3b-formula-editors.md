# Phase 3b: Formula Editors Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the plain text inputs for formulas with CodeMirror 6 single-line editors that highlight syntax, show formula errors inline at the reported position, autocomplete variables, functions, constants and slider names from the registry, and show hover help. Add a small slider display polish and fix the invalid ARIA on error layer tabs.

**Architecture:** Core exports the names and one-line docs of everything a formula can use (one source of truth shared by the compiler, the pipeline and the editor). `computeFrame` passes the formula error's message and character range through to the UI. A `FormulaEditor` React component wraps a CodeMirror `EditorView` (one per property, kept alive across renders, value synced both ways). Highlighting, completion and hover are small pure functions plus thin CodeMirror wrappers, tested without the DOM where possible. The error is shown with `@codemirror/lint`'s `setDiagnostics`. No Lezer grammar: tokens are found with one regex.

**Tech Stack:** `@codemirror/state`, `@codemirror/view`, `@codemirror/autocomplete`, `@codemirror/lint`, `@codemirror/commands` (all version 6), existing React 19 / Vite 8 / Vitest 5 / Testing Library / jsdom stack.

**Branch:** `phase-3b-formula-editors` (created by the controller from `master` after this plan is committed).

---

## Notes that apply to every task

- Repo: `C:\Users\mgiesman\Documents\Projects\generative-cell-canvas`. Needs Node 22.12+ (`nvm use 22.22.3`). Bash cwd resets between calls, so prefix every command with `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas &&` and run pnpm with `< /dev/null`.
- Commands: `pnpm test` (all), `pnpm --filter @gcc/core test`, `pnpm --filter @gcc/web test`, one file: `pnpm --filter @gcc/web exec vitest run src/path/file.test.ts`, `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `packages/web/dist` afterwards). Baseline before this plan: 230 core tests, 136 web tests.
- Commit after each task with the message given and the trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Check `git status --short` before committing; never commit probe or scratch files. Do not leave scratch files in the repo.
- TDD: write the test, see it fail for the stated reason, implement, see it pass.
- If you deviate from the plan, update that task's section in this file in the same commit (add an "As built" note).
- Browser checks use the Playwright tools against the already-running dev server at `http://localhost:5173` (start `pnpm --filter @gcc/web dev` only if it is not up; leave it running). Save screenshots under `C:\Users\mgiesman\claudedev`, then move them to `C:\Users\mgiesman\scratch-shots`. LOOK at every screenshot. Always compare canvas bitmap size with rendered size. `browser_drag` times out on the split pane; use `browser_run_code_unsafe` with `page.mouse` if you need a real drag.
- Formula language facts (from core): variables `x y u v r theta t`, hex grids add `q s`, constants `pi e`, functions with fixed arity (`FUNCTION_ARITY`), no comparison operators, slider names are extra variables. Errors are `FormulaError` with `start`/`end` character offsets into that one formula's text (zero width means "at this position").

## File structure

Core:
- Create `packages/core/src/formula/names.ts`: `BUILTIN_VARIABLES`, `HEX_VARIABLES`, `CONSTANT_VALUES`, `VARIABLE_DOCS`, `CONSTANT_DOCS`, `FUNCTION_DOCS`.
- Create `packages/core/src/formula/names.test.ts`.
- Modify `packages/core/src/pipeline.ts` and `formula/compile.ts` to use `names.ts`; modify `index.ts` to export the new names.

Web:
- Modify `packages/web/src/evaluate.ts` (+ test): `formula` detail on errors.
- Modify `packages/web/package.json`, `src/test/setup.ts`: dependencies and jsdom stubs.
- Create `packages/web/src/editor/formulaContext.ts`: `FormulaContext`, `contextChanged` effect.
- Create `packages/web/src/editor/scan.ts` (+ test): `scanFormula`, `classify`.
- Create `packages/web/src/editor/highlight.ts`: the highlight plugin.
- Create `packages/web/src/editor/completions.ts` (+ test): completion options and source.
- Create `packages/web/src/editor/hover.ts` (+ test): `describeWord`, `formulaHover`.
- Create `packages/web/src/editor/theme.ts`: dark theme and token colours.
- Create `packages/web/src/components/FormulaEditor.tsx` (+ test).
- Create `packages/web/src/test/editors.ts`: test helpers for CodeMirror fields.
- Modify `packages/web/src/components/LayerEditor.tsx`, `LayerTabs.tsx`, `SlidersPanel.tsx` and the tests that touch formula inputs.
- Modify `docs/plans/2026-12-02-generative-cell-canvas-design.md` (Task 9).

---

### Task 1: Core formula names and docs

**Files:**
- Create: `packages/core/src/formula/names.ts`, `packages/core/src/formula/names.test.ts`
- Modify: `packages/core/src/pipeline.ts` (the two consts near line 14-16), `packages/core/src/formula/compile.ts` (`CONSTANTS`, line 24), `packages/core/src/index.ts`

- [ ] **Step 1: Write the failing test** `packages/core/src/formula/names.test.ts`

```ts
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
      expect(m![2].split(",").length).toBe(FUNCTION_ARITY[name]);
      expect(doc.description.length).toBeGreaterThan(0);
    }
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/formula/names.test.ts < /dev/null`
Expected: FAIL, cannot resolve `./names`.

- [ ] **Step 3: Implement** `packages/core/src/formula/names.ts`

Before writing the `noise` description, open `noise.ts` and confirm the output range (the text below assumes 0 to 1; fix the text if the real range differs).

```ts
/** Variables every grid provides to formulas. */
export const BUILTIN_VARIABLES: readonly string[] = ["x", "y", "u", "v", "r", "theta", "t"];
/** Cube coordinates: offered to formulas on hex grids only, but reserved as slider names on every grid. */
export const HEX_VARIABLES: readonly string[] = ["q", "s"];

/** Named constants and their values. */
export const CONSTANT_VALUES: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E };

/** One-line help for every variable (keys are BUILTIN_VARIABLES plus HEX_VARIABLES). */
export const VARIABLE_DOCS: Readonly<Record<string, string>> = {
  x: "column index, 0 at the left",
  y: "row index, 0 at the top",
  u: "cell center across the grid, 0 at the left to 1 at the right",
  v: "cell center down the grid, 0 at the top to 1 at the bottom",
  r: "distance from the grid center, 1 at the edge of the largest inscribed circle",
  theta: "angle from the center in radians, -pi to pi; 0 points right and it grows clockwise on screen",
  t: "time; always 0 until animation exists",
  q: "hex cube coordinate q (hex grids only)",
  s: "hex cube coordinate s, equal to -q - r (hex grids only)",
};

/** One-line help for every constant. */
export const CONSTANT_DOCS: Readonly<Record<string, string>> = {
  pi: "the circle constant, half a turn in radians",
  e: "Euler's number",
};

/** Signature and one-line help for every whitelisted function (keys match FUNCTION_ARITY). */
export const FUNCTION_DOCS: Readonly<Record<string, { signature: string; description: string }>> = {
  sin: { signature: "sin(a)", description: "sine of a, in radians" },
  cos: { signature: "cos(a)", description: "cosine of a, in radians" },
  tan: { signature: "tan(a)", description: "tangent of a, in radians" },
  abs: { signature: "abs(a)", description: "absolute value of a" },
  floor: { signature: "floor(a)", description: "a rounded down to a whole number" },
  ceil: { signature: "ceil(a)", description: "a rounded up to a whole number" },
  sqrt: { signature: "sqrt(a)", description: "square root of a" },
  pow: { signature: "pow(a, b)", description: "a raised to the power b" },
  min: { signature: "min(a, b)", description: "the smaller of a and b" },
  max: { signature: "max(a, b)", description: "the larger of a and b" },
  mod: { signature: "mod(a, b)", description: "a modulo b; for positive b the result is never negative" },
  noise: { signature: "noise(a, b)", description: "smooth seeded 2D noise at (a, b), from 0 to 1" },
  mix: { signature: "mix(a, b, k)", description: "a + (b - a) * k: blend from a to b as k goes 0 to 1" },
  clamp: { signature: "clamp(x, lo, hi)", description: "x limited to the range lo to hi" },
  smoothstep: {
    signature: "smoothstep(e0, e1, x)",
    description: "0 below e0, 1 above e1, smooth in between (swap e0 and e1 for a falling edge)",
  },
};
```

Then in `compile.ts` replace the local `CONSTANTS` declaration with `import { CONSTANT_VALUES } from "./names";` and use `CONSTANT_VALUES` in its two places. In `pipeline.ts` delete the local `BUILTIN_VARIABLES` and `HEX_VARIABLES` consts (keep the explanatory comment text on the hex one in `names.ts`, already copied) and add `import { BUILTIN_VARIABLES, HEX_VARIABLES } from "./formula/names";`. In `index.ts` add:

```ts
export {
  BUILTIN_VARIABLES, HEX_VARIABLES, CONSTANT_VALUES, VARIABLE_DOCS, CONSTANT_DOCS, FUNCTION_DOCS,
} from "./formula/names";
```

- [ ] **Step 4: Run all core tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass (233 core tests: 230 plus the 3 new ones).

- [ ] **Step 5: Commit**

```bash
git add packages/core
git commit -m "feat(core): export formula names and one-line docs"
```

**As built:** `packages/core/src/index.test.ts` has an "exports exactly the intended runtime set" test that lists every runtime export, so the six new names were added to that list (it would otherwise fail). `noise()` output range confirmed as 0 to 1 in `noise.ts`, so the description text is unchanged. Core test count is 233 (the index test was edited, not added).

---

### Task 2: Formula error position reaches the UI

**Files:**
- Modify: `packages/web/src/evaluate.ts` (`FrameResult`, `describeError`), `packages/web/src/evaluate.test.ts`

- [ ] **Step 1: Write the failing tests** (append to `evaluate.test.ts`; reuse the file's existing imports, adding `reducer`/`initialState` from `./state/editorState` if not already imported)

```ts
describe("computeFrame formula details", () => {
  it("returns the bare message and the character range of a formula error", () => {
    const state = reducer(initialState(), { type: "setFormula", index: 0, property: "size", text: "1 + nope" });
    const r = computeFrame(state);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.layerIndex).toBe(0);
      expect(r.property).toBe("size");
      expect(r.formula).toEqual({ message: "Unknown variable 'nope'", start: 4, end: 8 });
    }
  });

  it("reports a syntax error with a range inside the text", () => {
    const state = reducer(initialState(), { type: "setFormula", index: 0, property: "size", text: "1 +" });
    const r = computeFrame(state);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.formula?.message.length).toBeGreaterThan(0);
      expect(r.formula!.start).toBeGreaterThanOrEqual(0);
      expect(r.formula!.end).toBeGreaterThanOrEqual(r.formula!.start);
    }
  });

  it("has no formula detail for errors that are not formula errors", () => {
    const r = computeFrame({ ...initialState(), colsText: "" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.formula).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/evaluate.test.ts < /dev/null`
Expected: FAIL (property `formula` missing; also a type error if typechecked).

- [ ] **Step 3: Implement**

In `evaluate.ts`:

```ts
export interface FormulaDetail { message: string; start: number; end: number }

export type FrameResult =
  | { ok: true; frame: Frame }
  | { ok: false; error: string; layerIndex?: number; property?: string; formula?: FormulaDetail };
```

Change `describeError`'s return type to `{ error: string; layerIndex?: number; property?: string; formula?: FormulaDetail }` and, in the `FormulaError` branch, add `formula: { message: err.message, start: err.start, end: err.end }` to the returned object. Nothing else changes (`computeFrame` already spreads `describeError`).

- [ ] **Step 4: Run web tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: pass (139 web tests).

- [ ] **Step 5: Commit**

```bash
git add packages/web/src/evaluate.ts packages/web/src/evaluate.test.ts
git commit -m "feat(web): pass the formula error message and range through computeFrame"
```

---

### Task 3: Install CodeMirror and make jsdom able to host it

**Files:**
- Modify: `packages/web/package.json`, `pnpm-lock.yaml`, `packages/web/src/test/setup.ts`
- Create: `packages/web/src/editor/smoke.test.ts` (deleted again at the end of this task)

- [ ] **Step 1: Install**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web add @codemirror/state @codemirror/view @codemirror/autocomplete @codemirror/lint @codemirror/commands < /dev/null`
Expected: the five packages (version 6.x) appear in `packages/web/package.json` dependencies. Note the installed versions for the findings doc.

- [ ] **Step 2: Write a smoke test** `packages/web/src/editor/smoke.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { EditorState } from "@codemirror/state";
import { EditorView } from "@codemirror/view";

describe("CodeMirror in jsdom", () => {
  it("mounts, edits and destroys", () => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);
    const view = new EditorView({ parent, state: EditorState.create({ doc: "abc" }) });
    view.dispatch({ changes: { from: 3, insert: "d" } });
    expect(view.state.doc.toString()).toBe("abcd");
    expect(parent.querySelector(".cm-content")?.textContent).toBe("abcd");
    view.destroy();
    parent.remove();
  });
});
```

- [ ] **Step 3: Run it**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/editor/smoke.test.ts < /dev/null`
Expected: either PASS, or FAIL with an error such as `getClientRects is not a function`. If it fails, add the missing stubs to `src/test/setup.ts` (below) and re-run until it passes; stub only what the error names.

- [ ] **Step 4: Add the stubs** to `packages/web/src/test/setup.ts` (keep the existing content)

```ts
// CodeMirror measures text with Range geometry that jsdom does not implement.
const emptyRect = { x: 0, y: 0, width: 0, height: 0, top: 0, right: 0, bottom: 0, left: 0, toJSON: () => ({}) } as DOMRect;
const noRects = { length: 0, item: () => null, [Symbol.iterator]: function* () {} } as unknown as DOMRectList;
Range.prototype.getBoundingClientRect = () => emptyRect;
Range.prototype.getClientRects = () => noRects;
```

- [ ] **Step 5: Verify, then delete the smoke test**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null`
Expected: all pass (including the smoke test). Then `git rm -f packages/web/src/editor/smoke.test.ts` (the real editor tests in Task 6 cover this).

- [ ] **Step 6: Commit**

```bash
git add packages/web/package.json pnpm-lock.yaml packages/web/src/test/setup.ts
git commit -m "chore(web): add CodeMirror 6 and the jsdom stubs it needs"
```

**As built:** installed @codemirror/state 6.7.6, view 6.44.2, autocomplete 6.20.4, lint 6.9.8, commands 6.11.2. The smoke test passed in jsdom even before any stub was added (mount, dispatch, destroy do not hit Range geometry). The Step 4 stubs were added anyway, as written, for the later tasks (selection, tooltips, lint), which are likely to measure text; they have not yet been shown to be required (Task 7 later showed they are: see its note).

---

### Task 4: Token scanning and highlighting

**Files:**
- Create: `packages/web/src/editor/formulaContext.ts`, `scan.ts`, `scan.test.ts`, `highlight.ts`

- [ ] **Step 1: Create** `packages/web/src/editor/formulaContext.ts`

```ts
import { StateEffect } from "@codemirror/state";

/** What a formula can use besides the fixed names: depends on the grid and the sliders. */
export interface FormulaContext {
  /** True on hex grids, where `q` and `s` exist. */
  hex: boolean;
  /** Slider names. */
  sliders: string[];
}

/** Dispatched when the context changes, so decorations are rebuilt. */
export const contextChanged = StateEffect.define<null>();
```

- [ ] **Step 2: Write the failing test** `packages/web/src/editor/scan.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { classify, scanFormula } from "./scan";

const ctx = { hex: false, sliders: ["k1"] };

describe("scanFormula", () => {
  it("classifies functions, variables, sliders and constants with offsets", () => {
    expect(scanFormula("sin(x) * k1 + pi", ctx)).toEqual([
      { from: 0, to: 3, kind: "function" },
      { from: 4, to: 5, kind: "variable" },
      { from: 9, to: 11, kind: "slider" },
      { from: 14, to: 16, kind: "constant" },
    ]);
  });

  it("finds numbers, including decimals and exponents", () => {
    expect(scanFormula("0.5 + 2e3", ctx)).toEqual([
      { from: 0, to: 3, kind: "number" },
      { from: 6, to: 9, kind: "number" },
    ]);
  });

  it("only treats q and s as variables on hex grids", () => {
    expect(scanFormula("q + s", ctx)).toEqual([]);
    expect(scanFormula("q + s", { ...ctx, hex: true })).toEqual([
      { from: 0, to: 1, kind: "variable" },
      { from: 4, to: 5, kind: "variable" },
    ]);
  });

  it("does not style a function name that is not called, or an unknown name", () => {
    expect(scanFormula("sin + nope", ctx)).toEqual([]);
  });

  it("allows a space before the call parenthesis", () => {
    expect(scanFormula("sin (x)", ctx)[0]).toEqual({ from: 0, to: 3, kind: "function" });
  });

  it("does not match prototype names", () => {
    expect(classify("constructor", false, ctx)).toBeNull();
    expect(classify("toString", true, ctx)).toBeNull();
  });
});
```

- [ ] **Step 3: Run to verify failure**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/editor/scan.test.ts < /dev/null`
Expected: FAIL, cannot resolve `./scan`.

- [ ] **Step 4: Implement** `packages/web/src/editor/scan.ts`

```ts
import { BUILTIN_VARIABLES, CONSTANT_VALUES, FUNCTION_ARITY, HEX_VARIABLES } from "@gcc/core";
import type { FormulaContext } from "./formulaContext";

export type TokenKind = "number" | "function" | "constant" | "variable" | "slider";
export interface Span { from: number; to: number; kind: TokenKind }

// Group 1: a number. Group 2: a name.
const TOKEN = /(\d+\.?\d*(?:[eE][+-]?\d+)?|\.\d+(?:[eE][+-]?\d+)?)|([A-Za-z_][A-Za-z0-9_]*)/g;

/** What a name means in a formula, or null if it is not known here. `calledLikeFunction`: the next non-space character is `(`. */
export function classify(name: string, calledLikeFunction: boolean, ctx: FormulaContext): TokenKind | null {
  if (calledLikeFunction && Object.hasOwn(FUNCTION_ARITY, name)) return "function";
  if (Object.hasOwn(CONSTANT_VALUES, name)) return "constant";
  if (BUILTIN_VARIABLES.includes(name) || (ctx.hex && HEX_VARIABLES.includes(name))) return "variable";
  if (ctx.sliders.includes(name)) return "slider";
  return null;
}

/** Styled ranges of a formula, in order. Unknown names get no span. */
export function scanFormula(text: string, ctx: FormulaContext): Span[] {
  const spans: Span[] = [];
  for (const m of text.matchAll(TOKEN)) {
    const from = m.index as number;
    const to = from + m[0].length;
    if (m[1] !== undefined) {
      spans.push({ from, to, kind: "number" });
      continue;
    }
    const kind = classify(m[0], /^\s*\(/.test(text.slice(to)), ctx);
    if (kind) spans.push({ from, to, kind });
  }
  return spans;
}
```

- [ ] **Step 5: Implement** `packages/web/src/editor/highlight.ts`

```ts
import { RangeSetBuilder, type Extension } from "@codemirror/state";
import { Decoration, ViewPlugin, type DecorationSet, type EditorView, type ViewUpdate } from "@codemirror/view";
import { contextChanged, type FormulaContext } from "./formulaContext";
import { scanFormula } from "./scan";

function build(view: EditorView, ctx: FormulaContext): DecorationSet {
  const builder = new RangeSetBuilder<Decoration>();
  for (const s of scanFormula(view.state.doc.toString(), ctx)) {
    builder.add(s.from, s.to, Decoration.mark({ class: `cm-fx-${s.kind}` }));
  }
  return builder.finish();
}

/** Colours numbers, functions, constants, variables and slider names. `getContext` is read on every rebuild. */
export function formulaHighlight(getContext: () => FormulaContext): Extension {
  return ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      constructor(view: EditorView) {
        this.decorations = build(view, getContext());
      }
      update(u: ViewUpdate) {
        if (u.docChanged || u.transactions.some((tr) => tr.effects.some((e) => e.is(contextChanged)))) {
          this.decorations = build(u.view, getContext());
        }
      }
    },
    { decorations: (v) => v.decorations },
  );
}
```

- [ ] **Step 6: Run tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: pass (145 web tests).

- [ ] **Step 7: Commit**

```bash
git add packages/web/src/editor
git commit -m "feat(web): scan formulas into styled tokens and highlight them"
```

---

### Task 5: Autocomplete and hover help

**Files:**
- Create: `packages/web/src/editor/completions.ts`, `completions.test.ts`, `hover.ts`, `hover.test.ts`

- [ ] **Step 1: Write the failing tests**

`packages/web/src/editor/completions.test.ts`:

```ts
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
});
```

`packages/web/src/editor/hover.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { CONSTANT_DOCS, FUNCTION_DOCS, VARIABLE_DOCS } from "@gcc/core";
import { describeWord } from "./hover";

const ctx = { hex: false, sliders: ["k1"] };

describe("describeWord", () => {
  it("describes functions only when they are called", () => {
    expect(describeWord("sin", true, ctx)).toBe(`${FUNCTION_DOCS.sin.signature}: ${FUNCTION_DOCS.sin.description}`);
    expect(describeWord("sin", false, ctx)).toBeNull();
  });
  it("describes variables, constants and sliders", () => {
    expect(describeWord("x", false, ctx)).toBe(`x: ${VARIABLE_DOCS.x}`);
    expect(describeWord("pi", false, ctx)).toBe(`pi = 3.14159: ${CONSTANT_DOCS.pi}`);
    expect(describeWord("k1", false, ctx)).toBe("k1: slider");
  });
  it("says q and s need a hex grid", () => {
    expect(describeWord("q", false, ctx)).toBe("q: only available on hex grids");
    expect(describeWord("q", false, { ...ctx, hex: true })).toBe(`q: ${VARIABLE_DOCS.q}`);
  });
  it("has nothing to say about unknown names", () => {
    expect(describeWord("nope", false, ctx)).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/editor < /dev/null`
Expected: FAIL, cannot resolve `./completions` and `./hover`.

- [ ] **Step 3: Implement** `packages/web/src/editor/completions.ts`

```ts
import type { Completion, CompletionContext, CompletionResult, CompletionSource } from "@codemirror/autocomplete";
import { BUILTIN_VARIABLES, CONSTANT_DOCS, FUNCTION_DOCS, HEX_VARIABLES, VARIABLE_DOCS } from "@gcc/core";
import type { FormulaContext } from "./formulaContext";

/** Everything a formula can name right now. */
export function formulaCompletions(ctx: FormulaContext): Completion[] {
  const options: Completion[] = [];
  for (const [name, doc] of Object.entries(FUNCTION_DOCS)) {
    options.push({ label: name, type: "function", detail: doc.signature, info: doc.description, apply: `${name}(` });
  }
  for (const [name, text] of Object.entries(CONSTANT_DOCS)) {
    options.push({ label: name, type: "constant", info: text });
  }
  const variables = [...BUILTIN_VARIABLES, ...(ctx.hex ? HEX_VARIABLES : [])];
  for (const name of variables) options.push({ label: name, type: "variable", info: VARIABLE_DOCS[name] });
  for (const name of ctx.sliders) options.push({ label: name, type: "variable", detail: "slider" });
  return options;
}

const WORD = /[A-Za-z_][A-Za-z0-9_]*/;

/** CodeMirror completion source. `getContext` is read on every request, so it always sees the current grid and sliders. */
export function formulaCompletionSource(getContext: () => FormulaContext): CompletionSource {
  return (cc: CompletionContext): CompletionResult | null => {
    const word = cc.matchBefore(WORD);
    if (!word) return cc.explicit ? { from: cc.pos, options: formulaCompletions(getContext()) } : null;
    // The "e" in "2e3" is part of a number, not a name.
    if (word.from > 0 && /[\d.]/.test(cc.state.doc.sliceString(word.from - 1, word.from))) return null;
    return { from: word.from, options: formulaCompletions(getContext()), validFor: /^[A-Za-z_][A-Za-z0-9_]*$/ };
  };
}
```

- [ ] **Step 4: Implement** `packages/web/src/editor/hover.ts`

```ts
import type { Extension } from "@codemirror/state";
import { hoverTooltip } from "@codemirror/view";
import { CONSTANT_DOCS, CONSTANT_VALUES, FUNCTION_DOCS, HEX_VARIABLES, VARIABLE_DOCS } from "@gcc/core";
import type { FormulaContext } from "./formulaContext";
import { classify } from "./scan";

/** One line of help for a name in a formula, or null when there is nothing to say. */
export function describeWord(name: string, calledLikeFunction: boolean, ctx: FormulaContext): string | null {
  const kind = classify(name, calledLikeFunction, ctx);
  if (kind === "function") return `${FUNCTION_DOCS[name].signature}: ${FUNCTION_DOCS[name].description}`;
  if (kind === "constant") return `${name} = ${Number(CONSTANT_VALUES[name].toPrecision(6))}: ${CONSTANT_DOCS[name]}`;
  if (kind === "variable") return `${name}: ${VARIABLE_DOCS[name]}`;
  if (kind === "slider") return `${name}: slider`;
  if (HEX_VARIABLES.includes(name)) return `${name}: only available on hex grids`;
  return null;
}

/** Hover help for the name under the pointer. */
export function formulaHover(getContext: () => FormulaContext): Extension {
  return hoverTooltip((view, pos) => {
    const range = view.state.wordAt(pos);
    if (!range) return null;
    const text = view.state.doc.toString();
    const message = describeWord(text.slice(range.from, range.to), /^\s*\(/.test(text.slice(range.to)), getContext());
    if (!message) return null;
    return {
      pos: range.from,
      end: range.to,
      above: true,
      create: () => {
        const dom = document.createElement("div");
        dom.className = "cm-fx-hover";
        dom.textContent = message;
        return { dom };
      },
    };
  });
}
```

- [ ] **Step 5: Run tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: pass (about 155 web tests).

- [ ] **Step 6: Commit**

```bash
git add packages/web/src/editor
git commit -m "feat(web): formula autocomplete source and hover help"
```

---

### Task 6: The FormulaEditor component

**Files:**
- Create: `packages/web/src/editor/theme.ts`, `packages/web/src/components/FormulaEditor.tsx`, `packages/web/src/components/FormulaEditor.test.tsx`, `packages/web/src/test/editors.ts`

- [ ] **Step 1: Create the test helpers** `packages/web/src/test/editors.ts`

```ts
import { act } from "@testing-library/react";
import { EditorView } from "@codemirror/view";

/** The CodeMirror view behind an editor element (the textbox or any element inside it). */
export function viewOf(el: Element): EditorView {
  const view = EditorView.findFromDOM(el.closest(".cm-editor") as HTMLElement);
  if (!view) throw new Error("Not a CodeMirror editor");
  return view;
}

/** Replace the whole text, as typing would. */
export function setFormulaText(el: Element, text: string): void {
  const view = viewOf(el);
  act(() => {
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: text }, userEvent: "input.type" });
  });
}

export function formulaText(el: Element): string {
  return viewOf(el).state.doc.toString();
}

/** The grey default shown while a formula is empty. */
export function placeholderOf(el: Element): string {
  return el.closest(".cm-editor")?.querySelector(".cm-placeholder")?.textContent ?? "";
}
```

If `EditorView.findFromDOM` rejects the element you pass in jsdom, adapt `viewOf` (the doc says it accepts the editor or content element); keep the helper API unchanged.

- [ ] **Step 2: Write the failing test** `packages/web/src/components/FormulaEditor.test.tsx`

```tsx
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { forEachDiagnostic } from "@codemirror/lint";
import { FormulaEditor } from "./FormulaEditor";
import { formulaText, placeholderOf, setFormulaText, viewOf } from "../test/editors";

const ctx = { hex: false, sliders: ["k1"] };

function setup(over: Partial<React.ComponentProps<typeof FormulaEditor>> = {}) {
  const onChange = vi.fn();
  const props = { id: "f1", label: "size", value: "0.5", placeholder: "0.5", context: ctx, onChange, ...over };
  const view = render(<FormulaEditor {...props} />);
  return { onChange, props, ...view, box: () => screen.getByRole("textbox", { name: "size" }) };
}

const diagnostics = (box: Element) => {
  const out: { from: number; to: number; message: string }[] = [];
  forEachDiagnostic(viewOf(box).state, (d, from, to) => out.push({ from, to, message: d.message }));
  return out;
};

describe("FormulaEditor", () => {
  it("shows the value in a labelled single-line textbox", () => {
    const { box } = setup({ value: "sin(x)", describedBy: "help-1" });
    expect(formulaText(box())).toBe("sin(x)");
    expect(box().getAttribute("aria-multiline")).toBe("false");
    expect(box().getAttribute("aria-describedby")).toBe("help-1");
    expect(box().id).toBe("f1");
  });

  it("shows the default as a placeholder only while empty", () => {
    const { box } = setup({ value: "", placeholder: "200" });
    expect(placeholderOf(box())).toBe("200");
  });

  it("calls onChange when the user edits, but not for value changes from outside", () => {
    const { box, onChange, rerender, props } = setup();
    setFormulaText(box(), "0.7");
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("0.7");
    rerender(<FormulaEditor {...props} value="0.9" />);
    expect(formulaText(box())).toBe("0.9");
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("keeps the text on one line", () => {
    const { box } = setup();
    setFormulaText(box(), "1 +\n2");
    expect(formulaText(box())).toBe("1 + 2");
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(formulaText(box())).toBe("1 + 2");
  });

  it("marks the invalid editor and shows the error range as a diagnostic", () => {
    const { box, rerender, props } = setup({ value: "1 + nope" });
    rerender(<FormulaEditor {...props} value="1 + nope" invalid diagnostic={{ message: "Unknown variable 'nope'", start: 4, end: 8 }} />);
    expect(box().getAttribute("aria-invalid")).toBe("true");
    expect(diagnostics(box())).toEqual([{ from: 4, to: 8, message: "Unknown variable 'nope'" }]);
    rerender(<FormulaEditor {...props} value="1 + nope" />);
    expect(box().getAttribute("aria-invalid")).toBeNull();
    expect(diagnostics(box())).toEqual([]);
  });

  it("widens a zero-width error to one character and keeps it inside the text", () => {
    const { box } = setup({ value: "1 +", diagnostic: { message: "Unexpected end", start: 3, end: 3 }, invalid: true });
    const [d] = diagnostics(box());
    expect(d.from).toBeLessThanOrEqual(3);
    expect(d.to).toBe(3);
    expect(d.to).toBeGreaterThan(d.from);
  });

  it("can be disabled", () => {
    const { box } = setup({ disabled: true });
    expect(box().getAttribute("aria-disabled")).toBe("true");
    expect(box().getAttribute("contenteditable")).toBe("false");
  });

  it("highlights known names", () => {
    const { container } = setup({ value: "sin(x) * k1" });
    expect(container.querySelector(".cm-fx-function")?.textContent).toBe("sin");
    expect(container.querySelector(".cm-fx-slider")?.textContent).toBe("k1");
  });

  it("rebuilds highlighting when the context changes", () => {
    const { container, rerender, props } = setup({ value: "k1" });
    expect(container.querySelector(".cm-fx-slider")).not.toBeNull();
    rerender(<FormulaEditor {...props} value="k1" context={{ hex: false, sliders: [] }} />);
    expect(container.querySelector(".cm-fx-slider")).toBeNull();
  });

  it("destroys the view on unmount", () => {
    const { box, unmount } = setup();
    const view = viewOf(box());
    const spy = vi.spyOn(view, "destroy");
    unmount();
    expect(spy).toHaveBeenCalled();
  });
});
```

Note: a zero-width error at the end of "1 +" (start 3, end 3, doc length 3) must become from 2, to 3: when `to` would pass the end of the text, move `from` back instead.

- [ ] **Step 3: Run to verify failure**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/components/FormulaEditor.test.tsx < /dev/null`
Expected: FAIL, cannot resolve `./FormulaEditor`.

- [ ] **Step 4: Implement the theme** `packages/web/src/editor/theme.ts`

```ts
import { EditorView } from "@codemirror/view";

/** Dark look that matches the Tailwind inputs, plus the token colours used by `highlight.ts`. */
export const formulaTheme = EditorView.theme(
  {
    "&": { backgroundColor: "transparent", color: "inherit", fontSize: "inherit" },
    "&.cm-focused": { outline: "none" },
    ".cm-scroller": { overflowX: "auto", fontFamily: "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace", lineHeight: "1.4" },
    ".cm-content": { padding: "4px 8px", caretColor: "#e5e5e5" },
    ".cm-line": { padding: "0" },
    ".cm-placeholder": { color: "#737373" },
    ".cm-fx-number": { color: "#fbbf24" },
    ".cm-fx-function": { color: "#7dd3fc" },
    ".cm-fx-constant": { color: "#c4b5fd" },
    ".cm-fx-variable": { color: "#86efac" },
    ".cm-fx-slider": { color: "#f9a8d4" },
    ".cm-tooltip": { backgroundColor: "#171717", color: "#e5e5e5", border: "1px solid #404040", borderRadius: "4px" },
    ".cm-fx-hover": { padding: "2px 6px", maxWidth: "28rem", fontSize: "12px" },
    ".cm-tooltip-autocomplete > ul > li[aria-selected]": { backgroundColor: "#0369a1", color: "#fff" },
    ".cm-completionDetail": { color: "#a3a3a3", marginLeft: "0.75em", fontStyle: "normal" },
    ".cm-completionInfo": { padding: "2px 6px", maxWidth: "24rem", fontSize: "12px" },
    ".cm-diagnostic": { padding: "2px 6px", fontSize: "12px", borderLeft: "3px solid #ef4444" },
  },
  { dark: true },
);
```

- [ ] **Step 5: Implement** `packages/web/src/components/FormulaEditor.tsx`

```tsx
import { useEffect, useRef } from "react";
import { autocompletion } from "@codemirror/autocomplete";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { setDiagnostics } from "@codemirror/lint";
import { Annotation, Compartment, EditorState, Prec, type Extension } from "@codemirror/state";
import { EditorView, keymap, placeholder as cmPlaceholder } from "@codemirror/view";
import { formulaCompletionSource } from "../editor/completions";
import { contextChanged, type FormulaContext } from "../editor/formulaContext";
import { formulaHighlight } from "../editor/highlight";
import { formulaHover } from "../editor/hover";
import { formulaTheme } from "../editor/theme";

export interface FormulaDiagnostic { message: string; start: number; end: number }

interface Props {
  /** DOM id of the editable element. */
  id: string;
  /** Accessible name. */
  label: string;
  describedBy?: string;
  value: string;
  placeholder: string;
  disabled?: boolean;
  invalid?: boolean;
  /** Where the current formula error is, shown as an underline with a message. */
  diagnostic?: FormulaDiagnostic | null;
  context: FormulaContext;
  onChange: (text: string) => void;
}

/** Marks changes that came from the `value` prop, so they are not reported back through `onChange`. */
const External = Annotation.define<boolean>();

/** A pasted newline becomes a space: a formula is one line. */
const singleLine = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.newDoc.lines <= 1) return tr;
  const text = tr.newDoc.toString().replace(/\r?\n/g, " ");
  return [{ changes: { from: 0, to: tr.startState.doc.length, insert: text }, selection: { anchor: Math.min(tr.newSelection.main.head, text.length) }, userEvent: "input.paste" }];
});

function attributes(p: Pick<Props, "id" | "label" | "describedBy" | "invalid" | "disabled">): Extension {
  const attrs: Record<string, string> = {
    id: p.id,
    "aria-label": p.label,
    "aria-multiline": "false",
    spellcheck: "false",
    autocorrect: "off",
    autocapitalize: "off",
  };
  if (p.describedBy) attrs["aria-describedby"] = p.describedBy;
  if (p.invalid) attrs["aria-invalid"] = "true";
  if (p.disabled) attrs["aria-disabled"] = "true";
  return EditorView.contentAttributes.of(attrs);
}

const editable = (disabled?: boolean): Extension => [EditorView.editable.of(!disabled), EditorState.readOnly.of(!!disabled)];

export function FormulaEditor(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const latest = useRef(props);
  latest.current = props;
  const compartments = useRef({ attrs: new Compartment(), editable: new Compartment() });

  // Create the view once. Everything that changes later is pushed in by the effects below.
  useEffect(() => {
    const p = latest.current;
    const view = new EditorView({
      parent: host.current as HTMLElement,
      state: EditorState.create({
        doc: p.value,
        extensions: [
          singleLine,
          history(),
          Prec.high(keymap.of([{ key: "Enter", run: () => true }])),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          autocompletion({ override: [formulaCompletionSource(() => latest.current.context)], icons: false }),
          formulaHighlight(() => latest.current.context),
          formulaHover(() => latest.current.context),
          cmPlaceholder(p.placeholder),
          formulaTheme,
          compartments.current.attrs.of(attributes(p)),
          compartments.current.editable.of(editable(p.disabled)),
          EditorView.updateListener.of((u) => {
            if (u.docChanged && !u.transactions.some((tr) => tr.annotation(External))) {
              latest.current.onChange(u.state.doc.toString());
            }
          }),
        ],
      }),
    });
    viewRef.current = view;
    return () => {
      view.destroy();
      viewRef.current = null;
    };
  }, []);

  // The text from outside (a preset, Apply JSON, another layer).
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const current = view.state.doc.toString();
    if (current !== props.value) {
      view.dispatch({ changes: { from: 0, to: current.length, insert: props.value }, annotations: External.of(true) });
    }
  }, [props.value]);

  useEffect(() => {
    viewRef.current?.dispatch({
      effects: compartments.current.attrs.reconfigure(attributes(props)),
    });
  }, [props.id, props.label, props.describedBy, props.invalid, props.disabled]);

  useEffect(() => {
    viewRef.current?.dispatch({ effects: compartments.current.editable.reconfigure(editable(props.disabled)) });
  }, [props.disabled]);

  // Tell the highlighter when the sliders or the grid kind changed.
  const contextKey = `${props.context.hex}|${props.context.sliders.join("\u0000")}`;
  useEffect(() => {
    viewRef.current?.dispatch({ effects: contextChanged.of(null) });
  }, [contextKey]);

  // The formula error as a diagnostic. A zero-width error is widened to one character inside the text.
  const d = props.diagnostic;
  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    const length = view.state.doc.length;
    const diagnostics = [];
    if (d && length > 0) {
      let from = Math.min(Math.max(d.start, 0), length);
      let to = Math.min(Math.max(d.end, from), length);
      if (to === from) {
        if (to < length) to += 1;
        else from -= 1;
      }
      diagnostics.push({ from, to, severity: "error" as const, message: d.message });
    }
    view.dispatch(setDiagnostics(view.state, diagnostics));
  }, [d?.message, d?.start, d?.end, props.value]);

  return (
    <div
      ref={host}
      className={`min-w-0 rounded border bg-neutral-900 focus-within:ring-2 focus-within:ring-sky-500 ${
        props.invalid ? "border-red-500" : "border-neutral-700"
      } ${props.disabled ? "opacity-40" : ""}`}
    />
  );
}
```

Notes: the assignment `latest.current = props` during render is intentional (the extensions read it lazily). If the project's lint rules or React's strict mode object, move it into a `useLayoutEffect` with no deps instead. The `[d?.message, ...]` dependency list is deliberate; add an `// eslint-disable-next-line` only if a linter is configured (none is today).

- [ ] **Step 6: Run the new tests, then everything**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/components/FormulaEditor.test.tsx < /dev/null && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: pass. If a jsdom limit blocks one assertion (for example highlight spans are not rendered because the viewport has zero height), do not delete it: assert the same behaviour through `viewOf(box).state` or `scanFormula` instead, and note it under "As built".

- [ ] **Step 7: Commit**

```bash
git add packages/web/src
git commit -m "feat(web): CodeMirror FormulaEditor with highlighting, completion, hover and error markers"
```

**As built:** the component, theme and helpers are as written, with these changes. (1) The `singleLine` filter copies the `External` annotation onto its replacement transaction, otherwise an outside value containing a newline would have been echoed through `onChange`. (2) Three tests were added: outside newline value is not echoed; caret, focus and view identity survive the parent echoing a typed value back; the whole lifecycle under `<StrictMode>` (one live view, no echo, destroyed on unmount). The app does not use StrictMode today (`main.tsx` renders `<App />` directly) but the effects are safe under it. (3) The implementation was written before the test run, so the "fails for the stated reason" step was not observed separately. (4) The jsdom `Range` stubs from Task 3 were removed from `test/setup.ts`: all 167 web tests pass without them (no errors in the output). Restore them if a later task's test fails on `getClientRects`.

**As built (review fixes):** outside value changes (the sync effect and the `singleLine` replacement of an outside transaction) carry `Transaction.addToHistory.of(false)`, so undo never reverts to a pre-outside text; the initial doc has its newlines replaced by a space; Shift-Enter and Mod-Enter are swallowed like Enter (Enter still accepts an open completion, because the autocomplete keymap has higher precedence); `latest.current = props` moved into a `useLayoutEffect` declared first; the diagnostic effect skips the dispatch when there are none and none were set (tracked by a ref). Tests added for each, plus the zero-width/clamp/empty diagnostic cases, `disabled` toggling and the `hex` context change. The Enter tests run the keymap through `runScopeHandlers`. The completion test must wait over 120ms after the popup opens, because CodeMirror ignores accepts in the first 75ms. Mod-Enter is tested with ctrlKey only (jsdom is not a Mac).

---

### Task 7: Use the editor in the layer panel and migrate the tests

**Files:**
- Modify: `packages/web/src/components/LayerEditor.tsx`, `packages/web/src/components/layers.test.tsx`, `packages/web/src/components/panels.test.tsx`, and any other test that reads or types into a formula field (`grep -rn "getByLabelText(\"\(size\|fillHue\|fillSat\|fillLight\|fillAlpha\|strokeHue\|strokeSat\|strokeLight\|strokeAlpha\|strokeWidth\|strokeAlign\|rotation\|sides\|visible\)\")" packages/web/src`)

- [ ] **Step 1: Update `LayerEditor.tsx`**

Replace the `error` prop type with `{ layerIndex?: number; property?: string; formula?: { message: string; start: number; end: number } } | null`. Import `useMemo`, `FormulaEditor`. Add, before the early return for "no layers" is NOT allowed (hooks), so compute the context without a hook:

```tsx
const context = { hex: state.gridKind !== "square", sliders: state.sliders.map((s) => s.name) };
```

(`FormulaEditor` reads `context` lazily and keys its refresh on the joined content, so a fresh object each render is fine.)

Replace each row's `<label htmlFor=...>` and `<input ...>` with:

```tsx
<span title={`${p.description} (${p.unit})`}>{p.name}</span>
<span id={`${id}-help`} className="sr-only">{`${p.description} (${p.unit})`}</span>
<FormulaEditor
  id={id}
  label={p.name}
  describedBy={`${id}-help`}
  value={layer.formulas[p.name] ?? ""}
  placeholder={String(p.default)}
  disabled={p.name === "sides" && !usesSides}
  invalid={invalid}
  diagnostic={invalid ? error?.formula ?? null : null}
  context={context}
  onChange={(text) => dispatch({ type: "setFormula", index, property: p.name, text })}
/>
```

Keep the row's grid classes (`grid grid-cols-[7rem_1fr] items-center gap-2`); the sr-only span stays between the label and the editor as before.

- [ ] **Step 2: Migrate the tests**

Mapping (import helpers from `../test/editors`, which was added in Task 6):

| Old | New |
| --- | --- |
| `(x as HTMLInputElement).value` | `formulaText(x)` |
| `fireEvent.change(x, { target: { value: v } })` or `user.clear(x)` then `user.type(x, v)` | `setFormulaText(x, v)` (`""` to clear) |
| `(x as HTMLInputElement).placeholder` | `placeholderOf(x)` |
| `(x as HTMLInputElement).disabled` | `x.getAttribute("aria-disabled") === "true"` |
| `x.parentElement?.querySelector("label")` | the row's name `span`: use `x.closest(".grid")?.firstElementChild` and compare its `title` |

`getByLabelText("size")` keeps working (the editable element has `aria-label`). The test "keeps the same input elements when a layer moves" must now compare the CodeMirror content element (`screen.getByLabelText("size")`), which is still the same element if the React key is unchanged. Tests that checked `aria-invalid` keep their assertions. Add one new test to `layers.test.tsx`:

```tsx
it("underlines the failing part of the formula", async () => {
  render(<App />);
  const field = screen.getByLabelText("size");
  setFormulaText(field, "1 + nope");
  const found: { from: number; to: number }[] = [];
  forEachDiagnostic(viewOf(field).state, (_d, from, to) => found.push({ from, to }));
  expect(found).toEqual([{ from: 4, to: 8 }]);
  setFormulaText(field, "1 + 2");
  const after: unknown[] = [];
  forEachDiagnostic(viewOf(field).state, (d) => after.push(d));
  expect(after).toEqual([]);
});
```

(import `forEachDiagnostic` from `@codemirror/lint`).

- [ ] **Step 3: Run everything**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm test < /dev/null && pnpm typecheck < /dev/null && pnpm --filter @gcc/web build < /dev/null`
Expected: all pass; build succeeds (expect a larger bundle; note the size). Delete `packages/web/dist`. Test counts: no test may be deleted without an equivalent replacement.

- [ ] **Step 4: Quick browser look** (dev server on 5173): the layer panel shows coloured formulas; typing `nope` in `size` gives a red underline under `nope` and a red border; the status bar message still appears; the canvas bitmap vs rendered size are equal. Look at a screenshot.

- [ ] **Step 5: Commit**

```bash
git add packages/web/src
git commit -m "feat(web): use CodeMirror formula editors in the layer panel"
```

**As built:** (1) The jsdom `Range` stubs removed in Task 6 were restored in `test/setup.ts`: whole-app tests mount the editors and hover/measure timers threw `getClientRects is not a function`. (2) The failing field's `aria-describedby` is `<id>-help <id>-error` while invalid; `<span id="<id>-error" class="sr-only">Error: message</span>` is rendered only then (tab and tests added). (3) `FormulaEditor` is keyed by `layer-<id>-<property>` (the DOM id), so selecting another layer mounts that layer's editors with their own text, while moving a layer keeps the same elements. (4) Tests added: underline test (as written), error description test, per-layer text survives tab switching. `panels.test.tsx` had one more typed formula ("redraws with different geometry") that the plan's grep did not list; migrated. The placeholder test now clears the fields first, because CodeMirror shows the placeholder only while empty. Web tests: 180 (core 233). Production bundle: 1,236.82 kB (370.32 kB gzip).

---

### Task 8: Tab error text and slider value display

**Files:**
- Modify: `packages/web/src/components/LayerTabs.tsx`, `packages/web/src/components/SlidersPanel.tsx`, `packages/web/src/components/layers.test.tsx` (tab assertions), `packages/web/src/components/panels.test.tsx`

`aria-invalid` is not valid on `role="tab"` (final review of 3a). The red dot is `aria-hidden`, so screen readers get no hint on the tab itself.

- [ ] **Step 1: Write the failing tests**

In `layers.test.tsx`, find the test(s) that assert the error dot / tab `aria-invalid` and change them to:

```tsx
expect(tabEls()[0].getAttribute("aria-invalid")).toBeNull();
expect(tabEls()[0].textContent).toMatch(/has an error/);
```

In `panels.test.tsx` add:

```tsx
import { formatSliderValue } from "./SlidersPanel";

describe("formatSliderValue", () => {
  it("shows as many decimals as the step has", () => {
    expect(formatSliderValue(0.30000000000000004, 0.01)).toBe("0.30");
    expect(formatSliderValue(3, 1)).toBe("3");
    expect(formatSliderValue(0.5, 0.25)).toBe("0.50");
    expect(formatSliderValue(0.5, 1e-7)).toBe("0.500000");
  });
});
```

Also adjust any test that reads the tab names via `textContent` (for example a `tabs()` helper) so the hidden suffix does not break it when no error is present (it only appears on error).

- [ ] **Step 2: Run to verify failure**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/components < /dev/null`
Expected: FAIL (`has an error` missing, `formatSliderValue` missing).

- [ ] **Step 3: Implement**

`LayerTabs.tsx`: remove the `aria-invalid` attribute from the tab button; inside the button, after the red dot, add `{errorLayerIndex === i && <span className="sr-only"> (has an error)</span>}`.

`SlidersPanel.tsx`: add and export

```ts
/** A slider value with as many decimals as its step, so 0.30000000000000004 shows as 0.30. */
export function formatSliderValue(value: number, step: number): string {
  const s = String(step);
  const exp = /e-(\d+)$/.exec(s);
  const decimals = Math.min(6, exp ? Number(exp[1]) : (s.split(".")[1]?.length ?? 0));
  return value.toFixed(decimals);
}
```

and render `{formatSliderValue(s.value, s.step)}` inside the `<output>` instead of `{s.value}` (widen it to `w-14`). Update any existing test that reads the output text.

- [ ] **Step 4: Run all**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm test < /dev/null && pnpm typecheck < /dev/null`
Expected: pass.

- [ ] **Step 5: Commit**

```bash
git add packages/web/src
git commit -m "fix(web): announce layer errors in the tab text; format slider values by step"
```

---

### Task 9: Browser verification and Phase 3b wrap-up

- [ ] **Step 1: Run everything.** `pnpm install --frozen-lockfile`, `pnpm test`, `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `dist` afterwards); `git status --short` empty.

- [ ] **Step 2: Verify in a real browser** (dev server on 5173). Check and describe honestly, with screenshots you actually look at:
  - Formulas in the layer panel are coloured: numbers, functions, constants, variables, sliders distinct. Placeholders show defaults in grey in empty fields.
  - Click a field and type `si`: a completion list appears with `sin` and `smoothstep` filtered correctly; Enter accepts `sin` and leaves the cursor after `sin(`. Ctrl-Space on an empty field lists everything. Escape closes it.
  - Square grid: `q`/`s` are not offered; switch to a hex grid: they are. Add a slider `k1`: it is offered and coloured; rename it: the colour and list follow.
  - Type `nope` in `size`: red underline under exactly `nope`; hovering it shows the message; the status bar shows the located text; the field has a red border; the tab has the red dot; the canvas keeps the last good image. Type `1 +`: the underline is on the last character. Fix it: everything clears.
  - Hover `sin` in a call: help text with signature appears; hover `x`, `pi`, a slider name.
  - Enter does not insert a line; pasting two lines gives one line with a space; Tab moves focus on to the next field; Ctrl-Z undoes typing.
  - Load each preset and Apply JSON: the fields update to the new text (no stale text), and are not reported as edits (the image matches the new formulas).
  - Move a layer earlier/later and switch tabs: each editor shows its own layer's text; focus is not lost while typing (type a long formula without the editor losing focus or the caret jumping).
  - Disabled `sides` on circle layers is greyed and not editable.
  - Slider value display shows decimals matching the step. Tab error text: layer tab announces "has an error" (check the accessibility snapshot).
  - Narrow right pane (drag the separator): long formulas scroll horizontally inside their field instead of clipping.
  - Typing latency: on a 100 x 100 grid typing stays responsive (note the feel); canvas bitmap and rendered sizes equal; no console errors besides the favicon 404.

- [ ] **Step 3: Update the design doc** `docs/plans/2026-12-02-generative-cell-canvas-design.md`.
  - Phases list: mark 3b done (with the branch name) and 4 next.
  - Add "Phase 3 decisions (editors)": CodeMirror 6 without a Lezer grammar (regex scan), names and docs live in core (`formula/names.ts`), error ranges flow through `computeFrame`, single-line behaviour (newline becomes space), hover and completion read the live context lazily.
  - Add "Phase 3b findings (carry into 4)": installed CodeMirror versions (from `package.json`), bundle size before and after, jsdom stubs needed, deviations from this plan (read the "As built" notes), and known limits (no comparison or step operators in the formula language, bracket auto-closing not enabled, completion popup not covered by automated tests, the 3a final-review follow-ups that remain: `parseDim` double warning, `useFrame` dummy fields, stale Scene JSON draft, `parseSceneJson` `__proto__`, no error boundary around `renderScene`).
  - In "Phase 3a findings" known limits, mark the "no syntax highlighting or autocomplete" and "aria-invalid on tab" items as addressed in 3b.

- [ ] **Step 4: Commit**

```bash
git add docs
git commit -m "docs: record Phase 3b decisions and findings"
```

Then run the final whole-branch review and finish the branch (merge, PR or keep) per the project workflow.

---

## Self-review (against the Phase 3b scope)

- Inline error markers at reported positions: Tasks 2, 6, 7. Zero-width and end-of-text errors handled and tested (Task 6).
- Autocomplete for variables (`x y u v r theta t`, `q s` on hex only), functions with arity (signature), constants, slider names: Tasks 1, 5, 6; hex rule tested in Task 5.
- Hover help from the registry: Tasks 1, 5 (`describeWord` tested; popup itself verified in the browser, Task 9).
- Syntax highlighting (listed as a 3a limit): Task 4.
- Slider UI polish: Task 8 (value display) plus slider names appearing in completion and highlight (Tasks 4-6). Anything larger is deferred.
- Tab ARIA follow-up from the 3a final review: Task 8.
- Types: `FormulaContext {hex, sliders}` (Task 4) is used identically in Tasks 5-7; `FormulaDetail {message,start,end}` (Task 2) matches `FormulaDiagnostic` (Task 6) structurally; helper names `viewOf`, `setFormulaText`, `formulaText`, `placeholderOf` are defined in Task 6 and used in Tasks 6-7.
- Not in this plan (deferred, tracked in the design doc): comparison/step functions, bracket auto-closing, debounced evaluation, the other 3a follow-ups.
