# Grid size limits Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the 1..100 grid clamp with a soft warning and a measured hard ceiling on cell-layers.
**Architecture:** see `2026-12-10-grid-limits-design.md`. Usages: core `preset/schema.ts` (PRESET_LIMITS.cellLayers), bridge `limits.ts`/`edits.ts`/`protocol.ts`, cli `args.ts`/`commands/render.ts`, mcp `server.ts`/`tools/live.ts`/`testing/fakeTab.ts`, web `evaluate.ts` (`MAX_DIM`, `parseDim`), `state/editorState.ts`, `state/agentEdits.ts`, `state/toPreset.ts`, `bridge/handlers.ts`, `components/ExportImport.tsx`.
**Tech Stack:** TypeScript, zod, React, Vitest. Per-file tests: `pnpm exec vitest run <files> < /dev/null`, check exit status directly.

### Task 1: Measure (no commit of scripts)
- In Node (evaluateScene + render to @napi-rs/canvas) and in Chrome via Playwright (dev server on your own port with `--bypass-lock`; use performance.memory or measureUserAgentSpecificMemory where available): 1, 3 and 8 layers with `fbm(...,8)`, at 100x100 up to sizes whose cell-layers reach about 4,000,000. Record time per evaluation, peak heap, bytes per cell-layer. Apply the design's rule to pick the ceiling and the soft threshold, and write the table into the design doc ('Measurements'). Commit `docs: grid limit measurements`.

### Task 2: Ceiling and no clamp (core, bridge, cli, mcp, web state)
- Set `PRESET_LIMITS.cellLayers` to the chosen ceiling; sanity bound per side; remove the 100 clamp everywhere (web `parseDim`/`MAX_DIM`, bridge `maxGridSide`, CLI args, edit reference text, MCP descriptions). Apply the ceiling at every entry point (including addLayer and agent batches: atomic) with clear messages. Boundary tests per package. Keep `tools/list` under its budget (21,750) and the 1,200-char description cap; report bytes. Commit `feat: replace the grid size limit with a cell-layer ceiling`.

### Task 3: Soft warning (web, agent)
- Warning near the grid inputs and in the status bar above the threshold, estimate from the last measured evaluation time; it must not need a re-render storm (derive from state + the worker result's duration if available, add it to the canvas result if needed); agent state/apply results carry the warning. Tests with fireEvent. Commit `feat(web): warn before large grids`.

### Task 4: Browser check and docs
- Playwright on your own port: 150x150 and about 500x500 (1 layer) accepted with warning, UI stays responsive, ceiling refusal text, agent flag off in production build not needed. Fix bugs test-first. README, TODO (remove the item; add follow-ups), design 'As built', root typecheck and tests (web `--maxWorkers=3`; mcp spawn flaky: rerun alone). Commit `docs: grid size limits`. Controller merges.
