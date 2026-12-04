import { useEffect, useRef } from "react";
import type { EditorState } from "./state/editorState";
import { toPreset } from "./state/toPreset";
import type { PresetStore } from "./storage/presetStore";
import { useFrameInput } from "./useFrame";

/** How long the scene must stay unchanged before the draft is written. */
export const AUTOSAVE_DELAY_MS = 500;

/**
 * Keep the working scene in the store's draft slot, so a reload restores it. Writes happen after the scene has
 * been still for `delayMs`, at once when the page is hidden, and on unmount (so a change made just before leaving
 * is not lost). A scene that cannot be a valid preset right now (for example empty grid-size text) is skipped, so
 * the last good draft stays. A failing store (full, blocked) is ignored: autosave never throws.
 */
export function useAutosave(state: EditorState, store: PresetStore, delayMs = AUTOSAVE_DELAY_MS): void {
  const input = useFrameInput(state); // changes only when something that is part of the image changes
  const latest = useRef(input);
  /** True from a change until it has been written (or skipped), so a flush never rewrites what is already saved. */
  const dirty = useRef(false);

  const write = useRef(() => {});
  write.current = () => {
    if (!dirty.current) return;
    dirty.current = false;
    try {
      const made = toPreset(latest.current);
      if (made.ok) store.saveDraft(made.preset);
    } catch {
      // storage trouble must never break editing
    }
  };

  useEffect(() => {
    latest.current = input;
    dirty.current = true;
    const id = setTimeout(() => write.current(), delayMs);
    return () => clearTimeout(id);
  }, [input, delayMs]);

  useEffect(() => {
    const flush = () => write.current();
    window.addEventListener("pagehide", flush);
    return () => {
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, []);
}
