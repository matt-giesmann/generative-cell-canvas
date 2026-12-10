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
    expect(store.remove("nope")).toEqual({ ok: true, removed: null, index: -1 });
  });

  it("refuses an unnamed or invalid preset", () => {
    const store = createPresetStore(new MemoryStorage());
    const { name: _n, ...unnamed } = SHIPPED_PRESETS[0];
    expect(store.save(unnamed as Preset)).toEqual({ ok: false, error: "A saved preset needs a name" });
    const bad = { ...named("Bad"), layers: [{ shape: "heart", formulas: {} }] } as Preset;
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

  it("backs up a draft that cannot be restored, says so, and never overwrites an earlier backup", () => {
    const mem = new MemoryStorage();
    const store = createPresetStore(mem);
    mem.setItem(DRAFT_KEY, "{ nope");
    expect(store.loadDraft().notice).toMatch(/gcc\.draft\.v1\.unreadable/);
    expect(mem.data.get(`${DRAFT_KEY}.unreadable`)).toBe("{ nope");
    expect(mem.data.get(DRAFT_KEY)).toBe("{ nope"); // the draft itself is not touched
    mem.setItem(DRAFT_KEY, "[1]");
    store.loadDraft();
    expect(mem.data.get(`${DRAFT_KEY}.unreadable`)).toBe("{ nope");
  });

  it("does not claim a backup when the backup write fails", () => {
    const mem = new MemoryStorage();
    mem.setItem(DRAFT_KEY, "{ nope");
    mem.failWrites = true;
    const notice = createPresetStore(mem).loadDraft().notice;
    expect(notice).toMatch(/could not be restored/);
    expect(notice).not.toMatch(/unreadable/);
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

  it("keeps the first backup when a second corruption happens, and notes it", () => {
    const mem = new MemoryStorage();
    mem.setItem(PRESETS_KEY, "{ first");
    createPresetStore(mem).save(named("One"));
    mem.setItem(PRESETS_KEY, "{ second");
    const store = createPresetStore(mem);
    expect(store.list().notices[0]).toMatch(/backup/);
    store.save(named("Two"));
    expect(mem.getItem(PRESETS_BACKUP_KEY)).toBe("{ first");
    expect(mem.getItem(PRESETS_BACKUP_KEY + ".2")).toBe("{ second");
  });

  it("treats a blob from a newer version, or without a presets array, as unreadable", () => {
    for (const blob of [JSON.stringify({ version: 2, presets: [] }), JSON.stringify({ version: 2 })]) {
      const mem = new MemoryStorage();
      mem.setItem(PRESETS_KEY, blob);
      const store = createPresetStore(mem);
      expect(store.list().notices[0]).toMatch(/could not be read/);
      store.save(named("N"));
      expect(mem.getItem(PRESETS_BACKUP_KEY)).toBe(blob);
    }
  });

  it("restore puts a preset back at its index and refuses a taken name", () => {
    const store = createPresetStore(new MemoryStorage());
    store.save(named("A"));
    store.save(named("B"));
    store.save(named("C"));
    const removed = store.remove("B");
    expect(removed).toEqual({ ok: true, removed: named("B"), index: 1 });
    expect(store.restore(named("B"), 1)).toEqual({ ok: true });
    expect(store.list().presets.map((p) => p.name)).toEqual(["A", "B", "C"]);
    expect(store.restore(named("b"), 0)).toEqual({ ok: false, conflict: true, error: expect.stringMatching(/exists/) });
  });
});
