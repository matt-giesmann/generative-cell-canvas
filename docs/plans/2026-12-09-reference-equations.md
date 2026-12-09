# Reference equations Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Named shared formulas (reference equations) usable by every layer formula and by each other, with rename-with-rewrite in the web UI.

**Architecture:** Core compiles equations in dependency order and evaluates them once per cell into the shared scope; the preset gets an optional `equations` list; the web app gets an Equations panel; the agent gets three edit ops. Design: `docs/plans/2026-12-09-reference-equations-design.md` (read first).

**Tech Stack:** TypeScript, zod, mathjs (parse only), React 19 + CodeMirror, Vitest. Node 22.12+. Run tests as `pnpm exec vitest run <files> < /dev/null` inside the package and check the exit status directly (never pipe test output before `&&`). Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Use `fireEvent` for bulk clicks.

Baseline: branch `equations`, `pnpm test` green (core 330, bridge 93, node 64, cli 76, mcp 268+3 skipped, web 771), clean tree. Shipped-preset fingerprint tests must stay unchanged.

---

### Task 1: Core: `renameVariable` and variable usage

**Files:** `packages/core/src/formula/rename.ts` (+ test), `packages/core/src/formula/compile.ts` (+ test), export from `packages/core/src/index.ts`.
- `renameVariable(text, from, to): string` per the design (whole identifier tokens, skip calls and number parts, keep everything else).
- `compileFormula` result exposes the variables it reads (for example `fn.variables: ReadonlySet<string>` or `usedVariables(source)`), only names that are in `opts.variables`.
TDD. Commit `feat(core): renameVariable and the variables a formula uses`.

### Task 2: Core: equations in the pipeline and the preset

**Files:** `packages/core/src/pipeline.ts`, `scene.ts`, `preset/schema.ts`, their tests, `packages/node/src/*` if scenes are built there, `packages/core/src/index.ts`.
Add `equations?: { name, formula }[]` to the pipeline options and scene spec, the schema (`PRESET_LIMITS.equations = 32`), `serializePreset`, and the evaluation described in the design (dependency order, cycle error with position and equation name, name checks shared with sliders incl. cross-uniqueness, non-finite reporting). Add the equivalence test (equations vs pasted expressions give identical values) and a cycle, a self-reference, a clash, an unused equation and an old-preset test. `node`/`cli`/`mcp` suites must still pass. Commit `feat(core): reference equations in the pipeline and the preset`.

### Task 3: Web state, Log and frame plumbing

**Files:** `packages/web/src/state/editorState.ts`, `toPreset.ts`, `diffContent.ts`, `agentEdits.ts` (no ops yet), `evaluate.ts`, `useFrame.ts` (+ tests).
`EquationState { id, name, formula }`, `equations` in state, `CONTENT`, `pickContent`, frame input and `toSceneSpec`; actions `addEquation`, `updateEquation`, `removeEquation`, `renameEquation { id, name }` (validates name; rewrites uses in layer formulas and other equations with `renameVariable`; one action); load paths keep equations; the frame result error carries the equation name; `diffContent` reports equation changes (`Equation n: a -> b`, added, removed, renamed). Commit `feat(web): equations in the editor state, frame and change log`.

### Task 4: Equations panel and editor support

**Files:** new `components/EquationsPanel.tsx` (+ test), `FormulaEditor.tsx` completion/highlight context, `App.tsx` (Gen config tab, after Sliders), `StatusBar` text if needed, tests.
Panel per the design: name field with local draft (commit on Enter/blur, Escape cancels, inline error for invalid/duplicate), formula editor, Add/Remove (limit message at 32), `Used in:` / `Unused` line (token scan using the same tokenizer as `renameVariable`), error display. Equation and slider names in completion for layer and equation formulas (equations may reference earlier AND later ones; ordering is derived). Commit `feat(web): Equations panel with rename`.

### Task 5: Agent ops, MCP and docs of the language

**Files:** `packages/bridge/src/edits.ts` (+ tests), `packages/web/src/state/agentEdits.ts`, `bridge/summarize.ts`, handlers tests, `packages/mcp/src/server.ts`, `tools/live.ts`, pinned-list tests, `packages/mcp/README.md`, `get_formula_reference`/CLI `list` text if they describe variables.
`addEquation`, `setEquation` (newName rewrites uses like the web), `removeEquation`; 15 ops; limits; atomic; no-op detection; summaries. Raise the tools/list size budget only as far as needed and say so. Commit `feat: equation edit operations`.

### Task 6: Real-browser check, docs, merge point

Playwright (own server on 5199 with `--bypass-lock` if needed; never kill processes you did not start): add an equation `n = noise(u*4, v*4)`, use it in two layers' properties, see the canvas change; rename `n` to `wave` (uses rewritten, Log shows one entry, canvas unchanged); invalid and duplicate rename; cycle error shown on the row; delete a used equation (Used-in warning, uses error); completion lists equations; Export JSON contains `equations` and Import restores them; a preset without equations still loads; a large grid renders no slower than the inlined version (rough timing). Docs: README, MCP README, TODO (remove the reference-equations entry from the TODO, add "rewrite slider uses on slider rename" idea), the design doc "As built". Root `pnpm test`, `pnpm typecheck`, clean tree. Commit `docs: reference equations`. Do not merge or push (the controller does).
