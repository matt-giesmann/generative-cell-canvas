# Reference equations: design

Date: 2026-12-09. Status: approved in conversation; plan in `2026-12-09-reference-equations.md`.

## Goal

Named, shared formulas ("reference equations"): define a per-cell value once (for example one noise function) and use
it by name in any number of layer formulas and other equations, with further operations on top
(`0.2 + 0.6 * n`, `mix(0.1, 0.9, n)`).

## Decisions (user, 2026-12-09)

- Scope: preset-level, usable by all layers, like sliders.
- An equation may use anything a layer formula can (cell variables, sliders, functions) plus other equations.
- Renaming an equation in the web UI rewrites its uses everywhere.

## Language and evaluation (core)

- An equation is `{ name, formula }`. Names follow the slider name rules (plain identifier, not a reserved name) and must
  be unique across sliders and equations.
- `compileFormula` reports the variables a formula uses (new `variablesUsed` on the compiled function or a sibling
  helper), so the pipeline can order equations by dependency. A cycle (including self-reference) is a formula error
  pointing at the reference's position, attributed to the equation.
- Per cell: the equations are evaluated once, in dependency order, into the shared scope; layer properties then read
  them as ordinary variables. Compiled with the same function table and variable list (sliders + equation names).
- A non-finite equation result stays in scope as is (so every property that uses it falls back to its default through
  the existing non-finite handling); the pipeline also reports the equation through `onNonFinite`-style warning with
  the equation's name.
- Errors: `PipelineError` kind `"equation"` with the equation name (bad name, duplicate name, clash with a slider or
  a reserved name), and the compiler's `FormulaError` carries `equation` (like it carries `property` today).

## Preset format

- Optional `equations: [{ name, formula }]` on the preset, at most `PRESET_LIMITS.equations` (32) entries, formulas
  limited like layer formulas, strict objects. Optional, so old presets still load and `PRESET_VERSION` stays 1;
  shipped presets and their fingerprint tests are unchanged. `serializePreset` keeps key order stable and omits an
  empty list.

## Web app

- Editor state: `equations: { id, name, formula }[]`; actions `addEquation`, `updateEquation` (name and formula text),
  `removeEquation`, plus `renameEquation` (see below). They are content: they bump `revision`, appear in the preset,
  Export JSON, Scene JSON, the frame input and the Log tab (`Equation n: a -> b`, `Equation n added`).
- Equations panel next to Sliders in the Gen config tab: rows with a name field and a formula editor (same CodeMirror
  editor, completion and underlining as layer formulas), Add, Remove, and a line under each row: `Used in: layer 1 size,
  layer 2 fillHue` or `Unused`. The completion list and highlighting in every formula editor include equation names.
- Errors: an equation's error shows on its row and in the status bar (`equation n: ...`); the frame result carries the
  equation name like it carries the layer index and property today.
- **Rename (web UI):** the name field edits a local draft and commits on Enter or blur; Escape cancels. On commit with
  a valid, unique name the reducer's `renameEquation { id, name }` renames the equation AND rewrites every use in
  layer formulas and other equations in one action (one revision, one Log entry, one Undo step in the editor state's
  usual way). An invalid or duplicate name shows an inline message and changes nothing. The rewrite is a pure helper
  `renameVariable(text, from, to)` in core: it replaces whole identifier tokens only, skips function calls
  (identifier followed by `(`), identifier-like parts of numbers (`1e5`), and leaves spacing and everything else
  untouched. Sliders keep today's behaviour (a slider rename does not rewrite uses); the helper makes that a small
  follow-up.
- Delete: removing an equation that is still used is allowed; the uses then show "unknown variable" errors (the
  `Used in` line warned before).

## Agent, CLI, MCP

- Edit ops `addEquation { name, formula }`, `setEquation { name, newName?, formula? }` (a new name rewrites uses exactly
  like the web UI; at least one of newName or formula), `removeEquation { name }`: 15 ops in all, applied atomically
  with the others. The tool descriptions and READMEs follow `EDIT_OPS`; `live_get_state` carries equations through the
  preset JSON. The formula reference (`get_formula_reference`, `gcc-canvas list`) gets a short "equations" note.
- CLI `validate` and `render`, `@gcc/node` and the MCP preset tools need no code change beyond what the core gives
  them; docs and tests cover them.

## Out of scope

Equations with arguments (user-defined functions), per-layer equations, caching across frames, animation, rewriting
slider uses on slider rename.

## Testing

Core: schema, ordering, cycles, clashes, evaluation equals the inlined formula (a property test comparing a scene with
equations against the same scene with the expressions pasted in), non-finite handling, `renameVariable` cases
(`n`, `n2`, `1e5`, `f(n)`, `sin(n)`, `n*n`, spacing). Web: reducer, `toPreset`, Log diff, panel, rename commit/cancel/
invalid, completion. Bridge/MCP: ops and pinned lists. Real-browser check of the whole flow.

## As built

Implemented as designed (plan tasks 1-6). Deviations and notes:

- Names: an empty name, an invalid name (`1x`), a reserved name (`sin`), another equation's name and a slider's name each
  show their own inline message on the row and change nothing.
- The Used-in line lists properties in property order (`layer 1 fillHue, layer 1 size`) and other equations
  (`equation eq1`); a cycle shows `Circular reference: a -> b -> a` on the row and
  `equation b: Circular reference ... (chars 0-2)` in the status bar.
- Equations are evaluated per layer pass (properties of one layer share the result), so an equation used in several layers
  costs as much as pasting the expression into each layer. Follow-up in `docs/TODO.md`.
- Removing a row while its name draft is open commits the draft first (blur), then removes: no stuck draft.
- Loading a preset (shipped or saved) replaces the equations; presets without `equations` load unchanged.
- Test counts at the end: core 369, bridge 105, node 67, cli 76, mcp 270 (+3 skipped), web 837.
  The root `pnpm test` hit the known flaky `useAgentBridge` canUndo test once; the web package alone passed (837).

Real-browser check (Chromium via Playwright, own dev server):

- Add equation, `noise(u*4, v*4)` used in `size` and `fillHue`: canvas changes; Used-in lists both.
- Rename by Enter and by blur rewrites both uses; the canvas data was identical before and after; the Log shows ONE entry
  (`... and 2 more`). Escape cancels; `1x`, `sin`, a duplicate equation, a slider name and an empty name are refused.
- Cycle error on the row and in the status bar; deleting a used equation gives `Unknown variable` on the uses.
- Completion lists equations (`equation` detail), orange token colour and `eq1: equation` hover; popup fits at 480 px.
- Export JSON, Scene JSON contain `equations`; pasted import restores them; a shipped preset clears them.
- 100 x 100 grid, one noise equation in 3 properties vs the expression pasted in (Apply JSON to canvas change, rough,
  includes frame wait): equation about 220-280 ms, pasted about 240-330 ms; no slower.
- Bug found and fixed: at a 480 px window the Remove button of an equation row was clipped (name field would not
  shrink); the name input now has `min-w-0 shrink`.
- Not checked: cell-level performance profile; the narrow pane itself still scrolls horizontally (tab strip clipped), as before.
