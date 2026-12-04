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
