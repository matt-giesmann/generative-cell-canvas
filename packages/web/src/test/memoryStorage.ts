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
