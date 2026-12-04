import { useEffect, useRef, useState } from "react";
import { parseDim } from "./evaluate";
import type { EditorState } from "./state/editorState";
import { toPreset } from "./state/toPreset";
import type { PresetStore } from "./storage/presetStore";
import { useFrameInput } from "./useFrame";

/** How long the scene must stay unchanged before the draft is written. */
export const AUTOSAVE_DELAY_MS = 500;

/** Under continuous edits the draft is still written at least this often, measured from the first unsaved change. */
export const AUTOSAVE_MAX_WAIT_MS = 2000;

/**
 * Keep the working scene in the store's draft slot, so a reload restores it. Only real changes are saved: mounting
 * (or a StrictMode re-run) writes nothing, so a restored or unreadable draft is left alone until the user edits.
 * Writes happen after the scene has been still for `delayMs` (at most `maxWaitMs` after the first unsaved change),
 * at once when the page is hidden (`pagehide`, or `visibilitychange` to hidden), and on unmount. A scene that cannot
 * be a valid preset right now (for example empty grid-size text) is skipped, so the last good draft stays. A failing
 * store (full, blocked) never throws and the change stays unsaved, to be retried by the next timer or flush.
 */
export function useAutosave(
  state: EditorState,
  store: PresetStore,
  delayMs = AUTOSAVE_DELAY_MS,
  maxWaitMs = AUTOSAVE_MAX_WAIT_MS
): string | null {
  /** Why the current scene is not being autosaved, when it is not (shown by the Presets panel). */
  const [note, setNote] = useState<string | null>(null);
  const input = useFrameInput(state); // changes only when something that is part of the image changes
  const latest = useRef(input);
  /** True from a real change until it has been written (or can never be written), so a flush never rewrites a saved draft. */
  const dirty = useRef(false);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  const maxWait = useRef<ReturnType<typeof setTimeout> | null>(null);

  const write = useRef(() => {});
  write.current = () => {
    if (debounce.current !== null) clearTimeout(debounce.current);
    if (maxWait.current !== null) clearTimeout(maxWait.current);
    debounce.current = null;
    maxWait.current = null;
    if (!dirty.current) return;
    try {
      const made = toPreset(latest.current);
      if (!made.ok) {
        dirty.current = false; // nothing valid to save; the last good draft stays
        // Grid-size text that is being typed is not worth a note; anything else (a limit, a bad slider) is.
        const typing = parseDim(latest.current.colsText) === null || parseDim(latest.current.rowsText) === null;
        setNote(typing ? null : `Scene not autosaved: ${made.errors[0]}`);
      } else if (store.saveDraft(made.preset)) {
        dirty.current = false;
        setNote(null);
      }
      // else: the store refused; stay dirty so the next timer or flush tries again
    } catch {
      // storage trouble must never break editing
    }
  };

  useEffect(() => {
    if (input === latest.current) return; // mount (or a StrictMode re-run): nothing has changed
    latest.current = input;
    dirty.current = true;
    if (debounce.current !== null) clearTimeout(debounce.current);
    debounce.current = setTimeout(() => write.current(), delayMs);
    maxWait.current ??= setTimeout(() => write.current(), maxWaitMs);
  }, [input, delayMs, maxWaitMs]);

  useEffect(() => {
    const flush = () => write.current();
    const onVisibility = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
      flush(); // also clears both timers
    };
  }, []);

  return note;
}
