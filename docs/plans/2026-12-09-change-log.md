# Change log (Log tab) Implementation Plan

> **For Claude:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** A Log tab that lists settled scene changes with a field-level diff, the source and a time.

**Architecture:** Pure `diffContent` over the editor's content fields, a `lastSource` tag set by the reducer, a `useChangeLog` hook in `App` that debounces user edits (1 s) and records agent/load/undo changes at once, and a `LogPanel` in a fourth tab. Design: `docs/plans/2026-12-09-change-log-design.md` (read it first).

**Tech Stack:** React 19, TypeScript, Tailwind, Vitest + Testing Library (jsdom). Work in `packages/web`. Node 22.12+. Run tests as `cd packages/web && pnpm exec vitest run <file> < /dev/null` and check the exit status directly (never pipe test output before a `&&` commit). Commit trailer: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Use `fireEvent` for bulk clicks (CI is slow).

Baseline: `pnpm test` green (web 677), branch `change-log`, `git status --short` clean.

---

### Task 1: `diffContent`

**Files:** Create `packages/web/src/state/diffContent.ts`, `packages/web/src/state/diffContent.test.ts`. Uses `Content` from `./editorState` (export it if not exported; it is exported as a type today).

API: `export interface Change { label: string; before: string; after: string }` and `export function diffContent(prev: Content, next: Content): Change[]` following the Model section of the design (labels 1-based for layers; layers matched by `id`; add/remove/reorder; slider add/remove/field change by slider name, with a rename shown as `Slider a -> b`; grid kind, cols, rows, seed, background hue/saturation/lightness; a formula edit is `Layer N · prop` with before/after text, an unset formula shows `(none)`; if more than 8 changes result, return the first 8 plus a final `{ label: "...and N more", before: "", after: "" }`). A whole-scene replacement (layer ids all differ) returns `Scene replaced` first. Identical content returns `[]`.

TDD: write tests per case first (see them fail), implement, pass. Commit `feat(web): diffContent for the change log`.

### Task 2: `lastSource` in the reducer

**Files:** Modify `packages/web/src/state/editorState.ts`, `editorState.test.ts`.

Add `export type ChangeSource = "user" | "agent" | "load" | "undo"` and `lastSource: ChangeSource` to `EditorState` (initial `"load"`). In `reducer`, where `revision` is bumped, also set `lastSource` from the action type as in the design. A no-op action leaves `lastSource` unchanged. Fix any test fixtures that construct a full `EditorState`. Tests: each action family gives the right source; a no-op keeps the old one. Commit `feat(web): the reducer records the source of the last change`.

### Task 3: `useChangeLog`

**Files:** Create `packages/web/src/useChangeLog.ts`, `useChangeLog.test.tsx`.

`useChangeLog(state: EditorState, result: FrameResult, opts?: { settleMs?: number; max?: number; now?: () => number })` returns `{ entries: LogEntry[]; clear(): void }` (`LogEntry` exported with `id`, `at`, `source`, `changes`, `error?`). Rules: see the design (baseline content, 1 s debounce for `user`, immediate for others and flush of any pending user entry first, cap 200, skip empty diffs, `error` = formula error message of `result` when `!result.ok`, taken at record time). No effect may call `setState` in a loop; use refs for the baseline and the timer, clean the timer on unmount. Do not record the initial state. Tests with `vi.useFakeTimers()` via `renderHook`. Commit `feat(web): useChangeLog hook`.

### Task 4: The Log tab

**Files:** Create `packages/web/src/components/LogPanel.tsx`, `LogPanel.test.tsx`; modify `App.tsx` (call `useChangeLog`, add a fourth tab `{ id: "log", label: "Log" }`), `App.test.tsx` and any test that counts tabs.

`LogPanel({ entries, onClear })` per the UI section: heading "Change log", Clear button (disabled when empty), empty state, newest first, time `HH:MM:SS` (local), source badge text (You / Agent / Preset or import / Undo), one-line summary (first change plus "and N more"), expandable `<details>` listing all changes (`label: before -> after`, use the arrow character), error line when `entry.error`. Tests: empty state, ordering, summary, details content, Clear. App test: change a formula (use the existing helpers), advance fake timers by 1 s inside the test (or inject `settleMs` via an App prop `logSettleMs`, default 1000), open the Log tab, see the entry with source You; an agent edit through the fake socket shows source Agent immediately. Commit `feat(web): Log tab with the change log`.

### Task 5: Real-browser check, docs, merge

Playwright check (own dev server on port 5199 with `pnpm exec vite --port 5199 --strictPort --bypass-lock` if another server holds the lock; do not kill processes you did not start): type a formula, wait 1 s, see one entry (not one per keystroke); move a slider; add and remove a layer; load a shipped preset; Clear; entries stay when switching tabs; wide and narrow pane. Docs: README (Log tab), `docs/TODO.md` (tick nothing; add "persist the log" and "revert from the log" as ideas), the design doc "As built". Root `pnpm test`, `pnpm typecheck`, clean tree; commit `docs: change log`. Merge to master (fast-forward) and push only after the controller approves.
