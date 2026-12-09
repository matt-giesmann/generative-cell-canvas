# Change log (Log tab): design

Date: 2026-12-09. Status: approved in conversation; implementation plan in `2026-12-09-change-log.md`.

## Goal

A fourth options tab, **Log**, that records what changed in the scene each time the image settles on a new state:
what changed (field-level before/after), who changed it, and when.

## Decisions (user, 2026-12-09)

- Entry content: scene diff + source + timestamp (no render stats).
- Location: a fourth tab, Log, newest first, Clear button, empty-state text.
- Granularity: only settled changes. A user edit becomes an entry after the scene has stayed unchanged for 1 s;
  an agent edit, a preset or JSON load, or an agent Undo is recorded at once (and first flushes any pending user edit).
- Kept in memory only (a reload clears it), at most 200 entries (oldest dropped). No revert, no export.

## Model

- `ChangeSource = "user" | "agent" | "load" | "undo"`. The reducer records `lastSource` in the editor state whenever
  the content changes (same place `revision` is bumped), derived from the action type: `applyAgentPreset` and
  `applyAgentEdits` give `agent`, `undoAgent` gives `undo`, `loadPreset` and `loadScene` give `load`, anything else
  gives `user`. Pure, no I/O.
- `diffContent(prev, next): Change[]` (pure) over the seven content fields (grid kind, columns, rows, seed,
  background, layers, sliders). A `Change` is `{ label, before, after }` as display strings, for example
  `Layer 2 · fillHue: a -> b`, `Slider scale: 4 -> 6`, `Grid: square -> hex-flat`, `Layer 3 added`, `Layer 1 removed`,
  `Layers reordered`, `Slider k1 added`. A load or agent preset replacement that changes many fields is summarised as
  one change, `Scene replaced`, plus the first few field changes. Layers are matched by their stable `id`, so a move
  is not reported as many edits. Layer labels are 1-based like the app.
- `LogEntry = { id, at (ms), source, changes, error? }`. `error` is the formula error text when the settled scene does
  not compile (the canvas did not re-render). An entry whose diff is empty (the scene went back to where it was) is
  not recorded.
- `useChangeLog(state, result)`: keeps the content at the last entry as the baseline; on a content change by `user`
  starts or restarts a 1 s timer; on a non-user source flushes any pending entry and records immediately; entries are
  capped at 200. `now` and the timer are injectable for tests.

## UI

- Log tab after Export. Panel: heading "Change log", a Clear button (disabled when empty), an empty state ("Changes
  appear here as you edit."), and a list newest first. Each entry: time (HH:MM:SS), a source badge (You, Agent, Preset or
  import, Undo), a one-line summary (first change plus "and N more"), and an expandable details list of all changes
  with the full before and after text (long values truncated in the summary only). Error entries show the message.
- The log is recorded by `App` whether or not the Log tab is open (the panel stays mounted but hidden like the others).

## Out of scope

Pixel diffs, revert from the log, export of the log, persistence across reloads, render timing statistics.

## Testing

Unit tests for `diffContent` (each field kind, add, remove, move, replace, no-op), the reducer's `lastSource`, the
hook with fake timers (debounce, flush on agent edit, cap, no-op skipped, error annotation), component tests for the
Log tab, an App test (edit a formula, advance 1 s, entry appears under the Log tab), and a real-browser check.
