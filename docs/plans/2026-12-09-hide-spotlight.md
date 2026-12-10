# Hide layer and spotlight Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A saved per-layer hide, and a view-only spotlight, with icon buttons and markers in the layer row.

**Architecture:** Optional `hidden` on the layer (core, saved), an optional view filter passed to the scene only by the web canvas (spotlight, not content), row buttons and banner in the web app, one agent op. Design: `docs/plans/2026-12-09-hide-spotlight-design.md` (read first).

**Tech Stack:** TypeScript, zod, React 19, Vitest. Node 22.12+. Run tests as `pnpm exec vitest run <files> < /dev/null` inside the package, checking exit status directly (never pipe test output before `&&`). Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Use `fireEvent` for bulk interactions. Shipped-preset fingerprint tests unchanged.

Baseline: branch `hide-layer`, `pnpm test` green (core 459, bridge 118, node 79, cli 80, mcp 269+3 skipped, web 958), clean tree.

---

### Task 1: Core: `hidden` and the view filter

Files: `packages/core/src/preset/schema.ts`, `scene.ts`, `render/*` (skip), `export/svgRisk.ts`, `index.ts`, `packages/node` plumbing, tests.
`hidden?: boolean` on `PresetLayer`/`LayerSpec`; `serializePreset` writes `hidden: true` only (key order: shape, polygon, name, hidden, formulas); `evaluateScene` option `visibleLayers?: ReadonlySet<number> | readonly number[]` (layer indexes to draw: when given, exactly those draw, even if hidden; otherwise non-hidden draw); hidden/undrawn layers still compile/validate formulas (errors reported with layerIndex) but evaluate no cells and draw nothing; canvas and SVG writers and svgRisk skip them; node `buildFrame` passes `hidden` through (and accepts the filter option for completeness). Make sure the evaluated scene object still lists every layer in index order (or define precisely what consumers get and fix them) so layer indexes stay aligned. TDD incl. old presets and fingerprints unchanged. Commit `feat(core): hidden layers and a view filter`.

### Task 2: Web state, frame and Log

Files: `packages/web/src/state/editorState.ts`, `toPreset.ts`, `diffContent.ts`, `agentEdits.ts` (no op yet; no-op detection compares `hidden`), `evaluate.ts`, `useFrame.ts`, `useChangeLog.ts` (+ tests).
`LayerState.hidden?`, action `setLayerHidden { index, hidden }`; spotlight state and actions per the design (NOT content: verify with tests that it does not bump `revision`, does not appear in `toPreset`, Scene JSON, the Log, or `pickContent`); loads clear it; moves/removes keep ids consistent; the canvas frame (the `useFrameState` path that feeds CanvasView) receives the view filter computed from the spotlight (spotlight ids -> current layer indexes), while `useFrameInput` for exports and agent handlers stays unfiltered (add tests proving the export input and the agent `get_state`/screenshot path ignore it); `toPreset`/`toSceneSpec` emit `hidden: true` only; Scene JSON parse/emit reads and writes `hidden`; `diffContent` `Layer N · hidden` entry (before/after `no`/`yes`). Commit `feat(web): hidden layers, spotlight state and frame filter`.

### Task 3: Layer row UI

Files: `packages/web/src/components/LayerRow.tsx`, `icons.tsx`, `RenderBar.tsx` (banner), `App.tsx`, tests.
Eye and spotlight icon buttons after the move buttons (inline SVG, `title` + `aria-label`, `aria-pressed`, labels per the design), dropdown option markers `⊘`/`★` with words, the spotlight banner in the render bar (text lists layers by name or number, Clear button), disabled rules, narrow-pane behaviour (the row already wraps). Tests with `fireEvent`. Commit `feat(web): hide and spotlight buttons, markers and banner`.

### Task 4: Agent op `setLayerHidden`

Files: `packages/bridge/src/edits.ts`, `packages/web/src/state/agentEdits.ts`, `bridge/summarize.ts`, handlers tests, `packages/mcp` (description, pinned lists/counts, README, tools/list budget test).
Op per the design (19 ops), atomic, no-op detection, index validation like other layer ops, summaries. Keep description text minimal; if the tools/list budget (26,000 bytes, ~450 headroom) is exceeded, trim redundant wording elsewhere rather than raising it, and report bytes. Commit `feat: setLayerHidden edit operation`.

### Task 5: Real-browser check, docs, merge point

Playwright (own server on 5199 with `--bypass-lock`; never kill processes you did not start; do not delete other folders): hide/show a layer and see the canvas, Export PNG/SVG and `gcc render` skip it; spotlight one then two layers, banner and Clear, a hidden+spotlighted layer shows while spotlighted; reload clears spotlight but keeps hidden; move/remove layers with spotlight active; markers in the dropdown; Log shows the hide entry but no spotlight entries; a hidden layer with a formula error still reports it; large grid timing sanity; narrow pane (480 px). Docs: README, MCP README (19 ops), TODO (remove the hide-layer item; keep colour tags/lock ideas), the design doc "As built". Root `pnpm test`, `pnpm typecheck`, clean tree. Commit `docs: hide layer and spotlight`. Do not merge or push (the controller does).
