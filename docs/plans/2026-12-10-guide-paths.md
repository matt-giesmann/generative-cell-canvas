# Guide paths Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Named guide paths whose per-cell distance, position and direction formulas can read.
**Architecture:** see `2026-12-10-guide-paths-design.md`. Core (`packages/core/src`: path.ts, preset/schema.ts, scene.ts, pipeline.ts, formula/names.ts), bridge (`edits.ts`, `editUsage.ts`), mcp, web.
**Tech Stack:** TypeScript, zod, React, Vitest. Per-file tests: `pnpm exec vitest run <files> < /dev/null`, check exit status directly.

### Task 1: Guide geometry (core)
- New `guides.ts` (+ tests): parse guide path data (reuse parsePath; allow open paths and several sub-paths; closed = ends with Z), flatten to segments in 0..1 coordinates, `computeGuideField(guide, cells, grid)` -> per cell `d` (signed, true geometry divided by min(grid.width, grid.height)), `t` (arc length 0..1 across the guide), `a` (direction radians, y down). Tests per the design. Commit `feat(core): guide path geometry`.

### Task 2: Preset, scene, pipeline
- `guides` in the preset schema (limits, names unique across sliders/equations/guides, collisions with generated variables refused), serialisation, scene spec, pipeline variables `<name>_d/_t/_a` computed once per cell and shared across layers via the equation cache, skipped when unused; variable help text in the editor name list. Shipped fingerprints unchanged; old presets load unchanged; export/import round trip. Commit `feat(core): guide paths in presets and formulas`.

### Task 3: Agent and web state
- Bridge `addGuide`/`setGuide`/`removeGuide` (name, path, newName for set), web reducer/state, agentEdits, summarize, Log labels, JSON scene import, `OP_NOTES`; the MCP reference picks them up; keep the `live_apply_edits` description under its 1,200-character cap (drop the duplicate op-name list if needed) and `tools/list` under its budget; report bytes. Commit `feat: addGuide, setGuide and removeGuide edit operations`.

### Task 4: Web UI
- Guides panel in Gen config (name, path text box, error with position, preview in an aspect-correct frame, starters diagonal/S-curve/circle/wave, remove), editor help/autocomplete lists the guide variables with the signed-distance note, rename handling of guide names in formulas if sliders/equations have it (follow the equation precedent or note the gap). Commit `feat(web): guides panel`.

### Task 5: Browser check and docs
- Playwright on own vite port 5199 (`--bypass-lock`): draw a guide, formulas using `_d`, `_t`, `_a` (size fade, hue along path, rotation along flow), closed circle signed distance and abs(), non-square and hex grids, errors, export/import/reload, spotlight/hide, 480 px width; timing at 100x100 with 2 guides. Fix bugs test-first. README, TODO (remove the guide item; add follow-ups: draw on canvas, point editing), design 'As built', root typecheck and tests (web `--maxWorkers=3`; mcp spawn flaky: rerun alone). Commit `docs: guide paths`. Controller merges.
