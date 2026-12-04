# Phase 4a: Typing Speed and Presets Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make typing stay responsive on large grids (debounced recompute with a visible "Updating..." hint), and make work survive: a versioned, validated preset format in core (zod), shipped presets that restore the whole scene (grid, seed, sliders), presets saved in `localStorage`, an autosaved working draft that is restored on reload, and JSON file import/export. Fix the cheap 3b review follow-ups on the way.

**Architecture:** Core owns the preset format: a zod schema (`parsePreset` returns a result with human-readable errors, never throws), `serializePreset`, a migration hook, and the shipped presets with cell-record fingerprint tests. The web package converts between its editor state and a `Preset` with pure functions, keeps a `loadPreset` reducer action, and talks to `localStorage` only through an injectable `PresetStore`. `useFrame` gains a trailing debounce for large grids: the previous frame (or error) stays on screen while an edit is pending. The UI gets one new "Presets" panel (shipped select, saved list with undo, export, import). Phase 4b (PNG at any size, SVG export) is a separate later plan and is not touched here.

**Tech Stack:** `zod` 4.x (core only), existing React 19 / Vite 8 / Vitest 5 / Testing Library / jsdom / CodeMirror 6 stack.

**Branch:** `phase-4a-speed-and-presets` (created by the controller from `master` after this plan is committed).

---

## Notes that apply to every task

- Repo: `C:\Users\mgiesman\Documents\Projects\generative-cell-canvas`. Needs Node 22.12+. `nvm use` does NOT work in this shell. Put this at the start of EVERY Bash call: `export PATH="/c/Users/mgiesman/AppData/Local/nvm/v22.22.3:/c/Users/mgiesman/AppData/Roaming/npm:$PATH"`. Bash cwd resets between calls, so also prefix every command with `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas &&`, and run pnpm with `< /dev/null`. The first pnpm run in a session is slow; wait for it. There is no python in the shell; use `node` for any scripting.
- Commands: `pnpm test` (all), `pnpm --filter @gcc/core test`, `pnpm --filter @gcc/web test`, one file: `pnpm --filter @gcc/web exec vitest run src/path/file.test.ts` (same with `@gcc/core`), `pnpm typecheck`, `pnpm --filter @gcc/web build` (delete `packages/web/dist` afterwards). Baseline before this plan: 233 core tests, 181 web tests. Every existing test must keep passing; the only existing tests edited are the ones this plan names explicitly (Tasks 2, 3 and 4).
- Commit after each task with the message given and the trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Check `git status --short` before committing. Implementers and reviewers must not leave probe, scratch or temp files in the repo (delete them, and run `git status --short` to prove it).
- TDD: write the test, see it fail for the stated reason, implement, see it pass.
- If you deviate from the plan, update that task's section in this file in the same commit (add an "As built" note).
- Browser checks use the Playwright tools against the already-running dev server at `http://localhost:5173` (start `pnpm --filter @gcc/web dev` only if it is not up; leave it running). Save screenshots under `C:\Users\mgiesman\claudedev`, then move them to `C:\Users\mgiesman\scratch-shots`. LOOK at every screenshot. Always compare canvas bitmap size with rendered size. `browser_drag` times out on the split pane; use `browser_run_code_unsafe` with `page.mouse` if you need a real drag.
- Facts about the code this plan relies on:
  - `computeFrame(state)` in `packages/web/src/evaluate.ts` never throws; it parses `colsText`/`rowsText` with `parseDim` (clamped to 1..100) and returns `{ ok: true, frame }` or `{ ok: false, error, layerIndex?, property?, formula? }`.
  - The editor state has `gridKind` (`"square" | "hex-flat" | "hex-pointy"`), `colsText`/`rowsText` (raw text), `seed`, `background`, `layers` (with ids), `sliders` (with ids), `selected`, `nextId`.
  - Core's `checkSliders` (in `pipeline.ts`, not exported from the index) validates slider names (identifier regex plus reserved names) and throws `PipelineError`; `checkDimensions` (in `grid/dims.ts`) throws `RangeError`; `MAX_CELLS` is 2,000,000; `PROPERTY_DEFAULTS` lists the valid property names; `getShape(name)` looks a shape up.
  - The existing Scene JSON panel (`background` + `layers`, applied with `loadScene`) keeps its semantics: it does not touch grid, seed or sliders.
  - jsdom has no `URL.createObjectURL`; whole-app tests mount CodeMirror (the `Range` stubs in `test/setup.ts` are needed and stay).
  - Existing tests use `screen.getByRole("status")` (the warnings line, exactly one element) and `queryByRole("alert")` (must be null for the default scene). New UI must not add a second `role="status"` element, and may render a `role="alert"` only while there is an error.

## File structure

Core:
- Modify `packages/core/package.json`, `pnpm-lock.yaml`: add `zod`.
- Create `packages/core/src/preset/schema.ts` (+ `schema.test.ts`): `Preset` types, `PRESET_VERSION`, `PRESET_LIMITS`, `parsePreset`, `serializePreset`, `migratePreset`.
- Create `packages/core/src/presets/shipped.ts` (+ `shipped.test.ts`): `SHIPPED_PRESETS` and fingerprint tests.
- Modify `packages/core/src/index.ts`, `packages/core/src/index.test.ts`.

Web:
- Modify `packages/web/src/evaluate.ts` (+ test): `FrameInput` type, `parseDim` fix.
- Modify `packages/web/src/useFrame.ts` (+ new `useFrameState.test.ts`): debounce.
- Modify `packages/web/src/components/StatusBar.tsx` (+ new test), `App.tsx`, `main.tsx`.
- Modify `packages/web/src/state/editorState.ts` (+ test): `loadPreset`, `presetToLoad`, `initialState(preset)`, narrower `toSceneSpec`, `parseSceneJson` fix. Delete `packages/web/src/state/presets.ts`.
- Create `packages/web/src/state/toPreset.ts` (+ test).
- Create `packages/web/src/storage/presetStore.ts` (+ test), `packages/web/src/test/memoryStorage.ts`; modify `test/setup.ts`.
- Create `packages/web/src/files.ts` (+ test): file name, download, file read helpers.
- Create `packages/web/src/components/PresetsPanel.tsx`, `ExportImport.tsx` (+ tests); modify `ScenePanel.tsx`.
- Create `packages/web/src/useAutosave.ts` (+ test).
- Create `packages/web/src/components/RenderBoundary.tsx` (+ test).
- Modify `docs/plans/2026-12-02-generative-cell-canvas-design.md` (Task 10).

## Design decisions made in this plan

- **Debounce design.** A trailing debounce of 120 ms (`FRAME_DELAY_MS`) with a max-wait of 300 ms (`MAX_WAIT_MS`) lives in a new hook `useFrameState(state, delayMs = 0, maxWaitMs = MAX_WAIT_MS)` returning `{ result, pending }`. `useFrame(state)` stays as the zero-delay convenience (it returns the bare `FrameResult`, so the existing `useFrame.test.ts` is untouched). The debounce only applies to grids above `IMMEDIATE_CELLS = 2500` cells (50 x 50): evaluation cost is linear in cells (150 to 380 ms per keystroke at 10,000 cells in a browser), so below 2,500 cells an edit costs under about 100 ms, which is less than the wait it would add. Larger grids wait; small grids and error states (zero cells) compute at once. The delay applies to every image-affecting field (formulas, seed, background, sliders, grid), so Background hue and seed benefit too, because the wait is on the whole input, not on the formula editor. While an edit is pending the hook returns the result for the last computed input, so the previous frame, or the previous error, stays on screen. Internally the hook keeps `shown` (the last input actually computed); a timer copies `input` into `shown` after the delay; `immediate` inputs are copied during render (React's documented adjust-state-during-render pattern) so `shown` never goes stale. Max-wait: while edits keep arriving (a slider drag, held key), a frame is computed at most every 300 ms, measured from the first pending edit of the current burst, so a drag on a 100x100 grid updates about three times a second instead of only when the user pauses; the final state is always computed 120 ms after the last edit. The burst start is kept in a ref, cleared when a frame is computed or nothing is pending. `delayMs` 0 and grids of 2,500 cells or fewer never wait, so max-wait does not affect them.
- **Test default delay.** `App` takes an optional prop `frameDelayMs` that defaults to `0`; only `main.tsx` passes `FRAME_DELAY_MS`. Tests that render `<App />` therefore keep today's synchronous behavior with no change, and the debounce is tested by passing the prop or the hook argument explicitly. No context and no global.
- **Pending hint.** `StatusBar` always renders one `<p aria-live="polite">` (empty when idle, "Updating..." while pending). It deliberately has no `role="status"` (that role is taken by the warnings line). `<main>` also gets `aria-busy`.
- **Preset schema** (`packages/core/src/preset/schema.ts`): `{ version: 1, name?, grid: { kind, cols, rows }, seed, background: { hue, saturation, lightness }, layers: [{ shape, formulas }], sliders: [{ name, value, min, max, step }] }`. Strict objects (a typo such as `slider` is reported, not ignored). `formulas` may be omitted (becomes `{}`) and is checked by hand, not as a zod record, because a zod record silently drops a `__proto__` key. Checks: dimensions via core's `checkDimensions`, shape exists in the registry, property names exist in `PROPERTY_DEFAULTS`, formulas are strings of at most 2000 characters, slider names via core's `checkSliders` (identifier regex plus reserved names), no duplicate slider names, `min < max`, `step > 0`, `value` inside the range, at most 32 layers and 32 sliders, name at most 80 characters. `parsePreset(unknown)` returns `{ ok: true, preset } | { ok: false, errors: string[] }` where each error reads like `sliders[1].name: Invalid slider name 'a b'`. Version handling is in `migratePreset`: a missing, non-integer or newer version is rejected with a clear message; older versions would run through a `MIGRATIONS` table (empty today, tested with an injected table).
- **Mapping from the web vocabulary.** `gridKind` maps to `grid.kind` (same three strings); `colsText`/`rowsText` map to numeric `grid.cols`/`rows` through `parseDim` (so a saved preset holds the clamped 1..100 value that is on screen, and empty text refuses to save); layers drop ids and blank formulas; sliders drop ids, ignore blank names and let a later duplicate win (exactly what evaluation does, so the saved image equals the shown image). `toPreset` ends by running `parsePreset`, so everything stored or exported has been validated; a state that cannot be a valid preset (for example a slider named `sin`) refuses to save with the same message the schema gives.
- **Store and autosave design.** `PresetStore` (key `gcc.presets.v1`, one JSON blob `{ version: 1, presets: [...] }`) wraps an injectable `StorageLike` (default `window.localStorage`, `null` when blocked). Every read validates each entry with `parsePreset`; invalid entries are skipped, counted in a notice, and left in storage untouched (writes preserve them); an unreadable blob is backed up to `gcc.presets.v1.unreadable` before the first write. Names are unique case-insensitively; saving an existing name replaces it. The draft (key `gcc.draft.v1`, a single serialized preset) is written 500 ms after the last change, and on `pagehide`; it is skipped while the state cannot be a valid preset (the last good draft stays). On load the draft is used if it validates, otherwise the default shipped preset plus a notice.
- **Delete and replace are undo-safe, not confirmed.** After a delete or a replace on save, an "Undo" button restores the previous preset (one level). No `window.confirm`.
- **No modified/dirty indicator in 4a.** The working scene is always autosaved, and Save/Export always act on the current scene, so there is no "unsaved changes" state to show. A comparison against the loaded preset can come later.
- **Import never half-applies.** The whole text is parsed and validated first; only a fully valid preset is dispatched. Import loads the working scene; it does not add to the saved list (the user presses Save for that).
- **Web grid cap stays 100 x 100.** A preset can legally hold up to core's `MAX_CELLS` (for the CLI/MCP), but the web editor clamps what it shows and says so on import.
- **Shipped presets.** The three existing presets move to core as full presets (name, grid, seed 1, background, layers, sliders `[]`) and a fourth, "Noise field (with sliders)", exercises sliders. Loading any of them now also restores grid, seed and sliders (before, only the background and layers loaded, plus the grid). The Scene JSON panel keeps its meaning.

---

### Task 1: Debounced frame computation with a stale indicator

**Files:**
- Modify: `packages/web/src/evaluate.ts`, `packages/web/src/state/editorState.ts` (`toSceneSpec` signature only), `packages/web/src/useFrame.ts`, `packages/web/src/components/StatusBar.tsx`, `packages/web/src/App.tsx`, `packages/web/src/main.tsx`
- Create: `packages/web/src/useFrameState.test.ts`, `packages/web/src/components/StatusBar.test.tsx`, `packages/web/src/App.delay.test.tsx`

- [ ] **Step 1: Write the failing hook tests** `packages/web/src/useFrameState.test.ts`

```ts
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { IMMEDIATE_CELLS, MAX_WAIT_MS, useFrameState } from "./useFrame";
import { initialState, reducer, type EditorState } from "./state/editorState";

const DELAY = 120;

/** 60 x 60 = 3600 cells, above IMMEDIATE_CELLS, with a single cheap layer. */
function big(): EditorState {
  let s = initialState();
  s = reducer(s, { type: "setCols", text: "60" });
  s = reducer(s, { type: "setRows", text: "60" });
  return reducer(s, { type: "removeLayer", index: 1 });
}

const mount = (s: EditorState, delay = DELAY) =>
  renderHook(({ state }) => useFrameState(state, delay), { initialProps: { state: s } });

// Date is faked too: the max-wait measures elapsed time with Date.now().
beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }));
afterEach(() => vi.useRealTimers());

describe("useFrameState", () => {
  it("is a 50 x 50 threshold", () => {
    expect(IMMEDIATE_CELLS).toBe(2500);
  });

  it("computes at once with a delay of 0, even for a large grid", () => {
    const a = big();
    const { result, rerender } = mount(a, 0);
    const first = result.current.result;
    rerender({ state: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(result.current.pending).toBe(false);
    expect(result.current.result).not.toBe(first);
  });

  it("computes a small grid at once even with a delay", () => {
    const a = initialState(); // 20 x 20
    const { result, rerender } = mount(a);
    const first = result.current.result;
    rerender({ state: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(result.current.pending).toBe(false);
    expect(result.current.result).not.toBe(first);
  });

  it("keeps the previous result and reports pending while a large-grid edit waits", () => {
    const a = big();
    const { result, rerender } = mount(a);
    const first = result.current.result;
    expect(first.ok).toBe(true);
    rerender({ state: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(result.current.result).toBe(first);
    expect(result.current.pending).toBe(true);
    act(() => { vi.advanceTimersByTime(DELAY - 1); });
    expect(result.current.pending).toBe(true);
    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current.pending).toBe(false);
    expect(result.current.result).not.toBe(first);
    expect(result.current.result.ok).toBe(true);
  });

  it("also waits for plain fields such as the background hue", () => {
    const a = big();
    const { result, rerender } = mount(a);
    rerender({ state: reducer(a, { type: "setBackground", patch: { hue: 10 } }) });
    expect(result.current.pending).toBe(true);
  });

  it("restarts the wait on every edit (trailing debounce)", () => {
    const a = big();
    const { result, rerender } = mount(a);
    const first = result.current.result;
    rerender({ state: reducer(a, { type: "setSeed", seed: 2 }) });
    act(() => { vi.advanceTimersByTime(100); });
    rerender({ state: reducer(a, { type: "setSeed", seed: 3 }) });
    act(() => { vi.advanceTimersByTime(100); });
    expect(result.current.pending).toBe(true);
    expect(result.current.result).toBe(first);
    act(() => { vi.advanceTimersByTime(20); });
    expect(result.current.pending).toBe(false);
    expect(result.current.result).not.toBe(first);
  });

  it("keeps the previous error on screen while an edit waits", () => {
    const a = reducer(big(), { type: "setFormula", index: 0, property: "size", text: "nope" });
    const { result, rerender } = mount(a);
    const first = result.current.result;
    expect(first.ok).toBe(false);
    rerender({ state: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(result.current.result).toBe(first);
    expect(result.current.pending).toBe(true);
  });

  it("shows an error for an empty grid size at once (it is cheap)", () => {
    const a = big();
    const { result, rerender } = mount(a);
    rerender({ state: reducer(a, { type: "setCols", text: "" }) });
    expect(result.current.pending).toBe(false);
    expect(result.current.result.ok).toBe(false);
  });

  it("switches to the new result at once when the edit makes the grid small", () => {
    const a = big();
    const { result, rerender } = mount(a);
    rerender({ state: reducer(reducer(a, { type: "setCols", text: "10" }), { type: "setRows", text: "10" }) });
    expect(result.current.pending).toBe(false);
    const r = result.current.result;
    expect(r.ok && r.frame.grid.cols).toBe(10);
  });

  it("does not fall back to an older input after a run of small edits", () => {
    const a = initialState(); // 20 x 20, shown first
    const { result, rerender } = mount(a);
    const b = reducer(a, { type: "setCols", text: "30" }); // 30 x 20: small, computed at once
    rerender({ state: b });
    const c = reducer(b, { type: "setRows", text: "100" }); // 30 x 100 = 3000: large, waits
    rerender({ state: c });
    expect(result.current.pending).toBe(true);
    const r = result.current.result;
    expect(r.ok && r.frame.grid.cols).toBe(30); // the last computed grid, not the first one
    expect(r.ok && r.frame.grid.rows).toBe(20);
  });

  it("does not start a wait when only the selected layer changes", () => {
    const a = big();
    const { result, rerender } = mount(a);
    rerender({ state: reducer(a, { type: "selectLayer", index: 0 }) });
    expect(result.current.pending).toBe(false);
  });

  it("computes at least every MAX_WAIT_MS during a continuous stream of edits, and the final state after it stops", () => {
    const a = big();
    const { result, rerender } = mount(a);
    const hueOf = () => {
      const r = result.current.result;
      return r.ok ? r.frame.scene.background.hue : NaN;
    };
    const computed = new Set<unknown>([result.current.result]);
    const hues: number[] = [];
    for (let i = 1; i <= 20; i++) { // an edit every 50 ms for 1 s: the stream never pauses for the 120 ms delay
      rerender({ state: reducer(a, { type: "setBackground", patch: { hue: i } }) });
      act(() => { vi.advanceTimersByTime(50); });
      if (!computed.has(result.current.result)) {
        computed.add(result.current.result);
        hues.push(hueOf());
      }
    }
    expect(MAX_WAIT_MS).toBe(300);
    // Several frames were computed while the stream was still running (without max-wait: none).
    expect(hues.length).toBeGreaterThanOrEqual(3);
    expect(hues.length).toBeLessThanOrEqual(4); // and not one per edit: about every 300 ms
    expect(hues.every((h, i) => i === 0 || h > hues[i - 1])).toBe(true);
    expect(hueOf()).toBeLessThan(20); // the last edit is still waiting
    expect(result.current.pending).toBe(true);
    act(() => { vi.advanceTimersByTime(120); }); // the stream stops: trailing computation
    expect(result.current.pending).toBe(false);
    expect(hueOf()).toBe(20);
  });

  it("starts a new max-wait window after each forced computation", () => {
    const a = big();
    const { result, rerender } = mount(a);
    for (let i = 1; i <= 6; i++) { // 6 edits 50 ms apart: forced at 300 ms
      rerender({ state: reducer(a, { type: "setBackground", patch: { hue: i } }) });
      act(() => { vi.advanceTimersByTime(50); });
    }
    const afterForced = result.current.result;
    rerender({ state: reducer(a, { type: "setBackground", patch: { hue: 99 } }) });
    expect(result.current.result).toBe(afterForced); // not computed at once: a fresh window began
    expect(result.current.pending).toBe(true);
  });

  it("clears its timer on unmount", () => {
    const a = big();
    const { rerender, unmount } = mount(a);
    rerender({ state: reducer(a, { type: "setSeed", seed: 5 }) });
    expect(vi.getTimerCount()).toBe(1);
    unmount();
    expect(vi.getTimerCount()).toBe(0);
  });
});
```

- [ ] **Step 2: Run it to see it fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/useFrameState.test.ts < /dev/null`
Expected: FAIL, `useFrameState` and `IMMEDIATE_CELLS` are not exported from `./useFrame`.

- [ ] **Step 3: Narrow `computeFrame`'s parameter** (this removes the dummy `selected`/`nextId` in `useFrame`)

In `packages/web/src/evaluate.ts` add, after the `import` lines, and change the signature:

```ts
/** The part of the editor state that decides the image. `selected` and `nextId` are deliberately absent. */
export type FrameInput = Pick<EditorState, "gridKind" | "colsText" | "rowsText" | "seed" | "background" | "layers" | "sliders">;
```

Change `export function computeFrame(state: EditorState): FrameResult {` to `export function computeFrame(state: FrameInput): FrameResult {` (the body is unchanged). In `packages/web/src/state/editorState.ts` change `export function toSceneSpec(state: EditorState): SceneSpec {` to `export function toSceneSpec(state: Pick<EditorState, "background" | "layers">): SceneSpec {`. Existing callers pass a full `EditorState`, which is assignable.

- [ ] **Step 4: Implement** `packages/web/src/useFrame.ts` (replace the whole file)

```ts
import { useEffect, useMemo, useRef, useState } from "react";
import { computeFrame, parseDim, type FrameInput, type FrameResult } from "./evaluate";
import type { EditorState } from "./state/editorState";

/** Trailing wait before a large grid is recomputed after an edit. */
export const FRAME_DELAY_MS = 120;

/** While edits keep arriving, a large grid is recomputed at least this often (measured from the first pending edit), so a slider drag stays live. */
export const MAX_WAIT_MS = 300;

/**
 * Grids up to this many cells (50 x 50) are recomputed at once. Evaluation cost is linear in the cell count
 * (150 to 380 ms per edit at 10,000 cells in a browser), so below this an edit costs well under the wait it would add.
 */
export const IMMEDIATE_CELLS = 2500;

/**
 * The fields that decide the image, as one object whose identity changes only when one of them does.
 * `selected` (the layer tab) is deliberately not part of it, so switching tabs does not redraw.
 */
export function useFrameInput(state: EditorState): FrameInput {
  const { gridKind, colsText, rowsText, seed, background, layers, sliders } = state;
  return useMemo(
    () => ({ gridKind, colsText, rowsText, seed, background, layers, sliders }),
    [gridKind, colsText, rowsText, seed, background, layers, sliders]
  );
}

/** Cells in the grid the input describes; 0 when the size text is invalid (that is a cheap error). */
function cellCount(input: FrameInput): number {
  const cols = parseDim(input.colsText);
  const rows = parseDim(input.rowsText);
  return cols && rows ? cols.value * rows.value : 0;
}

/**
 * Evaluate the editor state. With `delayMs` 0 (the default) every change is computed during render, as before.
 * With a delay, edits to a grid above IMMEDIATE_CELLS wait until `delayMs` after the last change; meanwhile
 * `result` stays the result for the last computed input (the previous frame, or the previous error) and
 * `pending` is true. While edits keep arriving, a result is still computed at least every `maxWaitMs`.
 */
export function useFrameState(state: EditorState, delayMs = 0, maxWaitMs = MAX_WAIT_MS): { result: FrameResult; pending: boolean } {
  const input = useFrameInput(state);
  const cells = useMemo(() => cellCount(input), [input]);
  const immediate = delayMs <= 0 || cells <= IMMEDIATE_CELLS;

  // `shown` is the last input that was computed. Immediate inputs are copied during render (React's
  // documented adjust-state-during-render pattern), so a later wait never falls back to an older input.
  const [shown, setShown] = useState(input);
  if (immediate && shown !== input) setShown(input);
  const effective = immediate ? input : shown;

  /** When the current burst of pending edits began (null when nothing is pending). */
  const burstStart = useRef<number | null>(null);
  useEffect(() => {
    if (immediate || shown === input) {
      burstStart.current = null;
      return;
    }
    const now = Date.now();
    burstStart.current ??= now;
    // Trailing: delayMs after the last edit; but never later than maxWaitMs after the burst began.
    const wait = Math.min(delayMs, Math.max(0, burstStart.current + maxWaitMs - now));
    const id = setTimeout(() => {
      burstStart.current = null; // the next edit starts a new window
      setShown(input);
    }, wait);
    return () => clearTimeout(id);
  }, [input, immediate, shown, delayMs, maxWaitMs]);

  const result = useMemo(() => computeFrame(effective), [effective]);
  return { result, pending: effective !== input };
}

/** The synchronous path: every change is computed during render. */
export function useFrame(state: EditorState): FrameResult {
  return useFrameState(state, 0).result;
}
```

- [ ] **Step 5: Run the hook tests and the existing `useFrame` tests**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/useFrameState.test.ts src/useFrame.test.ts < /dev/null`
Expected: all pass. If "keeps the previous result" fails because the result identity changed, check that `useMemo(() => computeFrame(effective), [effective])` depends only on `effective`.

- [ ] **Step 6: Write the failing status bar and App tests**

`packages/web/src/components/StatusBar.test.tsx`:

```tsx
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { StatusBar } from "./StatusBar";

describe("StatusBar pending hint", () => {
  it("shows an Updating hint in a polite live region while pending", () => {
    const { container, rerender } = render(<StatusBar error={null} warnings={[]} pending />);
    const live = container.querySelector("[aria-live='polite']");
    expect(live?.textContent).toBe("Updating...");
    rerender(<StatusBar error={null} warnings={[]} />);
    expect(screen.queryByText("Updating...")).toBeNull();
    expect(container.querySelector("[aria-live='polite']")).not.toBeNull(); // the region stays, so changes are announced
  });

  it("does not take the status role, which belongs to the warnings", () => {
    render(<StatusBar error={null} warnings={["columns limited to 100"]} pending />);
    expect(screen.getByRole("status").textContent).toBe("columns limited to 100");
  });
});
```

`packages/web/src/App.delay.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { App } from "./App";
import { contextOf } from "./test/fakeCanvas";

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => vi.useRealTimers());

describe("App with a frame delay", () => {
  it("keeps the old image and shows Updating... while a large grid edit waits, then redraws", () => {
    render(<App frameDelayMs={120} />);
    const canvas = document.querySelector("canvas") as HTMLCanvasElement;
    const ctx = contextOf(canvas);
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "60" } }); // 60 x 20 = 1200 cells: at once
    const drawn = ctx.fillRect.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "60" } }); // 3600 cells: waits
    expect(screen.getByText("Updating...")).toBeTruthy();
    expect(ctx.fillRect.mock.calls.length).toBe(drawn);
    act(() => { vi.advanceTimersByTime(120); });
    expect(screen.queryByText("Updating...")).toBeNull();
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(drawn);
  });

  it("is synchronous by default", () => {
    render(<App />);
    const ctx = contextOf(document.querySelector("canvas") as HTMLCanvasElement);
    fireEvent.change(screen.getByLabelText("Columns"), { target: { value: "60" } });
    const drawn = ctx.fillRect.mock.calls.length;
    fireEvent.change(screen.getByLabelText("Rows"), { target: { value: "60" } });
    expect(screen.queryByText("Updating...")).toBeNull();
    expect(ctx.fillRect.mock.calls.length).toBeGreaterThan(drawn);
  });
});
```

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/components/StatusBar.test.tsx src/App.delay.test.tsx < /dev/null`
Expected: FAIL (`pending` and `frameDelayMs` are not supported yet; the second App test may already pass).

- [ ] **Step 7: Implement the UI**

`packages/web/src/components/StatusBar.tsx` (replace):

```tsx
export function StatusBar({ error, warnings, pending = false }: { error: string | null; warnings: string[]; pending?: boolean }) {
  return (
    <>
      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {warnings.length > 0 && <p role="status" className="text-sm text-amber-300">{warnings.join("; ")}</p>}
      {/* Always rendered, so a screen reader notices when text appears. No role: "status" is the warnings line. */}
      <p aria-live="polite" className="h-5 text-sm text-neutral-400">{pending ? "Updating..." : ""}</p>
    </>
  );
}
```

`packages/web/src/App.tsx`: change the imports and the top of the component, and the `<main>` and `<StatusBar>` lines:

```tsx
import { useFrameState } from "./useFrame";
// ...
export function App({ frameDelayMs = 0 }: { frameDelayMs?: number }) {
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const { result, pending } = useFrameState(state, frameDelayMs);
```

(remove the `useFrame` import; keep the rest of `App` as is except:)

```tsx
        <main className="flex flex-col gap-2" aria-busy={pending}>
          <CanvasView frame={frame} />
          <StatusBar error={result.ok ? null : result.error} warnings={result.ok ? result.frame.warnings : []} pending={pending} />
        </main>
```

`packages/web/src/main.tsx`:

```tsx
import { createRoot } from "react-dom/client";
import "./index.css";
import { App } from "./App";
import { FRAME_DELAY_MS } from "./useFrame";

createRoot(document.getElementById("root")!).render(<App frameDelayMs={FRAME_DELAY_MS} />);
```

- [ ] **Step 8: Run all web tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass (the 181 existing web tests plus the new ones), no type errors.

- [ ] **Step 9: Commit**

```bash
git add packages/web/src
git commit -m "feat(web): debounce recompute on large grids and show an Updating hint"
```

**As built:** implemented exactly as written; no code changes were needed. All 14 hook tests, the 2 StatusBar tests and the 2 App delay tests passed with the plan code, and typecheck is clean. Totals after this task: 233 core, 199 web.

---

### Task 2: Versioned preset schema in core

**Files:**
- Modify: `packages/core/package.json`, `pnpm-lock.yaml`, `packages/core/src/index.ts`, `packages/core/src/index.test.ts`
- Create: `packages/core/src/preset/schema.ts`, `packages/core/src/preset/schema.test.ts`

- [ ] **Step 1: Install zod**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core add zod < /dev/null`
Expected: `zod` appears in `packages/core/package.json` dependencies (the 4.x line, `npm view zod version` said 4.6.7 on 2026-12-05). Note the installed version for the findings doc.

- [ ] **Step 2: Write the failing tests** `packages/core/src/preset/schema.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { migratePreset, parsePreset, PRESET_LIMITS, PRESET_VERSION, serializePreset } from "./schema";

const GOOD = () => ({
  version: 1,
  name: "Test scene",
  grid: { kind: "square", cols: 20, rows: 20 },
  seed: 1,
  background: { hue: 220, saturation: 0.3, lightness: 0.08 },
  layers: [
    { shape: "polygon", formulas: { sides: "6", size: "0.5 + 0.4 * noise(u * 4, v * 4)" } },
    { shape: "circle" },
  ],
  sliders: [{ name: "k1", value: 0.5, min: 0, max: 1, step: 0.01 }],
});

const errorsOf = (input: unknown): string[] => {
  const r = parsePreset(input);
  if (r.ok) throw new Error("expected the preset to be rejected");
  return r.errors;
};

describe("parsePreset", () => {
  it("accepts a good preset, fills in empty formulas and trims the name", () => {
    const r = parsePreset({ ...GOOD(), name: "  Test scene  " });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.preset.name).toBe("Test scene");
      expect(r.preset.layers[1]).toEqual({ shape: "circle", formulas: {} });
      expect(r.preset.version).toBe(PRESET_VERSION);
    }
  });

  it("allows a preset without a name", () => {
    const { name: _name, ...rest } = GOOD();
    const r = parsePreset(rest);
    expect(r.ok && r.preset.name).toBeUndefined();
  });

  it("rejects things that are not objects", () => {
    for (const bad of [null, [], "x", 3, undefined]) {
      expect(errorsOf(bad)).toEqual(["Preset must be a JSON object"]);
    }
  });

  it("reports a missing, malformed or newer version clearly", () => {
    const { version: _v, ...noVersion } = GOOD();
    expect(errorsOf(noVersion)[0]).toMatch(/Missing 'version'/);
    expect(errorsOf({ ...GOOD(), version: 0 })[0]).toMatch(/'version' must be a whole number/);
    expect(errorsOf({ ...GOOD(), version: 1.5 })[0]).toMatch(/'version' must be a whole number/);
    expect(errorsOf({ ...GOOD(), version: "1" })[0]).toMatch(/'version' must be a whole number/);
    expect(errorsOf({ ...GOOD(), version: 2 })[0]).toBe(
      "This preset has version 2, but this app only understands versions up to 1. Update the app to open it."
    );
  });

  it("explains grid problems with their path", () => {
    expect(errorsOf({ ...GOOD(), grid: { kind: "hex", cols: 20, rows: 20 } })).toEqual([
      'grid.kind: must be "square", "hex-flat" or "hex-pointy"',
    ]);
    expect(errorsOf({ ...GOOD(), grid: { kind: "square", cols: 2.5, rows: "3" } })).toEqual([
      "grid.cols: must be a whole number",
      "grid.rows: must be a number",
    ]);
    expect(errorsOf({ ...GOOD(), grid: { kind: "square", cols: 0, rows: 3 } })).toEqual(["grid.cols: must be at least 1"]);
  });

  it("rejects dimensions beyond core's cell limit", () => {
    expect(errorsOf({ ...GOOD(), grid: { kind: "square", cols: 5000, rows: 5000 } })).toEqual([
      "grid.cols: Grid too large: 5000 x 5000 exceeds the 2,000,000 cell limit",
    ]);
  });

  it("checks layers: shape in the registry, property names, formula text and length", () => {
    const layers = [{ shape: "star", formulas: { nope: "1", size: 3 } }];
    expect(errorsOf({ ...GOOD(), layers })).toEqual([
      "layers[0].shape: unknown shape 'star' (known: polygon, circle)",
      "layers[0].formulas.nope: unknown property 'nope'",
      "layers[0].formulas.size: must be text",
    ]);
    const long = "1".repeat(PRESET_LIMITS.formulaLength + 1);
    expect(errorsOf({ ...GOOD(), layers: [{ shape: "circle", formulas: { size: long } }] })).toEqual([
      `layers[0].formulas.size: is too long (the limit is ${PRESET_LIMITS.formulaLength} characters)`,
    ]);
    expect(errorsOf({ ...GOOD(), layers: [{ shape: "circle", formulas: [1] }] })).toEqual([
      "layers[0].formulas: must be an object of property name to formula text",
    ]);
  });

  it("rejects a __proto__ formula key instead of silently dropping it", () => {
    const data = JSON.parse('{"version":1,"grid":{"kind":"square","cols":2,"rows":2},"seed":1,"background":{"hue":0,"saturation":0,"lightness":0},"layers":[{"shape":"circle","formulas":{"__proto__":"1"}}],"sliders":[]}');
    expect(errorsOf(data)).toEqual(["layers[0].formulas.__proto__: unknown property '__proto__'"]);
  });

  it("checks sliders: names, reserved names, ranges, steps, values and duplicates", () => {
    const sliders = [
      { name: "sin", value: 0.5, min: 0, max: 1, step: 0.01 },
      { name: "a b", value: 2, min: 1, max: 0, step: 0 },
      { name: "k1", value: 0.5, min: 0, max: 1, step: 0.01 },
      { name: "k1", value: 0.5, min: 0, max: 1, step: 0.01 },
    ];
    expect(errorsOf({ ...GOOD(), sliders })).toEqual([
      "sliders[0].name: Slider name 'sin' is reserved",
      "sliders[1].name: Invalid slider name 'a b'",
      "sliders[1].max: must be greater than min",
      "sliders[1].step: must be greater than 0",
      "sliders[1].value: must be between min and max",
      "sliders[3].name: duplicate slider name 'k1'",
    ]);
  });

  it("enforces the count and name limits", () => {
    const layers = Array.from({ length: PRESET_LIMITS.layers + 1 }, () => ({ shape: "circle" }));
    expect(errorsOf({ ...GOOD(), layers })).toEqual([`layers: must have at most ${PRESET_LIMITS.layers} layers`]);
    const sliders = Array.from({ length: PRESET_LIMITS.sliders + 1 }, (_, i) => ({ name: `k${i}`, value: 0, min: 0, max: 1, step: 0.1 }));
    expect(errorsOf({ ...GOOD(), sliders })).toEqual([`sliders: must have at most ${PRESET_LIMITS.sliders} sliders`]);
    expect(errorsOf({ ...GOOD(), name: "x".repeat(PRESET_LIMITS.nameLength + 1) })).toEqual([
      `name: is too long (the limit is ${PRESET_LIMITS.nameLength} characters)`,
    ]);
    expect(errorsOf({ ...GOOD(), name: "   " })).toEqual(["name: must not be empty"]);
  });

  it("reports unknown keys and wrong top-level types", () => {
    expect(errorsOf({ ...GOOD(), slider: [] })).toEqual(['Unrecognized key: "slider"']);
    expect(errorsOf({ ...GOOD(), seed: "1", layers: "x", sliders: null })).toEqual([
      "seed: must be a number",
      "layers: must be a list",
      "sliders: must be a list",
    ]);
  });

  it("caps the number of reported problems", () => {
    const layers = Array.from({ length: 30 }, () => ({ shape: "star" }));
    const errors = errorsOf({ ...GOOD(), layers });
    expect(errors).toHaveLength(21);
    expect(errors[20]).toBe("...and 10 more problems");
  });
});

describe("serializePreset", () => {
  it("writes version first, ends with a newline, and round-trips through parsePreset", () => {
    const parsed = parsePreset(GOOD());
    if (!parsed.ok) throw new Error("fixture must be valid");
    const text = serializePreset(parsed.preset);
    expect(text.endsWith("\n")).toBe(true);
    expect(Object.keys(JSON.parse(text))).toEqual(["version", "name", "grid", "seed", "background", "layers", "sliders"]);
    const again = parsePreset(JSON.parse(text));
    expect(again).toEqual(parsed);
  });

  it("omits the name when there is none", () => {
    const { name: _name, ...rest } = GOOD();
    const parsed = parsePreset(rest);
    if (!parsed.ok) throw new Error("fixture must be valid");
    expect("name" in JSON.parse(serializePreset(parsed.preset))).toBe(false);
  });
});

describe("migratePreset", () => {
  const add = (d: Record<string, unknown>) => ({ ...d, added: true });
  it("runs each step from the file's version up to the target", () => {
    const r = migratePreset({ version: 1, x: 1 }, { 1: add, 2: (d) => ({ ...d, second: true }) }, 3);
    expect(r).toEqual({ ok: true, data: { version: 3, x: 1, added: true, second: true } });
  });

  it("leaves a current preset alone", () => {
    expect(migratePreset({ version: 1, x: 1 }, {}, 1)).toEqual({ ok: true, data: { version: 1, x: 1 } });
  });

  it("fails clearly when a step is missing", () => {
    const r = migratePreset({ version: 1 }, {}, 2);
    expect(r).toEqual({ ok: false, errors: ["Cannot upgrade a version 1 preset: no migration to version 2"] });
  });
});
```

- [ ] **Step 3: Run it to see it fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/preset/schema.test.ts < /dev/null`
Expected: FAIL, cannot resolve `./schema`.

- [ ] **Step 4: Implement** `packages/core/src/preset/schema.ts`

```ts
import { z } from "zod";
import { checkDimensions } from "../grid/dims";
import { checkSliders, PipelineError, PROPERTY_DEFAULTS } from "../pipeline";
import { getShape, listShapes } from "../registry/shapes";
import type { Background } from "../scene";

/** The only preset version this build writes and reads without migrating. */
export const PRESET_VERSION = 1 as const;

/** Upper bounds that keep a hand-edited or generated file from being absurd. */
export const PRESET_LIMITS = Object.freeze({ nameLength: 80, layers: 32, sliders: 32, formulaLength: 2000 });

export type PresetGridKind = "square" | "hex-flat" | "hex-pointy";
const GRID_KINDS = ["square", "hex-flat", "hex-pointy"] as const;

export interface PresetLayer {
  shape: string;
  /** Property name to formula text. Missing or blank means the property default. */
  formulas: Record<string, string>;
}

export interface PresetSlider {
  name: string;
  value: number;
  min: number;
  max: number;
  step: number;
}

/** A complete, shareable scene: everything needed to reproduce an image. */
export interface Preset {
  version: typeof PRESET_VERSION;
  name?: string;
  grid: { kind: PresetGridKind; cols: number; rows: number };
  seed: number;
  background: Background;
  layers: PresetLayer[];
  sliders: PresetSlider[];
}

export type ParsePresetResult = { ok: true; preset: Preset } | { ok: false; errors: string[] };

const num = z.number("must be a number");
const dim = z.number("must be a number").int("must be a whole number").min(1, "must be at least 1");

const gridSchema = z
  .strictObject({
    kind: z.enum(GRID_KINDS, 'must be "square", "hex-flat" or "hex-pointy"'),
    cols: dim,
    rows: dim,
  })
  .superRefine((g, ctx) => {
    if (g.cols < 1 || g.rows < 1) return; // already reported by the field checks
    try {
      checkDimensions(g.cols, g.rows);
    } catch (err) {
      if (!(err instanceof RangeError)) throw err;
      ctx.addIssue({ code: "custom", path: ["cols"], message: err.message });
    }
  });

/**
 * Checked by hand rather than with z.record: a record drops a `__proto__` key without a word, and every key
 * here must be a known property name anyway.
 */
const formulasSchema = z.unknown().optional().transform((value, ctx): Record<string, string> => {
  if (value === undefined) return {};
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    ctx.addIssue({ code: "custom", message: "must be an object of property name to formula text" });
    return z.NEVER;
  }
  const out: Record<string, string> = {};
  for (const [name, text] of Object.entries(value)) {
    if (!Object.hasOwn(PROPERTY_DEFAULTS, name)) {
      ctx.addIssue({ code: "custom", path: [name], message: `unknown property '${name}'` });
    } else if (typeof text !== "string") {
      ctx.addIssue({ code: "custom", path: [name], message: "must be text" });
    } else if (text.length > PRESET_LIMITS.formulaLength) {
      ctx.addIssue({ code: "custom", path: [name], message: `is too long (the limit is ${PRESET_LIMITS.formulaLength} characters)` });
    } else {
      out[name] = text;
    }
  }
  return out;
});

const layerSchema = z.strictObject({
  shape: z.string("must be text").refine((s) => getShape(s) !== undefined, {
    error: (issue) => `unknown shape '${String(issue.input)}' (known: ${listShapes().map((s) => s.name).join(", ")})`,
  }),
  formulas: formulasSchema,
});

const sliderSchema = z
  .strictObject({ name: z.string("must be text"), value: num, min: num, max: num, step: num })
  .superRefine((s, ctx) => {
    try {
      checkSliders({ [s.name]: s.value }); // the pipeline's own rules: identifier regex and reserved names
    } catch (err) {
      if (!(err instanceof PipelineError)) throw err;
      ctx.addIssue({ code: "custom", path: ["name"], message: err.message });
    }
    if (!(s.min < s.max)) ctx.addIssue({ code: "custom", path: ["max"], message: "must be greater than min" });
    if (!(s.step > 0)) ctx.addIssue({ code: "custom", path: ["step"], message: "must be greater than 0" });
    if (s.value < s.min || s.value > s.max) ctx.addIssue({ code: "custom", path: ["value"], message: "must be between min and max" });
  });

const presetSchema = z
  .strictObject({
    version: z.literal(PRESET_VERSION),
    name: z
      .string("must be text")
      .trim()
      .min(1, "must not be empty")
      .max(PRESET_LIMITS.nameLength, `is too long (the limit is ${PRESET_LIMITS.nameLength} characters)`)
      .optional(),
    grid: gridSchema,
    seed: num,
    background: z.strictObject({ hue: num, saturation: num, lightness: num }),
    layers: z.array(layerSchema, "must be a list").max(PRESET_LIMITS.layers, `must have at most ${PRESET_LIMITS.layers} layers`),
    sliders: z.array(sliderSchema, "must be a list").max(PRESET_LIMITS.sliders, `must have at most ${PRESET_LIMITS.sliders} sliders`),
  })
  .superRefine((p, ctx) => {
    const seen = new Set<string>();
    p.sliders.forEach((s, i) => {
      if (seen.has(s.name)) ctx.addIssue({ code: "custom", path: ["sliders", i, "name"], message: `duplicate slider name '${s.name}'` });
      seen.add(s.name);
    });
  });

// Compile-time check that what the schema produces is the public Preset type.
const outputIsPreset = (p: z.output<typeof presetSchema>): Preset => p;
void outputIsPreset;

export type Migration = (data: Record<string, unknown>) => Record<string, unknown>;

/** Upgrade steps, keyed by the version they upgrade FROM (the step for version N produces version N + 1). Empty while only version 1 exists. */
export const MIGRATIONS: Readonly<Record<number, Migration>> = {};

/**
 * Check the version of a raw preset and run the upgrade steps up to `target`.
 * Rejects a missing, malformed or newer version with a message that says what to do.
 */
export function migratePreset(
  input: unknown,
  migrations: Readonly<Record<number, Migration>> = MIGRATIONS,
  target: number = PRESET_VERSION,
): { ok: true; data: Record<string, unknown> } | { ok: false; errors: string[] } {
  if (input === null || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: ["Preset must be a JSON object"] };
  }
  let data = input as Record<string, unknown>;
  let version = data.version;
  if (version === undefined) return { ok: false, errors: ["Missing 'version' (this app writes version 1)"] };
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return { ok: false, errors: ["'version' must be a whole number from 1"] };
  }
  if (version > target) {
    return {
      ok: false,
      errors: [`This preset has version ${version}, but this app only understands versions up to ${target}. Update the app to open it.`],
    };
  }
  while (version < target) {
    const step = migrations[version];
    if (!step) return { ok: false, errors: [`Cannot upgrade a version ${version} preset: no migration to version ${version + 1}`] };
    version += 1;
    data = { ...step(data), version };
  }
  return { ok: true, data };
}

function formatPath(path: readonly PropertyKey[]): string {
  let out = "";
  for (const segment of path) {
    if (typeof segment === "number") out += `[${segment}]`;
    else out += out === "" ? String(segment) : `.${String(segment)}`;
  }
  return out;
}

const MAX_REPORTED = 20;

/**
 * Validate unknown data (usually `JSON.parse` output) as a preset. Never throws: problems come back as
 * readable messages that start with the path of the field, for example `sliders[1].name: Invalid slider name 'a b'`.
 */
export function parsePreset(input: unknown): ParsePresetResult {
  const migrated = migratePreset(input);
  if (!migrated.ok) return migrated;
  const parsed = presetSchema.safeParse(migrated.data);
  if (parsed.success) return { ok: true, preset: parsed.data };
  const lines = parsed.error.issues.map((issue) => {
    const path = formatPath(issue.path);
    return path === "" ? issue.message : `${path}: ${issue.message}`;
  });
  const errors = lines.slice(0, MAX_REPORTED);
  if (lines.length > MAX_REPORTED) errors.push(`...and ${lines.length - MAX_REPORTED} more problems`);
  return { ok: false, errors };
}

/** The preset as pretty JSON with a fixed key order and a trailing newline: stable for diffs and files. */
export function serializePreset(preset: Preset): string {
  const ordered = {
    version: preset.version,
    ...(preset.name !== undefined ? { name: preset.name } : {}),
    grid: { kind: preset.grid.kind, cols: preset.grid.cols, rows: preset.grid.rows },
    seed: preset.seed,
    background: {
      hue: preset.background.hue,
      saturation: preset.background.saturation,
      lightness: preset.background.lightness,
    },
    layers: preset.layers.map((l) => ({ shape: l.shape, formulas: { ...l.formulas } })),
    sliders: preset.sliders.map((s) => ({ name: s.name, value: s.value, min: s.min, max: s.max, step: s.step })),
  };
  return `${JSON.stringify(ordered, null, 2)}\n`;
}
```

- [ ] **Step 5: Run the schema tests**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/preset/schema.test.ts < /dev/null`
Expected: all pass. If an exact message differs (zod wording), fix the schema's custom message, not the test, unless the difference is only zod's own wording for something not customised here (then report it before changing the test).

- [ ] **Step 6: Export from the core index and update the export test**

Add to `packages/core/src/index.ts`:

```ts
export { PRESET_VERSION, PRESET_LIMITS, parsePreset, serializePreset } from "./preset/schema";
export type { Preset, PresetGridKind, PresetLayer, PresetSlider, ParsePresetResult } from "./preset/schema";
```

In `packages/core/src/index.test.ts`, the "exports exactly the intended runtime set" list is sorted with `.sort()` (uppercase before lowercase). Insert `"PRESET_LIMITS", "PRESET_VERSION",` after `"MAX_CELLS",` (before `"PROPERTY_DEFAULTS"`), `"parsePreset",` after `"listShapes",`, and `"serializePreset",` after `"resolveGeometry",`.

- [ ] **Step 7: Run all core tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass (the 233 existing core tests plus the new ones).

- [ ] **Step 8: Commit**

```bash
git add packages/core pnpm-lock.yaml
git commit -m "feat(core): versioned preset schema with validation, serialization and migration hook"
```

**As built (review fix):** added `PRESET_LIMITS.cellLayers = 4_000_000`; a preset whose cols x rows x layers exceeds it is rejected with `layers: Too much work: N cells x M layers; limit is 4000000 cell-layers` (the 2,000,000 cell cap is unchanged, and the work check is skipped when that cap already fired). A huge non-integer `grid.cols` now reports only `must be a whole number`. Tests added for 2,000,000 x 1 (ok), 2,000,000 x 3 (rejected), 100 x 100 x 32 (ok) and the single-message case.

---

### Task 3: Shipped presets in core, with fingerprint tests

**Files:**
- Create: `packages/core/src/presets/shipped.ts`, `packages/core/src/presets/shipped.test.ts`
- Modify: `packages/core/src/index.ts`, `packages/core/src/index.test.ts`

- [ ] **Step 1: Write the tests** `packages/core/src/presets/shipped.test.ts`

The fingerprint is a small text summary per layer (record count and an FNV-1a hash of every property value rounded to 6 decimals), kept as an inline snapshot, so a change to the engine or to a preset that alters any cell value is noticed without storing megabytes of data.

```ts
import { describe, expect, it } from "vitest";
import { createHexGrid } from "../grid/hex";
import { createSquareGrid } from "../grid/square";
import type { Grid } from "../grid/types";
import { parsePreset, serializePreset, type Preset } from "../preset/schema";
import { evaluateScene } from "../scene";
import { SHIPPED_PRESETS } from "./shipped";

function gridOf(p: Preset): Grid {
  const { kind, cols, rows } = p.grid;
  return kind === "square" ? createSquareGrid(cols, rows) : createHexGrid(cols, rows, kind === "hex-pointy" ? "pointy" : "flat");
}

function evaluate(p: Preset) {
  const nonFinite: string[] = [];
  const scene = evaluateScene(
    gridOf(p),
    { background: p.background, layers: p.layers },
    {
      seed: p.seed,
      sliders: Object.fromEntries(p.sliders.map((s) => [s.name, s.value])),
      onNonFinite: (layer, property) => nonFinite.push(`layer ${layer + 1} ${property}`),
    },
  );
  return { scene, nonFinite };
}

/** FNV-1a over `property=value;` text with values rounded to 6 decimals (and -0 folded into 0). */
function fingerprint(p: Preset): string {
  const { scene } = evaluate(p);
  const layers = scene.layers.map((layer) => {
    let h = 0x811c9dc5;
    for (const record of layer.records) {
      for (const [property, value] of Object.entries(record.values)) {
        for (const ch of `${property}=${(value + 0).toFixed(6)};`) {
          h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
        }
      }
    }
    return `${layer.shape} x${layer.records.length} ${(h >>> 0).toString(16).padStart(8, "0")}`;
  });
  return `${p.name}: ${p.grid.kind} ${p.grid.cols}x${p.grid.rows} seed ${p.seed} | ${layers.join(" | ")}`;
}

describe("SHIPPED_PRESETS", () => {
  it("has the expected presets, each with a unique non-empty name", () => {
    const names = SHIPPED_PRESETS.map((p) => p.name);
    expect(names).toEqual([
      "Hexagon rings (square grid)",
      "Honeycomb (flat-top hex grid)",
      "Honeycomb (pointy-top hex grid)",
      "Noise field (with sliders)",
    ]);
    expect(new Set(names).size).toBe(names.length);
  });

  it.each(SHIPPED_PRESETS.map((p) => [p.name, p] as const))("%s passes the schema unchanged and round-trips", (_name, preset) => {
    const parsed = parsePreset(preset);
    expect(parsed).toEqual({ ok: true, preset });
    expect(parsePreset(JSON.parse(serializePreset(preset)))).toEqual({ ok: true, preset });
  });

  it.each(SHIPPED_PRESETS.map((p) => [p.name, p] as const))("%s evaluates with no errors and no non-finite fallbacks", (_name, preset) => {
    expect(evaluate(preset).nonFinite).toEqual([]);
  });

  it("produces the same cell records as when the presets were recorded (fingerprints)", () => {
    expect(SHIPPED_PRESETS.map(fingerprint)).toMatchInlineSnapshot();
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/presets/shipped.test.ts < /dev/null`
Expected: FAIL, cannot resolve `./shipped`.

- [ ] **Step 3: Implement** `packages/core/src/presets/shipped.ts`

The first three are the web's current presets, moved unchanged in content (formulas, grids, backgrounds); seed is 1 (the web's default seed) and `sliders` is empty. The fourth uses sliders.

```ts
import type { Preset, PresetLayer } from "../preset/schema";

const honeycombLayers = (rotation: string): PresetLayer[] => [
  {
    shape: "polygon",
    formulas: {
      sides: "6",
      size: "0.94",
      rotation,
      fillHue: "q * 30 + s * 12",
      fillSat: "0.6",
      fillLight: "0.3 + 0.2 * noise(u * 5, v * 5)",
      strokeWidth: "0.06",
      strokeHue: "q * 30 + s * 12 + 180",
      strokeLight: "0.65",
    },
  },
  {
    shape: "circle",
    formulas: {
      size: "0.25 + 0.2 * sin(x * 0.8 + y * 0.5)",
      fillHue: "q * 30 + s * 12 + 180",
      fillLight: "0.6",
    },
  },
];

/** Presets that ship with the app. The first is what a new session starts with. */
export const SHIPPED_PRESETS: readonly Preset[] = [
  {
    version: 1,
    name: "Hexagon rings (square grid)",
    grid: { kind: "square", cols: 20, rows: 20 },
    seed: 1,
    background: { hue: 220, saturation: 0.3, lightness: 0.08 },
    layers: [
      {
        shape: "polygon",
        formulas: {
          sides: "6",
          size: "0.5 + 0.4 * noise(u * 4, v * 4)",
          strokeWidth: "0.04 + 0.12 * v",
          strokeHue: "u * 300",
          strokeSat: "0.8",
          strokeLight: "0.55",
          fillHue: "u * 300 + 150",
          fillSat: "0.6",
          fillLight: "0.25 + 0.3 * noise(u * 6, v * 6)",
        },
      },
      {
        shape: "polygon",
        formulas: {
          size: "0.2 + 0.15 * sin(x * 0.7)",
          rotation: "pi / 6",
          fillAlpha: "0",
          strokeWidth: "0.03 + 0.04 * u",
          strokeHue: "(1 - u) * 300",
        },
      },
    ],
    sliders: [],
  },
  {
    version: 1,
    name: "Honeycomb (flat-top hex grid)",
    grid: { kind: "hex-flat", cols: 16, rows: 14 },
    seed: 1,
    background: { hue: 230, saturation: 0.25, lightness: 0.07 },
    layers: honeycombLayers("0"),
    sliders: [],
  },
  {
    version: 1,
    name: "Honeycomb (pointy-top hex grid)",
    grid: { kind: "hex-pointy", cols: 16, rows: 14 },
    seed: 1,
    background: { hue: 230, saturation: 0.25, lightness: 0.07 },
    layers: honeycombLayers("pi / 6"),
    sliders: [],
  },
  {
    version: 1,
    name: "Noise field (with sliders)",
    grid: { kind: "square", cols: 24, rows: 24 },
    seed: 1,
    background: { hue: 230, saturation: 0.2, lightness: 0.06 },
    layers: [
      {
        shape: "circle",
        formulas: {
          size: "0.35 + 0.55 * noise(u * scale, v * scale)",
          fillHue: "noise(u * scale + 10, v * scale + 10) * 120 + shift",
          fillSat: "0.7",
          fillLight: "0.35 + 0.3 * noise(u * scale + 20, v * scale + 20)",
        },
      },
    ],
    sliders: [
      { name: "scale", value: 4, min: 1, max: 12, step: 0.5 },
      { name: "shift", value: 200, min: 0, max: 360, step: 1 },
    ],
  },
];
```

- [ ] **Step 4: Export and update the export test**

In `packages/core/src/index.ts` add `export { SHIPPED_PRESETS } from "./presets/shipped";`. In `packages/core/src/index.test.ts` insert `"SHIPPED_PRESETS",` after `"PipelineError",` (before `"VARIABLE_DOCS"`).

- [ ] **Step 5: Run once so Vitest writes the inline snapshot, then review it**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core exec vitest run src/presets/shipped.test.ts < /dev/null`
Expected: PASS, and `toMatchInlineSnapshot()` is rewritten in the test file with four short lines (one per preset, each `name: kind CxR seed N | shape xCOUNT hash | ...`). Open the file and check: the counts are cells per layer (400, 224, 224, 576), there is one hash per layer, and the hashes are 8 hex digits. If the non-finite test fails for any preset, stop and report which property; do not edit formulas silently.

- [ ] **Step 6: Prove the fingerprints detect a change**

Temporarily change `"0.94"` to `"0.93"` in `honeycombLayers` in `shipped.ts`, run the same test file, and expect FAIL showing a different hash on the two honeycomb lines only. Then edit it back to `"0.94"` (the file is not committed yet, so do not use git to revert) and re-run: expect PASS.

- [ ] **Step 7: Run all core tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/core test < /dev/null && pnpm typecheck < /dev/null`
Expected: pass. (Typecheck will fail in `packages/web` only if something else was already broken; this task does not touch web.)

- [ ] **Step 8: Commit**

```bash
git add packages/core
git commit -m "feat(core): ship four full presets with cell-record fingerprint tests"
```

**As built (review fix):** the fingerprint helper now formats values with a `fixed6` function that maps `-0.000000` to `0.000000` (the plan's `value + 0` did not fold `-1e-9`), and it also hashes each record's cell (cx, cy, col, row, q, s where present) and, as a separate `bg` part of the line, the preset background. The inline snapshot lines therefore read `name: kind CxR seed N bg HASH | shape xCOUNT HASH | ...`. Meta-tests cover `fixed6` and show that changing one formula, the background hue or the grid kind changes the fingerprint.

---

### Task 4: Reducer `loadPreset`, converters, and the web uses the core presets

**Files:**
- Modify: `packages/web/src/state/editorState.ts`, `packages/web/src/state/editorState.test.ts`, `packages/web/src/components/ScenePanel.tsx`
- Delete: `packages/web/src/state/presets.ts`
- Create: `packages/web/src/state/toPreset.ts`, `packages/web/src/state/toPreset.test.ts`

- [ ] **Step 1: Write the failing tests**

Append to `packages/web/src/state/editorState.test.ts` (add `SHIPPED_PRESETS, type Preset` to a new import line `import { SHIPPED_PRESETS, type Preset } from "@gcc/core";` and remove the `PRESETS` import in Step 3):

```ts
describe("loadPreset", () => {
  const preset: Preset = {
    version: 1,
    name: "P",
    grid: { kind: "hex-pointy", cols: 7, rows: 9 },
    seed: 42,
    background: { hue: 1, saturation: 0.2, lightness: 0.3 },
    layers: [{ shape: "circle", formulas: { size: "k1" } }, { shape: "polygon", formulas: {} }],
    sliders: [{ name: "k1", value: 0.25, min: 0, max: 2, step: 0.25 }],
  };

  it("replaces grid, seed, background, layers and sliders, and resets the selection", () => {
    let s = reducer(start(), { type: "selectLayer", index: 1 });
    s = reducer(s, { type: "loadPreset", preset });
    expect([s.gridKind, s.colsText, s.rowsText, s.seed]).toEqual(["hex-pointy", "7", "9", 42]);
    expect(s.background).toEqual(preset.background);
    expect(s.layers.map(({ shape, formulas }) => ({ shape, formulas }))).toEqual(preset.layers);
    expect(s.sliders.map(({ id: _id, ...rest }) => rest)).toEqual(preset.sliders);
    expect(s.selected).toBe(0);
  });

  it("gives every layer and slider a fresh unique id and advances nextId", () => {
    const before = start();
    const s = reducer(before, { type: "loadPreset", preset });
    const ids = [...s.layers.map((l) => l.id), ...s.sliders.map((x) => x.id)];
    expect(new Set(ids).size).toBe(3);
    expect(Math.min(...ids)).toBeGreaterThanOrEqual(before.nextId);
    expect(s.nextId).toBe(Math.max(...ids) + 1);
  });

  it("copies the preset, so later edits never touch it", () => {
    const before = JSON.stringify(preset);
    let s = reducer(start(), { type: "loadPreset", preset });
    s = reducer(s, { type: "setFormula", index: 0, property: "size", text: "0.1" });
    s = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { value: 1 } });
    s = reducer(s, { type: "setBackground", patch: { hue: 99 } });
    expect(JSON.stringify(preset)).toBe(before);
  });

  it("restores the exact shipped presets (state to preset round trip)", () => {
    for (const p of SHIPPED_PRESETS) {
      const s = reducer(start(), { type: "loadPreset", preset: p });
      const back = toPreset(s, p.name);
      expect(back).toEqual({ ok: true, preset: p });
    }
  });
});
```

Add `import { toPreset } from "./toPreset";` to the top of the file. Create `packages/web/src/state/toPreset.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { initialState, reducer, type EditorState } from "./editorState";
import { toPreset } from "./toPreset";

const start = (): EditorState => initialState();

describe("toPreset", () => {
  it("turns the editor state into a valid preset with the given name", () => {
    const r = toPreset(start(), "Mine");
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.preset.name).toBe("Mine");
      expect(r.preset.grid).toEqual({ kind: "square", cols: 20, rows: 20 });
      expect(r.preset.seed).toBe(1);
      expect(r.preset.layers).toHaveLength(2);
      expect(r.preset.sliders).toEqual([]);
    }
  });

  it("leaves the name out when none is given", () => {
    const r = toPreset(start());
    expect(r.ok && "name" in r.preset).toBe(false);
  });

  it("drops blank formulas", () => {
    let s = reducer(start(), { type: "setFormula", index: 0, property: "size", text: "   " });
    s = reducer(s, { type: "setFormula", index: 0, property: "rotation", text: "pi / 4" });
    const r = toPreset(s);
    expect(r.ok && r.preset.layers[0].formulas.size).toBeUndefined();
    expect(r.ok && r.preset.layers[0].formulas.rotation).toBe("pi / 4");
  });

  it("saves the clamped grid size that is shown, and refuses empty or non-numeric size text", () => {
    const big = reducer(start(), { type: "setCols", text: "500" });
    const r = toPreset(big);
    expect(r.ok && r.preset.grid.cols).toBe(100);
    expect(toPreset(reducer(start(), { type: "setRows", text: "" }))).toEqual({
      ok: false,
      errors: ["Rows must be a number from 1 to 100"],
    });
  });

  it("ignores blank slider names and lets a later duplicate win, as evaluation does", () => {
    let s = reducer(start(), { type: "addSlider" });
    s = reducer(s, { type: "addSlider" });
    s = reducer(s, { type: "addSlider" });
    s = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { name: "  " } });
    s = reducer(s, { type: "updateSlider", id: s.sliders[1].id, patch: { name: "dup", value: 0.1 } });
    s = reducer(s, { type: "updateSlider", id: s.sliders[2].id, patch: { name: "dup", value: 0.9 } });
    const r = toPreset(s);
    expect(r.ok && r.preset.sliders).toEqual([{ name: "dup", value: 0.9, min: 0, max: 1, step: 0.01 }]);
  });

  it("refuses a state that cannot be a valid preset and says why", () => {
    let s = reducer(start(), { type: "addSlider" });
    s = reducer(s, { type: "updateSlider", id: s.sliders[0].id, patch: { name: "sin" } });
    const r = toPreset(s);
    expect(r).toEqual({ ok: false, errors: ["sliders[0].name: Slider name 'sin' is reserved"] });
  });
});
```

- [ ] **Step 2: Run to see failures**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/state < /dev/null`
Expected: FAIL (`toPreset` module missing, `loadPreset` unknown action).

- [ ] **Step 3: Implement the reducer changes** in `packages/web/src/state/editorState.ts`

Replace the first two import lines with:

```ts
import { DEFAULT_BACKGROUND, SHIPPED_PRESETS, type Background, type Preset, type SceneSpec } from "@gcc/core";
```

After the `SceneLoad` interface add:

```ts
/** The editor-state fields a preset sets, without ids (the reducer assigns those). */
export interface PresetLoad {
  gridKind: GridKindChoice;
  colsText: string;
  rowsText: string;
  seed: number;
  background: Background;
  layers: { shape: string; formulas: Record<string, string> }[];
  sliders: Omit<SliderState, "id">[];
}

/** Map a preset onto the editor's vocabulary, copying everything. */
export function presetToLoad(preset: Preset): PresetLoad {
  return {
    gridKind: preset.grid.kind,
    colsText: String(preset.grid.cols),
    rowsText: String(preset.grid.rows),
    seed: preset.seed,
    background: { ...preset.background },
    layers: preset.layers.map((l) => ({ shape: l.shape, formulas: { ...l.formulas } })),
    sliders: preset.sliders.map((s) => ({ name: s.name, value: s.value, min: s.min, max: s.max, step: s.step })),
  };
}
```

Add `| { type: "loadPreset"; preset: Preset }` as the last member of the `Action` union. Replace `initialState` with:

```ts
/** A fresh state: the given preset (default: the first shipped one) loaded into an empty editor. */
export function initialState(preset: Preset = SHIPPED_PRESETS[0]): EditorState {
  return reducer(
    {
      gridKind: "square",
      colsText: "20",
      rowsText: "20",
      seed: 1,
      background: { ...DEFAULT_BACKGROUND },
      layers: [],
      selected: 0,
      sliders: [],
      nextId: 1,
    },
    { type: "loadPreset", preset }
  );
}
```

Add this case to the `reducer` switch (after `loadScene`):

```ts
    case "loadPreset": {
      const p = presetToLoad(action.preset);
      const layers: LayerState[] = p.layers.map((l, i) => ({ id: state.nextId + i, shape: l.shape, formulas: l.formulas }));
      const sliders: SliderState[] = p.sliders.map((s, i) => ({ id: state.nextId + layers.length + i, ...s }));
      return {
        ...state,
        gridKind: p.gridKind,
        colsText: p.colsText,
        rowsText: p.rowsText,
        seed: p.seed,
        background: p.background,
        layers,
        selected: 0,
        sliders,
        nextId: state.nextId + layers.length + sliders.length,
      };
    }
```

`layersFrom` stays (used by `loadScene`). Now delete `packages/web/src/state/presets.ts` (`git rm packages/web/src/state/presets.ts`).

- [ ] **Step 4: Implement** `packages/web/src/state/toPreset.ts`

```ts
import { parsePreset, PRESET_VERSION, type ParsePresetResult } from "@gcc/core";
import { MAX_DIM, MIN_DIM, parseDim, type FrameInput } from "../evaluate";
import type { SliderState } from "./editorState";

/**
 * The working scene as a validated preset. The grid size is the clamped value that is on screen; blank formulas
 * and blank slider names are dropped, and a later duplicate slider wins, exactly as evaluation treats them, so
 * the saved image equals the shown image. Ends with `parsePreset`, so anything returned as ok is storable and
 * exportable; a state that cannot be a valid preset comes back as readable errors.
 */
export function toPreset(state: FrameInput, name?: string): ParsePresetResult {
  const cols = parseDim(state.colsText);
  const rows = parseDim(state.rowsText);
  if (!cols || !rows) {
    return { ok: false, errors: [`${!cols ? "Columns" : "Rows"} must be a number from ${MIN_DIM} to ${MAX_DIM}`] };
  }
  const byName = new Map<string, SliderState>();
  for (const s of state.sliders) if (s.name.trim() !== "") byName.set(s.name, s);
  return parsePreset({
    version: PRESET_VERSION,
    ...(name !== undefined ? { name } : {}),
    grid: { kind: state.gridKind, cols: cols.value, rows: rows.value },
    seed: state.seed,
    background: { ...state.background },
    layers: state.layers.map((l) => ({
      shape: l.shape,
      formulas: Object.fromEntries(Object.entries(l.formulas).filter(([, text]) => text.trim() !== "")),
    })),
    sliders: [...byName.values()].map(({ name: n, value, min, max, step }) => ({ name: n, value, min, max, step })),
  });
}
```

- [ ] **Step 5: Edit the existing tests and the ScenePanel select explicitly**

In `packages/web/src/state/editorState.test.ts`:
- Delete the line `import { PRESETS } from "./presets";`.
- Replace the whole `describe("presets", ...)` block (the one with "reproduce the App.tsx scenes" and "initialState layers and background equal PRESETS[0]") with:

```ts
describe("shipped presets as the starting scene", () => {
  it("has the four shipped presets", () => {
    expect(SHIPPED_PRESETS.map((p) => p.name)).toEqual([
      "Hexagon rings (square grid)",
      "Honeycomb (flat-top hex grid)",
      "Honeycomb (pointy-top hex grid)",
      "Noise field (with sliders)",
    ]);
    expect(SHIPPED_PRESETS[1].layers.map((l) => l.shape)).toEqual(["polygon", "circle"]);
    expect(SHIPPED_PRESETS[2].layers[0].formulas.rotation).toBe("pi / 6");
  });

  it("initialState layers and background equal the first shipped preset", () => {
    const s = start();
    expect(s.layers.map(({ shape, formulas }) => ({ shape, formulas }))).toEqual(SHIPPED_PRESETS[0].layers);
    expect(s.background).toEqual(SHIPPED_PRESETS[0].background);
  });
});
```

- In the `loadScene` test "copies formulas so later edits never touch the preset", replace `const preset = PRESETS[0];` with `const preset = SHIPPED_PRESETS[0];`.
- The import `import { SHIPPED_PRESETS, type Preset } from "@gcc/core";` added in Step 1 serves both.

In `packages/web/src/components/ScenePanel.tsx`: replace `import { PRESETS } from "../state/presets";` with `import { SHIPPED_PRESETS } from "@gcc/core";`, and replace the select's `onChange` and options with:

```tsx
          onChange={(e) => {
            const preset = SHIPPED_PRESETS.find((p) => p.name === e.target.value);
            if (preset) {
              dispatch({ type: "loadPreset", preset });
              setDraft(null);
              setMessage(null);
            }
          }}>
          <option value="">(load a preset)</option>
          {SHIPPED_PRESETS.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
```

(Task 6 moves this select into the Presets panel; until then the existing tests keep finding it in the Scene panel.)

- [ ] **Step 6: Run all web tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass, including the untouched panel tests ("lists the presets and loads one, including its grid", "resets the preset select after loading").

- [ ] **Step 7: Commit**

```bash
git add -A packages/web/src
git commit -m "feat(web): load whole presets (grid, seed, sliders) and convert editor state to a preset"
```

**As built:** implemented as written; no code changes were needed. Deviation in process only: the implementation was written before the new tests were run, so the red step (missing `toPreset` module, unknown `loadPreset` action) was not observed. The old web `state/presets.ts` had no other importers (only `editorState.ts`, its test and `ScenePanel.tsx`). The two old `presets` tests were replaced by two equivalents (`shipped presets as the starting scene`). Totals after this task: 264 core, 209 web.

---

### Task 5: Saved-presets store and draft storage

**Files:**
- Create: `packages/web/src/storage/presetStore.ts`, `packages/web/src/storage/presetStore.test.ts`, `packages/web/src/test/memoryStorage.ts`, `packages/web/src/test/isolation.test.ts`
- Modify: `packages/web/src/test/setup.ts`

- [ ] **Step 1: Create the fake storage** `packages/web/src/test/memoryStorage.ts`

```ts
import type { StorageLike } from "../storage/presetStore";

/** An in-memory Storage for tests, with switches to make reads or writes fail like a blocked or full browser store. */
export class MemoryStorage implements StorageLike {
  readonly data = new Map<string, string>();
  failReads = false;
  failWrites = false;

  getItem(key: string): string | null {
    if (this.failReads) throw new Error("storage blocked");
    return this.data.get(key) ?? null;
  }
  setItem(key: string, value: string): void {
    if (this.failWrites) throw new DOMException("quota exceeded", "QuotaExceededError");
    this.data.set(key, value);
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}
```

- [ ] **Step 2: Write the failing tests** `packages/web/src/storage/presetStore.test.ts`

```ts
import { describe, expect, it } from "vitest";
import { SHIPPED_PRESETS, type Preset } from "@gcc/core";
import { MemoryStorage } from "../test/memoryStorage";
import { browserStorage, createPresetStore, DRAFT_KEY, MAX_SAVED, PRESETS_BACKUP_KEY, PRESETS_KEY } from "./presetStore";

const named = (name: string, seed = 1): Preset => ({ ...SHIPPED_PRESETS[0], name, seed });

describe("saved presets", () => {
  it("starts empty and lists what was saved, in order", () => {
    const store = createPresetStore(new MemoryStorage());
    expect(store.list()).toEqual({ presets: [], notices: [] });
    expect(store.save(named("B"))).toEqual({ ok: true, replaced: null });
    expect(store.save(named("A"))).toEqual({ ok: true, replaced: null });
    expect(store.list().presets.map((p) => p.name)).toEqual(["B", "A"]);
  });

  it("replaces a preset with the same name, ignoring case, keeping its position, and returns the old one", () => {
    const store = createPresetStore(new MemoryStorage());
    store.save(named("First", 1));
    store.save(named("Second", 2));
    const r = store.save(named("FIRST", 9));
    expect(r.ok && r.replaced?.seed).toBe(1);
    const list = store.list().presets;
    expect(list.map((p) => [p.name, p.seed])).toEqual([["FIRST", 9], ["Second", 2]]);
  });

  it("removes by name and returns what was removed", () => {
    const store = createPresetStore(new MemoryStorage());
    store.save(named("A"));
    store.save(named("B"));
    const r = store.remove("a");
    expect(r.ok && r.removed?.name).toBe("A");
    expect(store.list().presets.map((p) => p.name)).toEqual(["B"]);
    expect(store.remove("nope")).toEqual({ ok: true, removed: null });
  });

  it("refuses an unnamed or invalid preset", () => {
    const store = createPresetStore(new MemoryStorage());
    const { name: _n, ...unnamed } = SHIPPED_PRESETS[0];
    expect(store.save(unnamed as Preset)).toEqual({ ok: false, error: "A saved preset needs a name" });
    const bad = { ...named("Bad"), layers: [{ shape: "star", formulas: {} }] } as Preset;
    const r = store.save(bad);
    expect(!r.ok && r.error).toMatch(/layers\[0\]\.shape/);
  });

  it("stops at MAX_SAVED presets", () => {
    const store = createPresetStore(new MemoryStorage());
    for (let i = 0; i < MAX_SAVED; i++) expect(store.save(named(`P${i}`)).ok).toBe(true);
    const r = store.save(named("one too many"));
    expect(!r.ok && r.error).toMatch(/at most 100/);
    expect(store.save(named("P0", 5)).ok).toBe(true); // replacing is still allowed
  });

  it("skips invalid entries with a notice, keeps them in storage, and still lists the good ones", () => {
    const mem = new MemoryStorage();
    const good = named("Good");
    mem.setItem(PRESETS_KEY, JSON.stringify({ version: 1, presets: [good, { version: 7, name: "Future" }, "junk"] }));
    const store = createPresetStore(mem);
    const listing = store.list();
    expect(listing.presets.map((p) => p.name)).toEqual(["Good"]);
    expect(listing.notices).toEqual(["2 saved presets could not be read and were skipped (they are left in storage)."]);
    store.save(named("New"));
    const raw = JSON.parse(mem.getItem(PRESETS_KEY)!) as { presets: unknown[] };
    expect(raw.presets).toHaveLength(4); // the two unreadable entries survived the write
  });

  it("treats an unreadable blob as empty, says so, and backs it up before the first write", () => {
    const mem = new MemoryStorage();
    mem.setItem(PRESETS_KEY, "{ not json");
    const store = createPresetStore(mem);
    const listing = store.list();
    expect(listing.presets).toEqual([]);
    expect(listing.notices[0]).toMatch(/could not be read/);
    expect(store.save(named("Fresh")).ok).toBe(true);
    expect(mem.getItem(PRESETS_BACKUP_KEY)).toBe("{ not json");
    expect(store.list().presets.map((p) => p.name)).toEqual(["Fresh"]);
  });

  it("reports a full or blocked store on write and leaves the old data alone", () => {
    const mem = new MemoryStorage();
    const store = createPresetStore(mem);
    store.save(named("Keep"));
    mem.failWrites = true;
    const r = store.save(named("Lost"));
    expect(r).toEqual({ ok: false, error: "Could not save: the browser storage is full or blocked." });
    mem.failWrites = false;
    expect(store.list().presets.map((p) => p.name)).toEqual(["Keep"]);
  });

  it("copes with storage that is unavailable or throws on read", () => {
    const none = createPresetStore(null);
    expect(none.list()).toEqual({ presets: [], notices: ["Saving presets is not available in this browser."] });
    expect(none.save(named("X"))).toEqual({ ok: false, error: "Saving presets is not available in this browser." });
    expect(none.loadDraft()).toEqual({ preset: null, notice: null });
    expect(none.saveDraft(named("X"))).toBe(false);

    const mem = new MemoryStorage();
    mem.failReads = true;
    const store = createPresetStore(mem);
    expect(store.list().notices).toEqual(["Saving presets is not available in this browser."]);
    expect(store.loadDraft()).toEqual({ preset: null, notice: null });
  });
});

describe("draft", () => {
  it("round-trips a preset", () => {
    const store = createPresetStore(new MemoryStorage());
    expect(store.loadDraft()).toEqual({ preset: null, notice: null });
    expect(store.saveDraft(SHIPPED_PRESETS[3])).toBe(true);
    expect(store.loadDraft()).toEqual({ preset: SHIPPED_PRESETS[3], notice: null });
  });

  it("explains a draft that cannot be restored and falls back", () => {
    const mem = new MemoryStorage();
    const store = createPresetStore(mem);
    mem.setItem(DRAFT_KEY, "{ nope");
    expect(store.loadDraft().preset).toBeNull();
    expect(store.loadDraft().notice).toMatch(/autosaved scene could not be restored/);
    mem.setItem(DRAFT_KEY, JSON.stringify({ ...SHIPPED_PRESETS[0], version: 2 }));
    expect(store.loadDraft().notice).toMatch(/versions up to 1/);
  });

  it("returns false when the write fails", () => {
    const mem = new MemoryStorage();
    mem.failWrites = true;
    expect(createPresetStore(mem).saveDraft(SHIPPED_PRESETS[0])).toBe(false);
  });
});

describe("browserStorage", () => {
  it("returns the window's localStorage, or null when reading it throws", () => {
    const fake = {} as Storage;
    expect(browserStorage({ localStorage: fake })).toBe(fake);
    expect(browserStorage({ get localStorage(): Storage { throw new Error("blocked"); } })).toBeNull();
  });
});
```

`packages/web/src/test/isolation.test.ts` (proves the setup clears localStorage between tests; the two tests must run in this order, which Vitest guarantees within a file):

```ts
import { describe, expect, it } from "vitest";

describe("localStorage isolation", () => {
  it("lets a test write to localStorage", () => {
    window.localStorage.setItem("leak", "1");
    expect(window.localStorage.getItem("leak")).toBe("1");
  });

  it("starts the next test with an empty localStorage", () => {
    expect(window.localStorage.getItem("leak")).toBeNull();
    expect(window.localStorage.length).toBe(0);
  });
});
```

- [ ] **Step 3: Run to see them fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/storage src/test/isolation.test.ts < /dev/null`
Expected: FAIL (`presetStore` missing; the isolation test's second case fails because nothing clears storage yet).

- [ ] **Step 4: Clear storage between tests** in `packages/web/src/test/setup.ts`: change the `afterEach` line to

```ts
afterEach(() => {
  cleanup();
  window.localStorage.clear(); // no test may see another test's saved presets or draft
});
```

- [ ] **Step 5: Implement** `packages/web/src/storage/presetStore.ts`

```ts
import { parsePreset, serializePreset, type Preset } from "@gcc/core";

export const PRESETS_KEY = "gcc.presets.v1";
/** Where an unreadable saved-presets blob is copied before the first write replaces it. */
export const PRESETS_BACKUP_KEY = "gcc.presets.v1.unreadable";
export const DRAFT_KEY = "gcc.draft.v1";
export const MAX_SAVED = 100;

/** The part of the Web Storage API the app uses; a fake can implement it in tests. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** `window.localStorage`, or null when the browser blocks it (reading the property can throw). */
export function browserStorage(win: { readonly localStorage: Storage } | undefined = typeof window === "undefined" ? undefined : window): StorageLike | null {
  try {
    return win?.localStorage ?? null;
  } catch {
    return null;
  }
}

export interface ListResult {
  presets: Preset[];
  /** Things the user should know: unreadable entries, unavailable storage. */
  notices: string[];
}
export type SaveResult = { ok: true; replaced: Preset | null } | { ok: false; error: string };
export type RemoveResult = { ok: true; removed: Preset | null } | { ok: false; error: string };
export interface DraftResult {
  preset: Preset | null;
  notice: string | null;
}

export interface PresetStore {
  list(): ListResult;
  /** Needs a name. A preset with the same name (ignoring case) is replaced in place. */
  save(preset: Preset): SaveResult;
  remove(name: string): RemoveResult;
  loadDraft(): DraftResult;
  saveDraft(preset: Preset): boolean;
}

const UNAVAILABLE = "Saving presets is not available in this browser.";
const WRITE_FAILED = "Could not save: the browser storage is full or blocked.";

const sameName = (a: string | undefined, b: string) => a !== undefined && a.trim().toLowerCase() === b.trim().toLowerCase();

export function createPresetStore(storage: StorageLike | null = browserStorage()): PresetStore {
  /** The stored entries as raw values, so entries this version cannot read survive a write. */
  type Stored = { entries: unknown[]; unreadable: string | null } | null; // null: storage unavailable

  function read(): Stored {
    if (!storage) return null;
    let raw: string | null;
    try {
      raw = storage.getItem(PRESETS_KEY);
    } catch {
      return null;
    }
    if (raw === null) return { entries: [], unreadable: null };
    try {
      const data: unknown = JSON.parse(raw);
      const presets = (data as { presets?: unknown } | null)?.presets;
      if (Array.isArray(presets)) return { entries: presets, unreadable: null };
    } catch {
      // fall through: unreadable
    }
    return { entries: [], unreadable: raw };
  }

  function write(blob: NonNullable<Stored>, entries: unknown[]): boolean {
    try {
      if (blob.unreadable !== null) storage!.setItem(PRESETS_BACKUP_KEY, blob.unreadable);
      storage!.setItem(PRESETS_KEY, JSON.stringify({ version: 1, presets: entries }));
      return true;
    } catch {
      return false;
    }
  }

  /** Valid, named entries with their index in the raw list. */
  function readable(entries: unknown[]): { index: number; preset: Preset }[] {
    const out: { index: number; preset: Preset }[] = [];
    entries.forEach((entry, index) => {
      const r = parsePreset(entry);
      if (r.ok && r.preset.name !== undefined) out.push({ index, preset: r.preset });
    });
    return out;
  }

  return {
    list() {
      const blob = read();
      if (!blob) return { presets: [], notices: [UNAVAILABLE] };
      const good = readable(blob.entries);
      const notices: string[] = [];
      if (blob.unreadable !== null) {
        notices.push("Saved presets could not be read, so none are shown. They are kept as a backup if you save a new one.");
      }
      const skipped = blob.entries.length - good.length;
      if (skipped > 0) {
        notices.push(`${skipped} saved preset${skipped === 1 ? "" : "s"} could not be read and ${skipped === 1 ? "was" : "were"} skipped (they are left in storage).`);
      }
      return { presets: good.map((g) => g.preset), notices };
    },

    save(preset) {
      if (preset.name === undefined || preset.name.trim() === "") return { ok: false, error: "A saved preset needs a name" };
      const checked = parsePreset(preset);
      if (!checked.ok) return { ok: false, error: checked.errors.join("; ") };
      const blob = read();
      if (!blob) return { ok: false, error: UNAVAILABLE };
      const entries = [...blob.entries];
      const existing = readable(entries).find((g) => sameName(g.preset.name, checked.preset.name!));
      if (existing) {
        entries[existing.index] = checked.preset;
      } else {
        if (readable(entries).length >= MAX_SAVED) return { ok: false, error: `You can keep at most ${MAX_SAVED} saved presets; delete one first.` };
        entries.push(checked.preset);
      }
      if (!write(blob, entries)) return { ok: false, error: WRITE_FAILED };
      return { ok: true, replaced: existing?.preset ?? null };
    },

    remove(name) {
      const blob = read();
      if (!blob) return { ok: false, error: UNAVAILABLE };
      const found = readable(blob.entries).find((g) => sameName(g.preset.name, name));
      if (!found) return { ok: true, removed: null };
      const entries = blob.entries.filter((_, i) => i !== found.index);
      if (!write(blob, entries)) return { ok: false, error: WRITE_FAILED };
      return { ok: true, removed: found.preset };
    },

    loadDraft() {
      if (!storage) return { preset: null, notice: null };
      let raw: string | null;
      try {
        raw = storage.getItem(DRAFT_KEY);
      } catch {
        return { preset: null, notice: null };
      }
      if (raw === null) return { preset: null, notice: null };
      const fail = (why: string): DraftResult => ({
        preset: null,
        notice: `The autosaved scene could not be restored (${why}); the default scene was loaded instead.`,
      });
      let data: unknown;
      try {
        data = JSON.parse(raw);
      } catch {
        return fail("it is not valid JSON");
      }
      const r = parsePreset(data);
      return r.ok ? { preset: r.preset, notice: null } : fail(r.errors[0]);
    },

    saveDraft(preset) {
      if (!storage) return false;
      try {
        storage.setItem(DRAFT_KEY, serializePreset(preset));
        return true;
      } catch {
        return false;
      }
    },
  };
}
```

- [ ] **Step 6: Run the tests and the whole web suite**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass. One thing to check in the "MAX_SAVED" test: it saves 100 presets, so it is the slowest store test; if it takes more than a second, lower `MAX_SAVED` in the test by exporting a smaller value is NOT allowed; report the timing instead.

- [ ] **Step 7: Commit**

```bash
git add packages/web/src
git commit -m "feat(web): localStorage preset store and draft with validation on read"
```

**As built:** implemented as written; no code changes were needed. Red step observed first: the isolation test failed (`expected '1' to be null`) and the store test file failed on the missing `presetStore` module. The 100-preset MAX_SAVED test takes about 320 ms. Totals after this task: 264 core, 224 web.

**As built (review fix):** `remove` now returns `index` (-1 when nothing was removed), a `restore` method was added, and unreadable-blob backups no longer overwrite an earlier backup; see Task 6.

---

### Task 6: Presets panel (shipped and saved presets)

**Files:**
- Create: `packages/web/src/components/PresetsPanel.tsx`, `packages/web/src/components/PresetsPanel.test.tsx`
- Modify: `packages/web/src/components/ScenePanel.tsx`, `packages/web/src/App.tsx`

Layout: the aside order becomes Grid, Background, Layers (tabs + editor), Sliders, Presets, Scene. The shipped-preset select moves from the Scene panel into the Presets panel with the same `id="preset"` and label `Preset`, so the existing tests that use `getByLabelText("Preset")` keep working.

- [ ] **Step 1: Write the failing tests** `packages/web/src/components/PresetsPanel.test.tsx`

```tsx
import { describe, expect, it } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SHIPPED_PRESETS } from "@gcc/core";
import { App } from "../App";
import { createPresetStore, PRESETS_KEY } from "../storage/presetStore";
import { MemoryStorage } from "../test/memoryStorage";

const setup = (mem = new MemoryStorage()) => {
  const store = createPresetStore(mem);
  render(<App store={store} />);
  return { store, mem, user: userEvent.setup() };
};
const tabs = () => screen.getAllByRole("tab").map((t) => t.textContent);
const seed = () => (screen.getByLabelText("Seed") as HTMLInputElement).value;

describe("presets panel: shipped presets", () => {
  it("restores grid, seed and sliders, not only layers and background", async () => {
    const { user } = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "99" } });
    expect(seed()).toBe("99");
    await user.selectOptions(screen.getByLabelText("Preset"), "Noise field (with sliders)");
    expect(seed()).toBe("1");
    expect((screen.getByLabelText("Columns") as HTMLInputElement).value).toBe("24");
    expect((screen.getByLabelText("scale value") as HTMLInputElement).value).toBe("4");
    expect((screen.getByLabelText("shift value") as HTMLInputElement).value).toBe("200");
    expect(tabs()).toEqual(["Layer 1: circle"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("lists every shipped preset", () => {
    setup();
    const options = Array.from((screen.getByLabelText("Preset") as HTMLSelectElement).options).map((o) => o.value);
    expect(options).toEqual(["", ...SHIPPED_PRESETS.map((p) => p.name)]);
  });
});

describe("presets panel: saved presets", () => {
  it("saves the working scene under a name and lists it", async () => {
    const { user, store } = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "7" } });
    await user.type(screen.getByLabelText("Preset name"), "My scene");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("button", { name: "Load My scene" })).toBeTruthy();
    expect(screen.getByText('Saved "My scene".')).toBeTruthy();
    expect(store.list().presets.map((p) => [p.name, p.seed])).toEqual([["My scene", 7]]);
  });

  it("asks for a name first", async () => {
    const { user } = setup();
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toMatch(/Enter a name/);
  });

  it("explains why the scene cannot be saved and saves nothing", async () => {
    const { user, store } = setup();
    await user.clear(screen.getByLabelText("Columns"));
    await user.type(screen.getByLabelText("Preset name"), "Broken");
    await user.click(screen.getByRole("button", { name: "Save" }));
    // The status bar shows the same problem, so look only inside the Presets panel.
    expect(within(screen.getByRole("region", { name: "Presets" })).getByRole("alert").textContent).toMatch(/Columns must be a number/);
    expect(store.list().presets).toEqual([]);
  });

  it("loads a saved preset back into the editor and puts its name in the name field", async () => {
    const { user } = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "7" } });
    await user.type(screen.getByLabelText("Preset name"), "Seven");
    await user.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "55" } });
    await user.clear(screen.getByLabelText("Preset name"));
    await user.click(screen.getByRole("button", { name: "Load Seven" }));
    expect(seed()).toBe("7");
    expect((screen.getByLabelText("Preset name") as HTMLInputElement).value).toBe("Seven");
  });

  it("replaces a preset with the same name and Undo brings the old one back", async () => {
    const { user, store } = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "1" } });
    await user.type(screen.getByLabelText("Preset name"), "Same");
    await user.click(screen.getByRole("button", { name: "Save" }));
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "2" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText('Replaced the saved preset "Same".')).toBeTruthy();
    expect(store.list().presets.map((p) => p.seed)).toEqual([2]);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(store.list().presets.map((p) => p.seed)).toEqual([1]);
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
  });

  it("deletes a preset and Undo restores it", async () => {
    const { user, store } = setup();
    await user.type(screen.getByLabelText("Preset name"), "Gone");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(screen.getByRole("button", { name: "Delete Gone" }));
    expect(screen.queryByRole("button", { name: "Load Gone" })).toBeNull();
    expect(store.list().presets).toEqual([]);
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(screen.getByRole("button", { name: "Load Gone" })).toBeTruthy();
    expect(store.list().presets.map((p) => p.name)).toEqual(["Gone"]);
  });

  it("shows a notice for saved presets that cannot be read, and still lists the good ones", () => {
    const mem = new MemoryStorage();
    mem.setItem(PRESETS_KEY, JSON.stringify({ version: 1, presets: [{ ...SHIPPED_PRESETS[0], name: "Fine" }, { version: 9 }] }));
    setup(mem);
    expect(screen.getByRole("button", { name: "Load Fine" })).toBeTruthy();
    expect(screen.getByText(/1 saved preset could not be read and was skipped/)).toBeTruthy();
  });

  it("says so when storage is unavailable, and Save reports it", async () => {
    render(<App store={createPresetStore(null)} />);
    expect(screen.getByText("Saving presets is not available in this browser.")).toBeTruthy();
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Preset name"), "X");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toBe("Saving presets is not available in this browser.");
  });

  it("keeps the saved list inside its own labelled list", async () => {
    const { user } = setup();
    await user.type(screen.getByLabelText("Preset name"), "Listed");
    await user.click(screen.getByRole("button", { name: "Save" }));
    const list = screen.getByRole("list", { name: "Saved presets" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
  });
});
```

- [ ] **Step 2: Run to see it fail**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/components/PresetsPanel.test.tsx < /dev/null`
Expected: FAIL (`App` has no `store` prop; there is no "Preset name" field).

- [ ] **Step 3: Implement** `packages/web/src/components/PresetsPanel.tsx`

```tsx
import { useState, type Dispatch } from "react";
import { SHIPPED_PRESETS, type Preset } from "@gcc/core";
import type { Action, EditorState } from "../state/editorState";
import { toPreset } from "../state/toPreset";
import type { PresetStore } from "../storage/presetStore";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800";
const box = "min-w-0 rounded border border-neutral-700 bg-neutral-900 px-2 py-1";

type Message = { tone: "info" | "error"; lines: string[] };
type Undo = { restore: Preset };

interface Props {
  state: EditorState;
  dispatch: Dispatch<Action>;
  store: PresetStore;
  /** A one-time notice from startup (for example a draft that could not be restored). */
  startupNotice?: string | null;
}

export function PresetsPanel({ state, dispatch, store, startupNotice = null }: Props) {
  const [listing, setListing] = useState(() => store.list());
  const [name, setName] = useState("");
  const [message, setMessage] = useState<Message | null>(startupNotice ? { tone: "info", lines: [startupNotice] } : null);
  const [undo, setUndo] = useState<Undo | null>(null);

  const say = (tone: Message["tone"], ...lines: string[]) => setMessage({ tone, lines });
  const refresh = () => setListing(store.list());

  const save = () => {
    const trimmed = name.trim();
    if (trimmed === "") return say("error", "Enter a name for the preset first.");
    const made = toPreset(state, trimmed);
    if (!made.ok) return say("error", ...made.errors);
    const saved = store.save(made.preset);
    if (!saved.ok) return say("error", saved.error);
    refresh();
    setUndo(saved.replaced ? { restore: saved.replaced } : null);
    say("info", saved.replaced ? `Replaced the saved preset "${trimmed}".` : `Saved "${trimmed}".`);
  };

  const load = (preset: Preset) => {
    dispatch({ type: "loadPreset", preset });
    setName(preset.name ?? "");
    setUndo(null);
    say("info", `Loaded "${preset.name ?? "preset"}".`);
  };

  const remove = (preset: Preset) => {
    const removed = store.remove(preset.name!);
    if (!removed.ok) return say("error", removed.error);
    refresh();
    setUndo(removed.removed ? { restore: removed.removed } : null);
    say("info", `Deleted "${preset.name}".`);
  };

  const undoLast = () => {
    if (!undo) return;
    const restored = store.save(undo.restore);
    if (!restored.ok) return say("error", restored.error);
    refresh();
    setUndo(null);
    say("info", `Restored "${undo.restore.name}".`);
  };

  const notices = [...listing.notices];

  return (
    <section aria-labelledby="presets-heading" className="flex flex-col gap-2 text-sm">
      <h2 id="presets-heading" className="font-semibold">Presets</h2>
      <div className="flex items-center gap-2">
        <label htmlFor="preset">Preset</label>
        <select id="preset" className={`${box} flex-1`} value=""
          onChange={(e) => {
            const preset = SHIPPED_PRESETS.find((p) => p.name === e.target.value);
            if (preset) load(preset);
          }}>
          <option value="">(load a preset)</option>
          {SHIPPED_PRESETS.map((p) => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
      </div>

      <div className="flex items-center gap-2">
        <label htmlFor="preset-name">Preset name</label>
        <input id="preset-name" type="text" maxLength={80} className={`${box} flex-1`} value={name}
          onChange={(e) => setName(e.target.value)} />
        <button type="button" className={btn} onClick={save}>Save</button>
      </div>

      <ul aria-label="Saved presets" className="flex flex-col gap-1">
        {listing.presets.map((p) => (
          <li key={p.name} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{p.name}</span>
            <button type="button" className={btn} aria-label={`Load ${p.name}`} onClick={() => load(p)}>Load</button>
            <button type="button" className={btn} aria-label={`Delete ${p.name}`} onClick={() => remove(p)}>Delete</button>
          </li>
        ))}
      </ul>
      {listing.presets.length === 0 && <p className="text-neutral-400">No saved presets yet.</p>}

      {message?.tone === "error" && (
        <ul role="alert" className="list-disc pl-5 text-red-400">
          {message.lines.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
      )}
      <div className="flex items-center gap-2">
        <p aria-live="polite" className="min-h-5 flex-1 text-neutral-300">
          {[...(message?.tone === "info" ? message.lines : []), ...notices].join(" ")}
        </p>
        {undo && <button type="button" className={btn} onClick={undoLast}>Undo</button>}
      </div>
    </section>
  );
}
```

- [ ] **Step 4: Remove the select from `ScenePanel` and wire the panel into `App`**

`packages/web/src/components/ScenePanel.tsx`: delete the import of `SHIPPED_PRESETS` and the whole `<div className="flex items-center gap-2">...<select id="preset">...</select></div>` block (the label, select and options). Nothing else changes in this task.

`packages/web/src/App.tsx` (full replacement of the file; it keeps Task 1's delay prop and adds the store):

```tsx
import { useEffect, useReducer, useState } from "react";
import { reducer, initialState } from "./state/editorState";
import type { Frame } from "./evaluate";
import { useFrameState } from "./useFrame";
import { createPresetStore, type PresetStore } from "./storage/presetStore";
import { CanvasView } from "./components/CanvasView";
import { StatusBar } from "./components/StatusBar";
import { GridPanel } from "./components/GridPanel";
import { BackgroundPanel } from "./components/BackgroundPanel";
import { LayerTabs } from "./components/LayerTabs";
import { LayerEditor } from "./components/LayerEditor";
import { SlidersPanel } from "./components/SlidersPanel";
import { PresetsPanel } from "./components/PresetsPanel";
import { ScenePanel } from "./components/ScenePanel";
import { SplitPane } from "./components/SplitPane";

interface AppProps {
  /** Milliseconds to wait before recomputing a large grid after an edit. 0 (the default) computes at once. */
  frameDelayMs?: number;
  /** Where presets are saved. Defaults to the browser's localStorage. */
  store?: PresetStore;
}

export function App({ frameDelayMs = 0, store: injected }: AppProps) {
  const [store] = useState(() => injected ?? createPresetStore());
  const [state, dispatch] = useReducer(reducer, undefined, initialState);
  const { result, pending } = useFrameState(state, frameDelayMs);
  const [frame, setFrame] = useState<Frame | null>(null);
  useEffect(() => {
    if (result.ok) setFrame(result.frame);
  }, [result]);

  return (
    <SplitPane
      left={
        <main className="flex flex-col gap-2" aria-busy={pending}>
          <CanvasView frame={frame} />
          <StatusBar error={result.ok ? null : result.error} warnings={result.ok ? result.frame.warnings : []} pending={pending} />
        </main>
      }
      right={
        <aside className="flex flex-col gap-4">
          <GridPanel state={state} dispatch={dispatch} />
          <BackgroundPanel state={state} dispatch={dispatch} />
          <LayerTabs state={state} dispatch={dispatch} errorLayerIndex={result.ok ? undefined : result.layerIndex} />
          <LayerEditor state={state} dispatch={dispatch} error={result.ok ? null : result} />
          <SlidersPanel state={state} dispatch={dispatch} />
          <PresetsPanel state={state} dispatch={dispatch} store={store} />
          <ScenePanel state={state} dispatch={dispatch} />
        </aside>
      }
    />
  );
}
```

- [ ] **Step 5: Run all web tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass. The existing tests that selected a preset with `getByLabelText("Preset")` now find the select in the Presets panel; the Scene panel hint text (`Scene JSON covers the background and layers; grid and sliders are set above.`) is unchanged. Without an injected store, `App` uses jsdom's `localStorage` (cleared after each test).

- [ ] **Step 6: Commit**

```bash
git add packages/web/src
git commit -m "feat(web): Presets panel with shipped presets, named saves, load, delete and undo"
```

**As built:** implemented as written; no code changes were needed. Red step observed first (9 of 11 tests failed: no "Preset name" field, `App` ignores `store`). Totals after this task: 264 core, 235 web.

**As built (review fixes, 4-6):** (1) `EditorState` gained `loadCount`, bumped by `loadScene` and `loadPreset`; `App` uses it as the `key` of `ScenePanel`, so the Scene JSON draft and message reset on every load (overlaps Task 9's "modified" hint: that task can compare against `loadCount` instead of adding its own signal). (2) `PresetStore.remove` also returns the raw `index`; new `restore(preset, index)` re-inserts at that index and refuses (`conflict: true`, "Cannot undo: a preset named ... exists now.") when the name is taken; Undo after Delete uses it and drops the undo on conflict, while Undo after a replace still uses `save`. A delete of an entry already gone says so and offers no Undo. (3) A blob whose `version` is not 1, or with no `presets` array, is unreadable; its backup goes to `gcc.presets.v1.unreadable`, or `.2` to `.5` if that slot holds a different blob (the last slot is reused when all five are taken, the first is never overwritten); the notice names the key. (4) Focus moves to the next (else previous) Load after Delete, the name field when the list is empty, and the restored Load after Undo. Also: list keys are index+name, the panel listens for window `storage` events, store notices render in a plain paragraph outside the aria-live region. Totals: 264 core, 246 web.

---

### Task 7: JSON export and import

**Files:**
- Create: `packages/web/src/files.ts`, `packages/web/src/files.test.ts`, `packages/web/src/components/ExportImport.tsx`, `packages/web/src/components/ExportImport.test.tsx`
- Modify: `packages/web/src/components/PresetsPanel.tsx`

- [ ] **Step 1: Write the failing helper tests** `packages/web/src/files.test.ts`

```ts
import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadText, readFileText, safeFileName } from "./files";

afterEach(() => vi.restoreAllMocks());

describe("safeFileName", () => {
  it("makes a .gcc.json name from the preset name", () => {
    expect(safeFileName("My scene!")).toBe("My-scene.gcc.json");
    expect(safeFileName("  ../x  ")).toBe("x.gcc.json");
    expect(safeFileName("a/b\\c")).toBe("a-b-c.gcc.json");
    expect(safeFileName("Honeycomb (flat-top hex grid)")).toBe("Honeycomb-flat-top-hex-grid.gcc.json");
  });
  it("falls back to preset", () => {
    expect(safeFileName("")).toBe("preset.gcc.json");
    expect(safeFileName(undefined)).toBe("preset.gcc.json");
    expect(safeFileName("???")).toBe("preset.gcc.json");
  });
  it("limits the length", () => {
    expect(safeFileName("a".repeat(200)).length).toBeLessThanOrEqual(60 + ".gcc.json".length);
  });
});

describe("downloadText", () => {
  it("creates a blob URL, clicks a download link with the file name, and revokes the URL", async () => {
    const created: Blob[] = [];
    URL.createObjectURL = vi.fn((b: Blob) => { created.push(b); return "blob:test"; });
    URL.revokeObjectURL = vi.fn();
    const clicks: { download: string; href: string }[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push({ download: this.download, href: this.href });
    });
    downloadText("x.gcc.json", '{"a":1}');
    expect(clicks).toEqual([{ download: "x.gcc.json", href: "blob:test" }]);
    expect(created[0].type).toBe("application/json");
    expect(await readFileText(created[0])).toBe('{"a":1}');
    await new Promise((r) => setTimeout(r, 5));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:test");
    expect(document.querySelector("a[download]")).toBeNull(); // the link is removed again
  });
});

describe("readFileText", () => {
  it("reads a file as text", async () => {
    expect(await readFileText(new File(["héllo"], "a.json"))).toBe("héllo");
  });
});
```

- [ ] **Step 2: Implement** `packages/web/src/files.ts`

```ts
/** `<name>.gcc.json` with anything unsafe for a file name replaced by "-"; "preset" when nothing usable is left. */
export function safeFileName(name: string | undefined): string {
  const base = (name ?? "")
    .trim()
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, 60)
    .replace(/[-.]+$/g, "");
  return `${base === "" ? "preset" : base}.gcc.json`;
}

/** Offer `text` as a file download through a temporary link. */
export function downloadText(filename: string, text: string, mime = "application/json"): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0); // after the click has started the download
}

/** The text of a file or blob (FileReader, so it works in every browser and in jsdom). */
export function readFileText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the file"));
    reader.readAsText(file);
  });
}
```

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/files.test.ts < /dev/null`
Expected: PASS. (Write the tests first and see them fail on the missing module before adding the file.)

- [ ] **Step 3: Write the failing component tests** `packages/web/src/components/ExportImport.test.tsx`

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parsePreset, serializePreset, SHIPPED_PRESETS } from "@gcc/core";
import { App } from "../App";
import { readFileText } from "../files";
import { createPresetStore } from "../storage/presetStore";
import { MemoryStorage } from "../test/memoryStorage";

const setup = () => {
  render(<App store={createPresetStore(new MemoryStorage())} />);
  return userEvent.setup();
};
const tabs = () => screen.getAllByRole("tab").map((t) => t.textContent);
const seed = () => (screen.getByLabelText("Seed") as HTMLInputElement).value;
const paste = (text: string) => fireEvent.change(screen.getByLabelText("Paste preset JSON"), { target: { value: text } });
const good = () => serializePreset({ ...SHIPPED_PRESETS[3], name: "Imported one", seed: 31 });

let blobs: Blob[];
let clicks: string[];
beforeEach(() => {
  blobs = [];
  clicks = [];
  URL.createObjectURL = vi.fn((b: Blob) => { blobs.push(b); return "blob:test"; });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (this: HTMLAnchorElement) { clicks.push(this.download); });
});
afterEach(() => vi.restoreAllMocks());

describe("export", () => {
  it("downloads <name>.gcc.json holding a valid preset of the working scene", async () => {
    const user = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "13" } });
    await user.type(screen.getByLabelText("Preset name"), "Export me");
    await user.click(screen.getByRole("button", { name: "Export JSON" }));
    expect(clicks).toEqual(["Export-me.gcc.json"]);
    const parsed = parsePreset(JSON.parse(await readFileText(blobs[0])));
    expect(parsed.ok && [parsed.preset.name, parsed.preset.seed]).toEqual(["Export me", 13]);
  });

  it("exports without a name as preset.gcc.json", async () => {
    const user = setup();
    await user.click(screen.getByRole("button", { name: "Export JSON" }));
    expect(clicks).toEqual(["preset.gcc.json"]);
    const parsed = parsePreset(JSON.parse(await readFileText(blobs[0])));
    expect(parsed.ok && parsed.preset.name).toBeUndefined();
  });

  it("explains why it cannot export and downloads nothing", async () => {
    const user = setup();
    await user.clear(screen.getByLabelText("Rows"));
    await user.click(screen.getByRole("button", { name: "Export JSON" }));
    // The status bar shows the same problem, so look only inside the Presets panel.
    expect(within(screen.getByRole("region", { name: "Presets" })).getByRole("alert").textContent).toMatch(/Rows must be a number/);
    expect(clicks).toEqual([]);
  });
});

describe("import from pasted JSON", () => {
  it("loads a good preset, sets the name field, and confirms", async () => {
    const user = setup();
    paste(good());
    await user.click(screen.getByRole("button", { name: "Import pasted JSON" }));
    expect(seed()).toBe("31");
    expect(tabs()).toEqual(["Layer 1: circle"]);
    expect((screen.getByLabelText("Preset name") as HTMLInputElement).value).toBe("Imported one");
    expect((screen.getByLabelText("scale value") as HTMLInputElement).value).toBe("4");
    expect(screen.getByText('Imported "Imported one".')).toBeTruthy();
    expect((screen.getByLabelText("Paste preset JSON") as HTMLTextAreaElement).value).toBe("");
  });

  const bad: [string, string, RegExp][] = [
    ["not JSON", "{ nope", /Pasted text is not valid JSON/],
    ["an array", "[]", /Preset must be a JSON object/],
    ["a newer version", JSON.stringify({ ...SHIPPED_PRESETS[0], version: 2 }), /version 2, but this app only understands versions up to 1/],
    ["no version", JSON.stringify({ ...SHIPPED_PRESETS[0], version: undefined }), /Missing 'version'/],
    ["a bad slider name", JSON.stringify({ ...SHIPPED_PRESETS[0], sliders: [{ name: "a b", value: 1, min: 0, max: 2, step: 1 }] }), /sliders\[0\]\.name: Invalid slider name 'a b'/],
    ["huge dimensions", JSON.stringify({ ...SHIPPED_PRESETS[0], grid: { kind: "square", cols: 5000, rows: 5000 } }), /exceeds the 2,000,000 cell limit/],
    ["an unknown shape", JSON.stringify({ ...SHIPPED_PRESETS[0], layers: [{ shape: "star" }] }), /layers\[0\]\.shape: unknown shape 'star'/],
  ];
  it.each(bad)("rejects %s with a readable alert and changes nothing", async (_label, text, pattern) => {
    const user = setup();
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "5" } });
    paste(text);
    await user.click(screen.getByRole("button", { name: "Import pasted JSON" }));
    expect(screen.getByRole("alert").textContent).toMatch(pattern);
    expect(seed()).toBe("5");
    expect(tabs()).toHaveLength(2);
    expect((screen.getByLabelText("Paste preset JSON") as HTMLTextAreaElement).value).toBe(text); // kept so it can be fixed
  });

  it("applies nothing when only one of several fields is bad (never half-applies)", async () => {
    const user = setup();
    paste(JSON.stringify({ ...SHIPPED_PRESETS[3], seed: 77, sliders: [{ name: "sin", value: 1, min: 0, max: 2, step: 1 }] }));
    await user.click(screen.getByRole("button", { name: "Import pasted JSON" }));
    expect(screen.getByRole("alert")).toBeTruthy();
    expect(seed()).toBe("1");
    expect(tabs()).toHaveLength(2);
    expect(screen.queryByLabelText("scale value")).toBeNull();
  });

  it("says when a grid is larger than the editor shows", async () => {
    const user = setup();
    paste(JSON.stringify({ ...SHIPPED_PRESETS[0], name: "Wide", grid: { kind: "square", cols: 300, rows: 20 } }));
    await user.click(screen.getByRole("button", { name: "Import pasted JSON" }));
    expect(screen.getByText(/The editor shows grids up to 100 x 100/)).toBeTruthy();
    expect((screen.getByLabelText("Columns") as HTMLInputElement).value).toBe("300");
  });
});

describe("import from a file", () => {
  it("loads a good .gcc.json file", async () => {
    const user = setup();
    const file = new File([good()], "x.gcc.json", { type: "application/json" });
    await user.upload(screen.getByLabelText("Import file"), file);
    await waitFor(() => expect(seed()).toBe("31"));
    expect(screen.getByText('Imported "Imported one".')).toBeTruthy();
  });

  it("names the file in the error for a bad one", async () => {
    const user = setup();
    await user.upload(screen.getByLabelText("Import file"), new File(["{ nope"], "broken.json", { type: "application/json" }));
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/broken\.json is not valid JSON/));
    expect(seed()).toBe("1");
  });

  it("refuses a file over 1 MB without reading it", async () => {
    const user = setup();
    const big = new File(["x".repeat(1_000_001)], "big.json", { type: "application/json" });
    await user.upload(screen.getByLabelText("Import file"), big);
    await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/big\.json is too large/));
  });
});
```

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/components/ExportImport.test.tsx < /dev/null`
Expected: FAIL ("Export JSON" button not found).

- [ ] **Step 4: Implement** `packages/web/src/components/ExportImport.tsx`

```tsx
import { useState, type Dispatch } from "react";
import { parsePreset, serializePreset, type Preset } from "@gcc/core";
import { MAX_DIM } from "../evaluate";
import { downloadText, readFileText, safeFileName } from "../files";
import type { Action, EditorState } from "../state/editorState";
import { toPreset } from "../state/toPreset";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800";
const MAX_FILE_BYTES = 1_000_000;

type Message = { tone: "info" | "error"; lines: string[] };

interface Props {
  state: EditorState;
  dispatch: Dispatch<Action>;
  /** The name typed in the Presets panel; used for the file name and the preset's name. */
  name: string;
  /** Called with the preset that was imported, so the panel can show its name. */
  onImported: (preset: Preset) => void;
}

export function ExportImport({ state, dispatch, name, onImported }: Props) {
  const [message, setMessage] = useState<Message | null>(null);
  const [pasted, setPasted] = useState("");
  const say = (tone: Message["tone"], ...lines: string[]) => setMessage({ tone, lines });

  const exportJson = () => {
    const trimmed = name.trim();
    const made = toPreset(state, trimmed === "" ? undefined : trimmed);
    if (!made.ok) return say("error", ...made.errors);
    const filename = safeFileName(trimmed);
    downloadText(filename, serializePreset(made.preset));
    say("info", `Exported ${filename}.`);
  };

  /** Parse and validate everything first; only a fully valid preset is applied. Returns whether it was. */
  const importText = (text: string, source: string): boolean => {
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch (err) {
      say("error", `${source} is not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    }
    const parsed = parsePreset(data);
    if (!parsed.ok) {
      say("error", `${source} is not a valid preset:`, ...parsed.errors);
      return false;
    }
    const { preset } = parsed;
    dispatch({ type: "loadPreset", preset });
    onImported(preset);
    const lines = [`Imported "${preset.name ?? source}".`];
    if (preset.grid.cols > MAX_DIM || preset.grid.rows > MAX_DIM) {
      lines.push(`The editor shows grids up to ${MAX_DIM} x ${MAX_DIM}, so the grid is drawn at that size.`);
    }
    say("info", ...lines);
    return true;
  };

  const importFile = async (file: File) => {
    if (file.size > MAX_FILE_BYTES) return say("error", `${file.name} is too large (the limit is 1 MB).`);
    try {
      importText(await readFileText(file), file.name);
    } catch {
      say("error", `Could not read ${file.name}.`);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} onClick={exportJson}>Export JSON</button>
        <label htmlFor="import-file">Import file</label>
        <input id="import-file" type="file" accept=".json,application/json" className="min-w-0 flex-1 text-xs"
          onChange={(e) => {
            const input = e.currentTarget;
            const file = input.files?.[0];
            if (file) void importFile(file).finally(() => { input.value = ""; }); // so the same file can be chosen again
          }} />
      </div>
      <label htmlFor="import-text">Paste preset JSON</label>
      <textarea id="import-text" rows={4} spellCheck={false}
        className="rounded border border-neutral-700 bg-neutral-900 p-2 font-mono text-xs"
        value={pasted} onChange={(e) => setPasted(e.target.value)} />
      <div>
        <button type="button" className={btn} onClick={() => { if (importText(pasted, "Pasted text")) setPasted(""); }}>
          Import pasted JSON
        </button>
      </div>
      {message?.tone === "error" && (
        <ul role="alert" className="list-disc pl-5 text-red-400">
          {message.lines.map((line, i) => <li key={i}>{line}</li>)}
        </ul>
      )}
      <p aria-live="polite" className="min-h-5 text-neutral-300">
        {message?.tone === "info" ? message.lines.join(" ") : ""}
      </p>
    </div>
  );
}
```

- [ ] **Step 5: Mount it in `PresetsPanel`**

In `packages/web/src/components/PresetsPanel.tsx` add the import `import { ExportImport } from "./ExportImport";` and, directly before the closing `</section>`, add:

```tsx
      <ExportImport state={state} dispatch={dispatch} name={name}
        onImported={(preset) => { setName(preset.name ?? ""); setUndo(null); }} />
```

- [ ] **Step 6: Run all web tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass. If `user.upload` is rejected by the `accept` filter, check that the test file's name ends in `.json` (the last test of the file group uses `broken.json`; the good one `x.gcc.json`).

- [ ] **Step 7: Commit**

```bash
git add packages/web/src
git commit -m "feat(web): export presets as .gcc.json and import from a file or pasted JSON"
```

**As built:** implemented as written; no code changes to the plan's code were needed. `ExportImport` is mounted at the end of `PresetsPanel`, after the store notices (which stay outside the live region); it has its own message state and live region, so the panel's Undo, focus handling, `loadCount` and notices are untouched (import calls `onImported`, which sets the name and clears the panel's undo). Red step observed first (both test files failed on the missing `../files` module). Browser check: export downloaded `Browser-export.gcc.json` with valid content; import via file and paste applied; not-JSON, version 2, bad slider name and 5000 x 5000 imports each showed a readable alert and left the seed unchanged; canvas bitmap 600x600 equals rendered 600x600. Totals after this task: 264 core, 267 web.

---

### Task 8: Autosave the working scene and restore it on load

**Files:**
- Create: `packages/web/src/useAutosave.ts`, `packages/web/src/useAutosave.test.tsx`, `packages/web/src/App.draft.test.tsx`
- Modify: `packages/web/src/App.tsx`

- [ ] **Step 1: Write the failing tests**

`packages/web/src/useAutosave.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { act } from "@testing-library/react";
import { AUTOSAVE_DELAY_MS, useAutosave } from "./useAutosave";
import { createPresetStore } from "./storage/presetStore";
import { MemoryStorage } from "./test/memoryStorage";
import { initialState, reducer, type EditorState } from "./state/editorState";
import { toPreset } from "./state/toPreset";

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }));
afterEach(() => vi.useRealTimers());

const setup = (state: EditorState) => {
  const store = createPresetStore(new MemoryStorage());
  const hook = renderHook(({ s }) => useAutosave(s, store), { initialProps: { s: state } });
  return { store, ...hook };
};

describe("useAutosave", () => {
  it("writes the draft AUTOSAVE_DELAY_MS after the state settles", () => {
    const { store } = setup(initialState());
    act(() => { vi.advanceTimersByTime(AUTOSAVE_DELAY_MS - 1); });
    expect(store.loadDraft().preset).toBeNull();
    act(() => { vi.advanceTimersByTime(1); });
    const draft = store.loadDraft().preset;
    const expected = toPreset(initialState());
    expect(expected.ok && draft).toEqual(expected.ok ? expected.preset : null);
  });

  it("restarts the wait on each change and saves the latest state", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    act(() => { vi.advanceTimersByTime(300); });
    rerender({ s: reducer(a, { type: "setSeed", seed: 5 }) });
    act(() => { vi.advanceTimersByTime(300); });
    expect(store.loadDraft().preset).toBeNull();
    act(() => { vi.advanceTimersByTime(200); });
    expect(store.loadDraft().preset?.seed).toBe(5);
  });

  it("does not restart for a change that is not part of the image (selected layer)", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    act(() => { vi.advanceTimersByTime(300); });
    rerender({ s: reducer(a, { type: "selectLayer", index: 1 }) });
    act(() => { vi.advanceTimersByTime(200); });
    expect(store.loadDraft().preset).not.toBeNull();
  });

  it("saves at once when the page is being hidden", () => {
    const { store } = setup(initialState());
    window.dispatchEvent(new Event("pagehide"));
    expect(store.loadDraft().preset).not.toBeNull();
  });

  it("skips a state that cannot be a preset and keeps the last good draft", () => {
    const a = initialState();
    const { store, rerender } = setup(a);
    act(() => { vi.advanceTimersByTime(AUTOSAVE_DELAY_MS); });
    rerender({ s: reducer(a, { type: "setCols", text: "" }) });
    act(() => { vi.advanceTimersByTime(AUTOSAVE_DELAY_MS); });
    expect(store.loadDraft().preset?.grid.cols).toBe(20);
  });

  it("cancels the timer and the pagehide listener on unmount", () => {
    const { store, unmount } = setup(initialState());
    unmount();
    expect(vi.getTimerCount()).toBe(0);
    window.dispatchEvent(new Event("pagehide"));
    expect(store.loadDraft().preset).toBeNull();
  });
});
```

`packages/web/src/App.draft.test.tsx`:

```tsx
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { SHIPPED_PRESETS } from "@gcc/core";
import { App } from "./App";
import { createPresetStore, DRAFT_KEY } from "./storage/presetStore";
import { MemoryStorage } from "./test/memoryStorage";

const tabs = () => screen.getAllByRole("tab").map((t) => t.textContent);

afterEach(() => vi.useRealTimers());

describe("draft restore", () => {
  it("starts from the autosaved scene when it is valid", () => {
    const mem = new MemoryStorage();
    const store = createPresetStore(mem);
    store.saveDraft({ ...SHIPPED_PRESETS[3], seed: 77 });
    render(<App store={store} />);
    expect((screen.getByLabelText("Seed") as HTMLInputElement).value).toBe("77");
    expect(tabs()).toEqual(["Layer 1: circle"]);
    expect((screen.getByLabelText("scale value") as HTMLInputElement).value).toBe("4");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("falls back to the default scene and says so when the draft is corrupt", () => {
    const mem = new MemoryStorage();
    mem.setItem(DRAFT_KEY, "{ nope");
    render(<App store={createPresetStore(mem)} />);
    expect(tabs()).toHaveLength(2);
    expect(screen.getByText(/The autosaved scene could not be restored/)).toBeTruthy();
  });

  it("starts from the default scene when there is no draft", () => {
    render(<App store={createPresetStore(new MemoryStorage())} />);
    expect(tabs()).toHaveLength(2);
    expect((screen.getByLabelText("Seed") as HTMLInputElement).value).toBe("1");
  });

  it("autosaves edits and a reload (a new App on the same storage) restores them", () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const mem = new MemoryStorage();
    const first = render(<App store={createPresetStore(mem)} />);
    fireEvent.change(screen.getByLabelText("Seed"), { target: { value: "123" } });
    act(() => { vi.advanceTimersByTime(500); });
    first.unmount();
    render(<App store={createPresetStore(mem)} />);
    expect((screen.getByLabelText("Seed") as HTMLInputElement).value).toBe("123");
  });
});
```

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web exec vitest run src/useAutosave.test.tsx src/App.draft.test.tsx < /dev/null`
Expected: FAIL (`useAutosave` missing; App does not read a draft).

- [ ] **Step 2: Implement** `packages/web/src/useAutosave.ts`

```ts
import { useEffect } from "react";
import type { EditorState } from "./state/editorState";
import { toPreset } from "./state/toPreset";
import type { PresetStore } from "./storage/presetStore";
import { useFrameInput } from "./useFrame";

/** How long the scene must stay unchanged before the draft is written. */
export const AUTOSAVE_DELAY_MS = 500;

/**
 * Keep the working scene in the store's draft slot, so a reload restores it. Writes happen after the scene has
 * been still for `delayMs`, and at once when the page is hidden. A scene that cannot be a valid preset right now
 * (for example empty grid-size text) is skipped, so the last good draft stays.
 */
export function useAutosave(state: EditorState, store: PresetStore, delayMs = AUTOSAVE_DELAY_MS): void {
  const input = useFrameInput(state); // changes only when something that is part of the image changes
  useEffect(() => {
    const write = () => {
      const made = toPreset(input);
      if (made.ok) store.saveDraft(made.preset);
    };
    const id = setTimeout(write, delayMs);
    const flush = () => {
      clearTimeout(id);
      write();
    };
    window.addEventListener("pagehide", flush);
    return () => {
      clearTimeout(id);
      window.removeEventListener("pagehide", flush);
    };
  }, [input, store, delayMs]);
}
```

- [ ] **Step 3: Wire it into `App`**

In `packages/web/src/App.tsx` add `import { useAutosave } from "./useAutosave";`, and replace the first lines of the component:

```tsx
export function App({ frameDelayMs = 0, store: injected }: AppProps) {
  const [store] = useState(() => injected ?? createPresetStore());
  const [draft] = useState(() => store.loadDraft());
  const [state, dispatch] = useReducer(reducer, draft.preset ?? undefined, initialState);
  useAutosave(state, store);
  const { result, pending } = useFrameState(state, frameDelayMs);
```

and pass the notice to the panel: `<PresetsPanel state={state} dispatch={dispatch} store={store} startupNotice={draft.notice} />`.

- [ ] **Step 4: Run all web tests and typecheck**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm --filter @gcc/web test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass. Existing `<App />` tests now autosave into jsdom's `localStorage` after 500 ms of real time (their unmount cancels pending timers), and `setup.ts` clears storage after each test, so nothing leaks (the isolation test from Task 5 covers this).

- [ ] **Step 5: Commit**

```bash
git add packages/web/src
git commit -m "feat(web): autosave the working scene and restore it on load"
```

**As built:** deviations from the plan code. (1) `useAutosave` also flushes on unmount (the plan only cancelled), so a change made less than 500 ms before leaving is kept. To keep the debounce, the timer effect depends on `[input, delayMs]` and only cancels its timer; a separate mount-only effect owns the `pagehide` listener and the unmount flush. Both go through one `write` that uses a `dirty` ref (set by each change, cleared when written), so a flush never rewrites a draft that is already saved, and the latest input is read from a ref. Writes are wrapped in try/catch (the store's `saveDraft` already swallows storage errors). The plan's "cancels on unmount" test became "flushes a pending write on unmount, then stops listening". (2) New tests: a burst of 20 edits does one `setItem`; no rewrite on unmount when nothing changed; a failing storage never throws; a restored draft shows no Undo and no alert; the corrupt-draft notice appears exactly once and is not an alert; restore with `frameDelayMs={120}`; unmount flush restores in `App`. The startup notice reuses the panel's existing `startupNotice` prop (plain info message in the live region, no Undo). Totals after this task: 264 core, 282 web.

**As built (review fixes, 7-8):** (1) `dirty` now starts false and is set only by a real change: the effect skips when `input` equals the last seen input, so mounting (and a StrictMode re-run) writes nothing. A restored valid draft is never re-serialised (a draft over 100 columns would otherwise be clamped), and a corrupt draft stays in storage until the user edits. `loadDraft` copies an unreadable draft to `gcc.draft.v1.unreadable` (one slot, never overwritten) and the startup notice names the key; if the backup cannot be written the notice does not claim one. (2) Also flushes on `visibilitychange` to hidden (listener added and removed with `pagehide`). (3) Max-wait: `AUTOSAVE_MAX_WAIT_MS = 2000` from the first unsaved change of a burst (a second timer, cleared on every write), so continuous edits still write about every 2 s. (4) `dirty` stays true when `saveDraft` returns false, so the next timer or flush retries; it is cleared when the state cannot be a valid preset (nothing to retry). Minors: `ExportImport` wraps only the file read in the "Could not read" catch; the object URL is revoked after 1000 ms; `safeFileName` prefixes Windows reserved device names with `preset-`; the 1 MB test asserts no read happened. Red step observed first for every new behaviour test (12 failures). Totals: 264 core, 295 web.

---

### Task 9: Review follow-ups from 3b

Four small fixes, each with a test. (The fifth, `useFrame`'s dummy `selected`/`nextId`, was done in Task 1. "Renaming a slider leaves formulas erroring" is deliberately not in this plan.)

**Files:**
- Modify: `packages/web/src/evaluate.ts`, `packages/web/src/evaluate.test.ts`, `packages/web/src/state/editorState.ts`, `packages/web/src/state/editorState.test.ts`, `packages/web/src/components/ScenePanel.tsx`, `packages/web/src/components/panels.test.tsx`, `packages/web/src/App.tsx`
- Create: `packages/web/src/components/RenderBoundary.tsx`, `packages/web/src/components/RenderBoundary.test.tsx`

- [ ] **Step 1: parseDim double warning.** Failing test, appended to the `parseDim` describe in `packages/web/src/evaluate.test.ts`:

```ts
  it("reports only the clamp, not also the rounding, when both apply", () => {
    expect(parseDim("200.5")).toEqual({ value: 100, clamped: true, rounded: false });
    expect(parseDim("0.4")).toEqual({ value: 1, clamped: true, rounded: false });
  });
```

and a `computeFrame` test in the same file:

```ts
  it("shows a single warning for 200.5 columns", () => {
    const r = computeFrame({ ...base(), colsText: "200.5" });
    expect(r.ok && r.frame.warnings).toEqual(["columns limited to 100"]);
  });
```

Run it (FAIL: `rounded: true` as well). Fix in `parseDim`: change the return line to

```ts
  return { value, clamped: value !== n, rounded: value === n && n !== Number(raw) };
```

Run `pnpm --filter @gcc/web exec vitest run src/evaluate.test.ts < /dev/null`: PASS (the existing "20.5 rounds to 21" test still holds).

- [ ] **Step 2: `parseSceneJson` with a `__proto__` formula key.** Failing tests appended to `packages/web/src/state/editorState.test.ts` (add `import { computeFrame } from "../evaluate";` at the top):

```ts
describe("parseSceneJson with a __proto__ formula key", () => {
  const text = '{"layers":[{"shape":"circle","formulas":{"__proto__":"1","size":"0.5"}}]}';

  it("keeps the key as a real entry instead of silently dropping it", () => {
    const r = parseSceneJson(text);
    expect(r.ok).toBe(true);
    if (r.ok) {
      const formulas = r.scene.layers[0].formulas!;
      expect(Object.keys(formulas)).toEqual(["__proto__", "size"]);
      expect(Object.getPrototypeOf(formulas)).toBeNull();
    }
  });

  it("reaches core, which rejects it as an unknown property", () => {
    const r = parseSceneJson(text);
    if (!r.ok) throw new Error("should parse");
    const frame = computeFrame(reducer(start(), { type: "loadScene", scene: r.scene }));
    expect(frame.ok).toBe(false);
    expect(!frame.ok && frame.error).toMatch(/Unknown property '__proto__'/);
  });
});
```

Run (FAIL: keys are `["size"]`). Fix in `parseSceneJson`: change `const formulas: Record<string, string> = {};` to

```ts
    // No prototype, so a "__proto__" key is a real entry that core can reject, not a silently ignored assignment.
    const formulas: Record<string, string> = Object.create(null);
```

Run `pnpm --filter @gcc/web exec vitest run src/state/editorState.test.ts < /dev/null`: PASS (the "round-trips toSceneSpec" test compares with `toEqual`, which ignores prototypes).

- [ ] **Step 3: Stale Scene JSON draft hint.** Failing tests appended to the `scene panel keeps grid and sliders` describe in `packages/web/src/components/panels.test.tsx`:

```tsx
  it("warns when the scene changed after the JSON draft was started, and not before", async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{}" } });
    expect(screen.queryByText(/changed since you started editing/)).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add layer" }));
    expect(screen.getByText(/changed since you started editing/).textContent).toMatch(/Apply JSON will replace/);
    await user.click(screen.getByRole("button", { name: "Revert JSON" }));
    expect(screen.queryByText(/changed since you started editing/)).toBeNull();
  });

  it("warns after a preset is loaded over a draft", async () => {
    const user = userEvent.setup();
    render(<App />);
    fireEvent.change(screen.getByLabelText("Scene JSON"), { target: { value: "{}" } });
    await user.selectOptions(screen.getByLabelText("Preset"), "Honeycomb (flat-top hex grid)");
    expect(screen.getByText(/changed since you started editing/)).toBeTruthy();
  });
```

Run (FAIL: no hint). Replace `packages/web/src/components/ScenePanel.tsx` with:

```tsx
import { useState, type Dispatch } from "react";
import { parseSceneJson, toSceneSpec, type Action, type EditorState } from "../state/editorState";

const btn = "rounded border border-neutral-600 px-2 py-1 hover:bg-neutral-800";

export function ScenePanel({ state, dispatch }: { state: EditorState; dispatch: Dispatch<Action> }) {
  /** The text being edited, and the scene text it started from (to tell whether the scene changed underneath it). */
  const [draft, setDraft] = useState<{ text: string; base: string } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const current = JSON.stringify(toSceneSpec(state), null, 2);
  const text = draft?.text ?? current;
  const stale = draft !== null && draft.base !== current;

  return (
    <section className="flex flex-col gap-2 text-sm">
      <h2 className="font-semibold">Scene</h2>
      <textarea aria-label="Scene JSON" spellCheck={false} rows={12}
        className="rounded border border-neutral-700 bg-neutral-900 p-2 font-mono text-xs"
        value={text} onChange={(e) => setDraft({ text: e.target.value, base: draft?.base ?? current })} />
      {message && <p role="alert" className="text-red-400">{message}</p>}
      {stale && (
        <p aria-live="polite" className="text-amber-300">
          The scene has changed since you started editing this JSON. Apply JSON will replace those changes; Revert JSON shows the current scene.
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" className={btn} onClick={() => {
          const result = parseSceneJson(text);
          if (!result.ok) { setMessage(result.error); return; }
          dispatch({ type: "loadScene", scene: result.scene });
          setDraft(null);
          setMessage(null);
        }}>Apply JSON</button>
        <button type="button" className={btn} onClick={() => { setDraft(null); setMessage(null); }}>Revert JSON</button>
      </div>
      <p className="text-neutral-400">Scene JSON covers the background and layers; grid and sliders are set above.</p>
    </section>
  );
}
```

Run `pnpm --filter @gcc/web exec vitest run src/components/panels.test.tsx < /dev/null`: PASS, including "keeps a draft while other things change" (the draft text is still kept).

- [ ] **Step 4: Error boundary around the renderer.** Failing test `packages/web/src/components/RenderBoundary.test.tsx`:

```tsx
import { afterEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { CanvasView } from "./CanvasView";
import { RenderBoundary } from "./RenderBoundary";
import { computeFrame } from "../evaluate";
import { initialState, reducer } from "../state/editorState";

afterEach(() => vi.restoreAllMocks());

const frameFor = (seed: number) => {
  const r = computeFrame(reducer(initialState(), { type: "setSeed", seed }));
  if (!r.ok) throw new Error("fixture must be ok");
  return r.frame;
};

describe("RenderBoundary", () => {
  it("shows an alert instead of blanking the app when drawing throws, and recovers on a new frame", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const throwing = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      get fillStyle() { return ""; },
      set fillStyle(_v: string) {},
      fillRect() { throw new Error("boom"); },
    } as never);
    const a = frameFor(1);
    const { rerender } = render(<RenderBoundary resetKey={a}><CanvasView frame={a} /></RenderBoundary>);
    expect(screen.getByRole("alert").textContent).toBe("Could not draw the image: boom");
    expect(screen.queryByLabelText("Generated image")).toBeNull();

    throwing.mockRestore();
    const b = frameFor(2);
    rerender(<RenderBoundary resetKey={b}><CanvasView frame={b} /></RenderBoundary>);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByLabelText("Generated image")).toBeTruthy();
  });

  it("renders its children when nothing throws", () => {
    render(<RenderBoundary resetKey={1}><p>fine</p></RenderBoundary>);
    expect(screen.getByText("fine")).toBeTruthy();
  });
});
```

Run (FAIL: module missing). Create `packages/web/src/components/RenderBoundary.tsx`:

```tsx
import { Component, type ReactNode } from "react";

interface Props {
  /** When this changes after an error, the boundary tries its children again. */
  resetKey: unknown;
  children: ReactNode;
}

/** Keeps a throw while drawing (it happens in an effect) from blanking the whole app. */
export class RenderBoundary extends Component<Props, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  componentDidUpdate(prev: Props) {
    if (this.state.error && prev.resetKey !== this.props.resetKey) this.setState({ error: null });
  }

  render() {
    if (this.state.error) {
      return <p role="alert" className="text-sm text-red-400">Could not draw the image: {this.state.error.message}</p>;
    }
    return this.props.children;
  }
}
```

In `packages/web/src/App.tsx` add `import { RenderBoundary } from "./components/RenderBoundary";` and replace `<CanvasView frame={frame} />` with `<RenderBoundary resetKey={frame}><CanvasView frame={frame} /></RenderBoundary>`.

If the first test shows the boundary does NOT catch the effect error (no alert, the test throws instead), keep the boundary for render-time errors and additionally wrap the `renderScene(...)` call in `CanvasView` in a `try/catch` that stores the error in `useState` and rethrows it during render (`if (error) throw error;`); re-run the test. Report which variant was needed.

- [ ] **Step 5: Run everything**

Run: `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm test < /dev/null && pnpm typecheck < /dev/null`
Expected: all pass.

- [ ] **Step 6: Commit**

```bash
git add packages/web/src
git commit -m "fix(web): parseDim warning, __proto__ formula key, stale scene JSON hint, render error boundary"
```

**As built:** steps 1, 2 and 4 as written. React's error boundary DID catch the throw from `renderScene` inside `CanvasView`'s effect (the alert test passed with the plain boundary, and recovery on a new frame works), so the `try/catch` fallback was not needed. Step 3 was reconciled with Task 4's `loadCount`: `ScenePanel` is keyed by `loadCount`, so loading a scene or preset already discards the draft and its hint. The plan's "warns after a preset is loaded over a draft" test was therefore replaced by "drops the draft and the hint when a preset is loaded over it". The stale hint (draft `{ text, base }` compared with the current scene text) covers edits made after typing: adding a layer and a background change are tested. Totals after this task: 264 core, 304 web.

**As built (final review fixes):** (1) The editor is capped by `PRESET_LIMITS`: the reducer ignores `addLayer` and `addSlider` at 32; "Add layer" and "Add slider" are disabled at the limit with a described-by note; `FormulaEditor` has a transaction filter that cuts a paste to 2000 characters and refuses more once full (external `value` text is never altered). `useAutosave` now returns a note ("Scene not autosaved: <first error>") when `toPreset` fails for a reason other than empty or non-numeric grid-size text; `App` passes it to `PresetsPanel` (`autosaveNote`), shown as a plain paragraph. (2) `presetToLoad` clamps the grid size into `colsText`/`rowsText` (1..100), so the screen, the draft and an export agree; the import notice is unchanged, and the existing import test now expects "100" and that a re-export has cols 100. Red step observed first for each new test. Totals: 264 core, 311 web.

---

### Task 10: Browser verification and Phase 4a wrap-up

- [ ] **Step 1: Run everything.** `cd /c/Users/mgiesman/Documents/Projects/generative-cell-canvas && pnpm install --frozen-lockfile < /dev/null`, `pnpm test < /dev/null`, `pnpm typecheck < /dev/null`, `pnpm --filter @gcc/web build < /dev/null` (record the JS size line, then delete `packages/web/dist`); `git status --short` empty. Expect more than 233 core and 181 web tests; record the final counts.

- [ ] **Step 2: Verify in a real browser** (dev server on 5173; clear `localStorage` first with `browser_evaluate` `localStorage.clear()` and reload). Check and describe honestly, with screenshots you actually look at:
  - **Typing latency.** Set the grid to 100 x 100 (hex). Install a long-task observer with `browser_evaluate`: `window.__long = []; new PerformanceObserver((l) => window.__long.push(...l.getEntries().map((e) => Math.round(e.duration)))).observe({ type: "longtask", buffered: false })`. Type `0.123456789` into a formula field with `browser_run_code_unsafe` (`page.keyboard.type(text, { delay: 40 })`). Expected: the "Updating..." hint appears while typing, the field keeps up with every key (no stutter), and `window.__long` shows about one long task (the single recompute after you stop) instead of one per key. Repeat with Background hue and Seed (plain fields). Record the numbers and compare with the 3b finding (about 150 ms per keystroke). Then drag a slider continuously for about 2 seconds on the 100 x 100 grid (use `page.mouse` down, move in small steps with short waits, up): the image must update roughly every 300 ms during the drag (about three times a second; count canvas changes or redraws), not only after release, and the final image must match the final slider value. Also confirm a small grid (20 x 20) still redraws on every key with no hint.
  - While "Updating..." shows, the canvas still shows the previous image; breaking a formula on the big grid shows the error only after the pause, and fixing it clears it.
  - **Save/load/delete.** Name a scene, Save: it appears in the list; change the seed; Load restores the seed; save again with the same name (case changed): "Replaced", then Undo restores the old one; Delete then Undo; reload the page: the saved list is still there. With the keyboard only: Tab reaches the name field, Save, each Load and Delete; Enter and Space activate them.
  - **Draft restore.** Change grid, seed, a formula and add a slider; wait one second; reload: the same scene is back (grid, seed, slider, formula). Set `localStorage["gcc.draft.v1"] = "{ nope"` and reload: the default scene loads and a notice explains it.
  - **Export.** Click Export JSON with a name: a `<name>.gcc.json` file downloads (check the downloaded file's content with `node -e` or the Read tool; it must be valid JSON with `"version": 1`, grid, seed, sliders).
  - **Import.** Import the exported file through the file input: the scene loads and the name field fills. Then import, one at a time, files or pasted text for: not JSON, `version: 2`, no version, a slider named `sin` or `a b`, `grid` 5000 x 5000, an unknown shape. Each shows a readable alert with the field path, applies nothing (the canvas and fields do not change), and the pasted text stays in the box.
  - **Shipped presets.** Load all four from the select; each renders as before (the first three look the same as at the end of 3b with seed 1; the fourth draws a field of circles and its two sliders redraw it). Loading one restores its grid, seed and sliders.
  - **Scene JSON.** Apply JSON still only changes background and layers; edit the scene while a JSON draft is open and see the amber "changed since you started editing" hint.
  - Canvas bitmap size equals rendered size in every state; no console errors besides the favicon 404 and the known Canvas2D `willReadFrequently` warning; run the accessibility snapshot on the Presets panel and check the labels (Preset, Preset name, Save, Load X, Delete X, Export JSON, Import file, Paste preset JSON, Import pasted JSON).

- [ ] **Step 3: Update the design doc** `docs/plans/2026-12-02-generative-cell-canvas-design.md`.
  - Phases list: replace the line starting `4. (NEXT) Presets and export:` with these two lines (use the actual branch and date):
    - `4a. (DONE <date>, branch phase-4a-speed-and-presets; see "Phase 4a decisions" and "Phase 4a findings") Typing-latency fix (debounce plus an Updating hint), versioned zod preset schema in core, shipped presets with fingerprint tests, localStorage saved presets and autosaved draft, JSON import/export.`
    - `4b. (NEXT) Export: PNG at any pixel size and SVG with the cell cap.`
  - In "Phase 3b findings" known limits, append to the 100 x 100 typing-latency bullet: `(Addressed in 4a: recompute is debounced for grids above 2,500 cells, with an "Updating..." hint.)`, and likewise mark the four 3a final-review follow-ups done in 4a (`parseDim` double warning, `useFrame` dummy fields, Scene JSON draft, `parseSceneJson` `__proto__`, error boundary) with `(Done in 4a.)`. Also in "Phase 3a findings" known limits, mark "No persistence" and "The Preset select resets..." appropriately (persistence done in 4a; the select still resets to "(load a preset)", unchanged).
  - Add "Phase 4a decisions" with the bullets from this plan's "Design decisions made in this plan" (debounce design and threshold, `frameDelayMs` prop for tests, schema shape and limits, mapping from the editor state, store and autosave design, undo instead of confirm, no dirty indicator, import never half-applies, web grid cap vs core limit, shipped presets and the added fourth preset, 4a/4b split decided with the user on 2026-12-05).
  - Add "Phase 4a findings (carry into 4b)": the installed zod version, final test counts, bundle size before (1,236.82 kB, 370.32 kB gzip) and after (from the build line), the measured typing-latency numbers from Step 2, deviations from the plan (read each task's "As built" notes), and known limits: the debounce threshold is by cell count only (a heavy formula on a small grid is still synchronous), renaming a slider still does not rewrite formulas, no dirty indicator, import replaces the working scene (no merge), saved presets are per browser and per origin, a preset's grid is shown clamped to 100 x 100 while core allows up to `MAX_CELLS`, fingerprints round values to 6 decimals and could in theory differ across platforms, the first Canvas draw after a long pause is not measured, bundle still dominated by mathjs (zod adds to it; code-splitting is a candidate), and for 4b: `PRESET_VERSION` stays 1 until the format changes, the SVG writer must reuse `resolveGeometry`/`polygonVertices`/`hsla`, and the PNG export should use the preset's grid aspect.

- [ ] **Step 4: Commit**

```bash
git add docs
git commit -m "docs: record Phase 4a decisions and findings"
```

Then run the final whole-branch review (against this plan and the design doc; reviewers must not leave probe files) and finish the branch (merge, PR or keep) per the project workflow.

---

## Self-review (against the Phase 4a scope)

- **Debounced frame computation:** Task 1 (hook, threshold, pending hint, aria-live, `aria-busy`, unmount cleanup, restart on each edit, fake-timer tests, plain fields, previous frame or error kept). Synchronous path kept with `delayMs = 0` as the default and `App`'s `frameDelayMs` prop defaulting to 0, so no existing test changes.
- **Versioned schema in core:** Task 2 (zod, `parsePreset`/`serializePreset`/`migratePreset`, limits, reuse of `checkDimensions`, `checkSliders`, shape registry, property names; index export and export test). Web vocabulary mapping and `toPreset`/`presetToLoad` with round trips: Task 4.
- **Shipped presets and snapshots:** Task 3 (core presets, schema validation test, inline fingerprint snapshot that is four short lines, proof it detects a change). The web select now restores grid, seed and sliders (Tasks 4 and 6); Scene JSON semantics unchanged (Task 9 only adds a hint).
- **Reducer `loadPreset`:** Task 4.
- **Store and autosave:** Task 5 (injectable storage, unavailable/throwing/quota, validation on read, notices, backup, no leaks via `setup.ts`), Task 8 (debounced draft, pagehide flush, restore with fallback).
- **UI:** Task 6 (panel, shipped select, saved list, undo-safe delete/replace, labels), Task 7 (export via Blob and anchor with stubbed URL, import by file and paste with readable errors, never half-applies). Dirty indicator: explicitly none in 4a.
- **Housekeeping:** Task 1 (dummy fields), Task 9 (`parseDim`, `__proto__`, stale draft, error boundary). Slider rename rewriting deliberately left out.
- **Final task:** Task 10 (browser checklist, design doc, final review and finish).
- **Placeholder scan:** every code step has complete code; commands have expected output. The one deliberately deferred value is the set of inline snapshot lines in Task 3, which Vitest writes on the first run and the step says how to review them.
- **Type consistency:** `FrameInput` (Task 1) is used by `useFrameInput`, `toPreset` (Task 4) and `useAutosave` (Task 8). `Preset`, `PresetLayer`, `PresetSlider`, `ParsePresetResult` (Task 2) are used by `presetToLoad`, `toPreset`, the store and the panels. `PresetStore` methods (`list`, `save`, `remove`, `loadDraft`, `saveDraft`) and result types (`SaveResult.replaced`, `RemoveResult.removed`) match their uses in `PresetsPanel` and tests. `StorageLike` is implemented by `MemoryStorage`. `App` props `frameDelayMs` and `store` match every test that renders it. `loadPreset`'s action shape `{ type: "loadPreset"; preset: Preset }` is the same in the reducer, `PresetsPanel` and `ExportImport`.
- **Known risks to watch while implementing:** zod message wording (Task 2 Step 5), whether the error boundary catches errors thrown in an effect (Task 9 Step 4 gives the fallback), the cost of the 100-preset test (Task 5 Step 6), and jsdom file upload with the `accept` filter (Task 7 Step 6).
