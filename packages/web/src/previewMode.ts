import type { StorageLike } from "./storage/presetStore";

/** fit: stretch the 600 px picture to the pane. sharp: compute at the displayed size. fixed: 600 px, shrunk only if the pane is narrower. */
export type PreviewMode = "fit" | "sharp" | "fixed";

export const PREVIEW_MODES: readonly PreviewMode[] = ["fit", "sharp", "fixed"];
export const DEFAULT_PREVIEW_MODE: PreviewMode = "fit";
export const PREVIEW_MODE_KEY = "gcc.preview.v1";

/** The saved mode, or "fit" when nothing valid is saved or the store is blocked. Never throws. */
export function loadPreviewMode(storage: StorageLike | null): PreviewMode {
  if (!storage) return DEFAULT_PREVIEW_MODE;
  try {
    const raw = storage.getItem(PREVIEW_MODE_KEY);
    return PREVIEW_MODES.find((m) => m === raw) ?? DEFAULT_PREVIEW_MODE;
  } catch {
    return DEFAULT_PREVIEW_MODE;
  }
}

/** Save the mode; false when storage is unavailable, blocked or full. */
export function savePreviewMode(storage: StorageLike | null, mode: PreviewMode): boolean {
  if (!storage) return false;
  try {
    storage.setItem(PREVIEW_MODE_KEY, mode);
    return true;
  } catch {
    return false;
  }
}
