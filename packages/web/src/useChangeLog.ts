import { useCallback, useEffect, useRef, useState } from "react";
import type { CanvasResult } from "./canvasJob";
import { diffContent, type Change } from "./state/diffContent";
import type { ChangeSource, Content, EditorState } from "./state/editorState";

export interface LogEntry {
  id: number;
  /** Time of recording, ms (from `now`). */
  at: number;
  source: ChangeSource;
  changes: Change[];
  /** The formula error text when the settled scene did not compile. */
  error?: string;
}

export interface ChangeLogOptions {
  settleMs?: number;
  max?: number;
  now?: () => number;
}

export const LOG_SETTLE_MS = 1000;
export const LOG_MAX_ENTRIES = 200;

const pick = (s: EditorState): Content => ({
  gridKind: s.gridKind, colsText: s.colsText, rowsText: s.rowsText, seed: s.seed,
  background: s.background, layers: s.layers, sliders: s.sliders, equations: s.equations, polygons: s.polygons, guides: s.guides,
});
const errorOf = (r: CanvasResult) => (r.ok ? undefined : r.error);

/**
 * Records what changed in the scene. A user edit becomes one entry after `settleMs` without a further content change;
 * any other source flushes a pending user entry (as its own entry) and is recorded at once. Entries are oldest first.
 */
export function useChangeLog(state: EditorState, result: CanvasResult, opts: ChangeLogOptions = {}) {
  const { settleMs = LOG_SETTLE_MS, max = LOG_MAX_ENTRIES, now = Date.now } = opts;
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const baseline = useRef<Content>(pick(state));
  /** The content of the most recent revision seen, i.e. what a pending user entry would record. */
  const latest = useRef<Content>(baseline.current);
  const seenRevision = useRef(state.revision);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const nextId = useRef(1);
  /** The previous render's result: the one that belongs to the content a flush records. */
  const lastResult = useRef(result);
  const cfg = useRef({ max, now });
  cfg.current = { max, now };

  const record = useCallback((content: Content, source: ChangeSource, r: CanvasResult) => {
    const changes = diffContent(baseline.current, content);
    baseline.current = content;
    if (changes.length === 0) return;
    const entry: LogEntry = { id: nextId.current++, at: cfg.current.now(), source, changes };
    const error = errorOf(r);
    if (error !== undefined) entry.error = error;
    setEntries((prev) => [...prev, entry].slice(-cfg.current.max));
  }, []);

  const cancel = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };

  useEffect(() => {
    if (state.revision === seenRevision.current) return;
    seenRevision.current = state.revision;
    const content = pick(state);
    if (state.lastSource === "user") {
      latest.current = content;
      cancel();
      timer.current = setTimeout(() => {
        timer.current = null;
        record(latest.current, "user", lastResult.current);
      }, settleMs);
      return;
    }
    if (timer.current !== null) {
      cancel();
      record(latest.current, "user", lastResult.current);
    }
    latest.current = content;
    record(content, state.lastSource, result);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only a new revision is a change
  }, [state.revision]);

  // After the effect above, so a flush there still sees the previous render's result.
  useEffect(() => {
    lastResult.current = result;
  });

  useEffect(() => cancel, []);

  const clear = useCallback(() => setEntries([]), []);
  return { entries, clear };
}
