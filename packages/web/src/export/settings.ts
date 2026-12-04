import { MAX_EXPORT_WIDTH, MIN_EXPORT_WIDTH } from "@gcc/core";
import type { StorageLike } from "../storage/presetStore";

export const EXPORT_SETTINGS_KEY = "gcc.export.v1";

export interface ExportSettings {
  /** PNG width in pixels, and the SVG's nominal width. */
  width: number;
  transparent: boolean;
}

export const DEFAULT_EXPORT_SETTINGS: Readonly<ExportSettings> = Object.freeze({ width: 1080, transparent: false });

/** The saved settings, each field falling back to its default when missing or invalid. Never throws. */
export function loadExportSettings(storage: StorageLike | null): ExportSettings {
  const defaults = { ...DEFAULT_EXPORT_SETTINGS };
  if (!storage) return defaults;
  let data: unknown;
  try {
    const raw = storage.getItem(EXPORT_SETTINGS_KEY);
    if (raw === null) return defaults;
    data = JSON.parse(raw);
  } catch {
    return defaults;
  }
  if (data === null || typeof data !== "object" || (data as { version?: unknown }).version !== 1) return defaults;
  const { width, transparent } = data as { width?: unknown; transparent?: unknown };
  return {
    width: typeof width === "number" && Number.isInteger(width) && width >= MIN_EXPORT_WIDTH && width <= MAX_EXPORT_WIDTH ? width : defaults.width,
    transparent: typeof transparent === "boolean" ? transparent : defaults.transparent,
  };
}

/** Save the settings; false when storage is unavailable, blocked or full. */
export function saveExportSettings(storage: StorageLike | null, settings: ExportSettings): boolean {
  if (!storage) return false;
  try {
    storage.setItem(EXPORT_SETTINGS_KEY, JSON.stringify({ version: 1, width: settings.width, transparent: settings.transparent }));
    return true;
  } catch {
    return false;
  }
}
