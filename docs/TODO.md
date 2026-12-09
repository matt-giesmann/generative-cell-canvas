# TODO and ideas

Items here are not scheduled. Each one needs its own brainstorm and plan before work starts. Known limits and review
follow-ups for finished phases live in `docs/plans/2026-12-02-generative-cell-canvas-design.md` (the "findings" sections).

## Required to finish MVP 1

- [ ] **Set up a remote git repository.** The repo has no remote yet (everything is local on `master`).
  - Create the remote (host to be decided), add it as `origin`, push `master`.
  - Check what must not be pushed first: `.npmrc` points at the public registry on purpose; the lockfile was regenerated
    against `registry.npmjs.org`.
  - Decide on CI at the same time (at least `pnpm install --frozen-lockfile`, `pnpm typecheck`, `pnpm test`).

## Small follow-ups (from Phase 5c-2)

- [ ] **Formula-error location text.** `live_get_state` / `live_screenshot` still append "(characters a-b)" after an engine
  message that already says "(at char 5)" or "(chars 0-44)". The `live_apply_edits` reply is already deduplicated;
  share that logic.
- [ ] **Outcome flag instead of warning-text match.** The web hook decides "the batch changed nothing" by matching the
  reducer's warning text; add a boolean to the agent outcome and use it.

## After MVP 1

- [ ] **Reference equations (shared, named formulas).** Several fields often need the same value, for example one noise
  function that drives a shape's size, its hue and its rotation. Today each field repeats the expression.
  Goal: define a formula once, give it a name, and reference it from any number of fields, with further operations on
  top (for example `n * 0.5 + 0.2` or `lerp(0.1, 0.9, n)` where `n` is the shared noise).
  Questions to settle in the brainstorm:
  - **Where definitions live.** A preset-level list of named definitions (`{ name, formula }`), possibly also per
    layer. Sliders are already named global constants; definitions would be named per-cell values.
  - **Evaluation.** Compute each definition once per cell and reuse it, so a shared noise call is cheaper than
    repeating it. Order definitions by dependency; allow definitions to use other definitions; detect cycles and report
    them as a normal formula error with a position.
  - **Naming.** Names must not clash with built-in variables, constants, functions or slider names (reuse the existing
    reserved-name checks). Rename and delete should say which fields still use a name.
  - **Preset format.** A new optional field in the preset schema means a schema version bump and a migration path
    (`migratePreset`); old presets must keep loading, and the shipped-preset fingerprint tests must stay unchanged.
  - **Editor.** A definitions panel next to the sliders; completion, highlighting and hover for the names in every
    formula editor; clear error underlines when a definition is broken.
  - **Other surfaces.** CLI `validate` and `render`, `@gcc/node`, the MCP tools and descriptions (including the formula
    guide), and the live-link edit operations (add, change and remove a definition) all need to understand it.
  - **Performance.** Check how it interacts with the known ~300 ms recompute at 100 x 100 (the Web Worker follow-up).
