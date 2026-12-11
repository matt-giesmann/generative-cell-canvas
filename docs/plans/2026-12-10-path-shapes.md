# Path shapes Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Custom shapes can be SVG path data (lines and curves), flattened into the existing polygon pipeline.
**Architecture:** see `2026-12-10-path-shapes-design.md`. Core in `packages/core/src` (registry/geometry/scene/preset), bridge in `packages/bridge/src/edits.ts`, web in `packages/web/src`.
**Tech Stack:** TypeScript, zod, React, Vitest. Per-file tests: `pnpm exec vitest run <files> < /dev/null`, check exit status directly.

### Task 1: Path parser and flattener (core)
- New `packages/core/src/path.ts` (+ test): `parsePath(d)` -> absolute commands (M L C Z; H V S Q T A converted; relative handled), errors with char position; limits (4000 chars, 512 segments, coordinate range); `flattenPath(commands)` -> single-contour point list normalised to the unit box about -1..1 (aspect kept, centred on the bbox), adaptive curve sampling, at most `PRESET_LIMITS.polygonPoints` points; several sub-paths -> error 'only one outline is supported'. Pure functions, deterministic. Commit `feat(core): svg path parser and flattener`.

### Task 2: Preset and scene
- Schema: polygon entry has `points` XOR `path` (strict, clear issues; path validated by parsePath so bad paths fail preset validation with position); serialisation/toPreset keeps `path`; scene build flattens a path entry into the PolygonSpec points; everything downstream (render, SVG, estimates) unchanged. Shipped fingerprints unchanged; export/import round trip. Commit `feat(core): path entries in custom shapes`.

### Task 3: Agent and web state
- Bridge `addPolygon`/`setPolygon` accept `path` (or `points`, not both); web reducer/state types, agentEdits, summarize, Log labels; MCP wording trimmed to stay under the 26,000-byte tools/list budget AND the 1,200-char description cap (report before/after bytes). Commit `feat: path data in addPolygon and setPolygon`.

### Task 4: Web UI
- Rename panel to Custom shapes; per entry a Points | Path switch; Path mode: textarea, live preview, parse error text with position; Starter shapes menu (leaf, heart, cross, drop as paths, unique names); shape select optgroups Basic / Shapes / Custom. Tests with fireEvent. Commit `feat(web): path shapes panel, starters and grouped shape select`.

### Task 5: Browser check and docs
- Playwright on your own vite port 5199 (`--bypass-lock`), also production build if cheap: paste a path from an SVG editor, preview, draw in a scene, per-cell size/rotation formulas, SVG and PNG export, reload, JSON import/export, error text, 480 px width. Fix bugs test-first. README, TODO (update polygon follow-ups, add native curves/holes, bezier editor, arc), design 'As built', root test/typecheck (exit codes; use --maxWorkers=3 for web under load). Commit `docs: path shapes`. Controller merges.
