import { parsePreset, serializePreset, type Preset } from "@gcc/core";

export const PRESETS_KEY = "gcc.presets.v1";
/** Where an unreadable saved-presets blob is copied before the first write replaces it. */
export const PRESETS_BACKUP_KEY = "gcc.presets.v1.unreadable";
/** Further unreadable blobs go to <backup key>.2 .. .5; the first backup is never overwritten. */
export const MAX_BACKUPS = 5;
export const DRAFT_KEY = "gcc.draft.v1";
/** Where a draft that cannot be restored is copied (one slot; never overwritten). */
export const DRAFT_BACKUP_KEY = "gcc.draft.v1.unreadable";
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
/** index is the position of the entry in the stored list, for restore. */
export type RemoveResult = { ok: true; removed: Preset | null; index: number } | { ok: false; error: string };
export type RestoreResult = { ok: true } | { ok: false; error: string; conflict?: boolean };
export interface DraftResult {
  preset: Preset | null;
  notice: string | null;
}

export interface PresetStore {
  list(): ListResult;
  /** Needs a name. A preset with the same name (ignoring case) is replaced in place. */
  save(preset: Preset): SaveResult;
  remove(name: string): RemoveResult;
  /** Puts a deleted preset back at index. Refuses (conflict) when its name is taken now; never overwrites. */
  restore(preset: Preset, index: number): RestoreResult;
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
      const version = (data as { version?: unknown } | null)?.version;
      if (Array.isArray(presets) && (version === undefined || version === 1)) return { entries: presets, unreadable: null };
    } catch {
      // fall through: unreadable
    }
    return { entries: [], unreadable: raw };
  }

  /** The first free backup key (or the one already holding this exact blob); the last slot is reused when all are taken. */
  function backupKey(blob: string): string {
    let key = PRESETS_BACKUP_KEY;
    for (let n = 1; n <= MAX_BACKUPS; n++) {
      key = n === 1 ? PRESETS_BACKUP_KEY : PRESETS_BACKUP_KEY + "." + n;
      const held = storage!.getItem(key);
      if (held === null || held === blob) return key;
    }
    return key;
  }

  function write(blob: NonNullable<Stored>, entries: unknown[]): boolean {
    try {
      if (blob.unreadable !== null) storage!.setItem(backupKey(blob.unreadable), blob.unreadable);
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
        notices.push("Saved presets could not be read, so none are shown. They are kept as a backup (key gcc.presets.v1.unreadable, or a numbered copy if one exists) if you save a new one.");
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
      if (!found) return { ok: true, removed: null, index: -1 };
      const entries = blob.entries.filter((_, i) => i !== found.index);
      if (!write(blob, entries)) return { ok: false, error: WRITE_FAILED };
      return { ok: true, removed: found.preset, index: found.index };
    },

    restore(preset, index) {
      const checked = parsePreset(preset);
      if (!checked.ok || checked.preset.name === undefined) return { ok: false, error: "That preset cannot be restored." };
      const blob = read();
      if (!blob) return { ok: false, error: UNAVAILABLE };
      const good = readable(blob.entries);
      if (good.some((g) => sameName(g.preset.name, checked.preset.name!))) {
        return { ok: false, conflict: true, error: `Cannot undo: a preset named "${checked.preset.name}" exists now.` };
      }
      if (good.length >= MAX_SAVED) return { ok: false, error: `You can keep at most ${MAX_SAVED} saved presets; delete one first.` };
      const entries = [...blob.entries];
      entries.splice(Math.min(Math.max(index, 0), entries.length), 0, checked.preset);
      if (!write(blob, entries)) return { ok: false, error: WRITE_FAILED };
      return { ok: true };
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
      const fail = (why: string): DraftResult => {
        // One backup slot: copy the unreadable draft there unless a backup exists (an earlier one is never overwritten).
        let backedUp = false;
        try {
          const existing = storage.getItem(DRAFT_BACKUP_KEY);
          if (existing === null) storage.setItem(DRAFT_BACKUP_KEY, raw);
          backedUp = existing === null || existing === raw;
        } catch {
          // no backup possible; the notice says nothing about one
        }
        return {
          preset: null,
          notice:
            `The autosaved scene could not be restored (${why}); the default scene was loaded instead.` +
            (backedUp ? ` The unreadable draft was kept (key ${DRAFT_BACKUP_KEY}).` : ""),
        };
      };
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
