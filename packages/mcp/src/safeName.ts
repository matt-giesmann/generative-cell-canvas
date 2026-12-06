import { createHash } from "node:crypto";
import { MAX_FILE_NAME_CHARS } from "./limits";

const EXTENSION = ".gcc.json";
const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i;
/** Longest file name accepted for listing and loading (most file systems allow 255). */
const MAX_LISTED_NAME_CHARS = 255;
const PLAIN = /^[A-Za-z0-9_][A-Za-z0-9._-]*\.json$/i;

/**
 * The ONE rule for which files in the preset folder are presets that list_saved_presets shows and load_preset
 * reads: a single path component of letters, digits, ".", "_" and "-" (no separators, colons, NUL, spaces), not
 * starting with a dot or dash, ending in .json, no longer than 255 characters, and not a Windows device name
 * (CON.json, nul.x.json). Everything save_preset writes satisfies it.
 */
export function isPlainPresetFileName(fileName: string): boolean {
  return fileName.length <= MAX_LISTED_NAME_CHARS && PLAIN.test(fileName) && !RESERVED.test(fileName);
}

/**
 * `<name>.gcc.json` with anything unsafe for a file name replaced by "-". The result contains only letters,
 * digits, ".", "_" and "-", never starts with a dot, and never contains a path separator, so joining it to a
 * folder cannot leave the folder. `fallback` is used when nothing usable is left, and as a prefix for the names
 * Windows reserves. When nothing usable is left (only non-ASCII letters, dots, symbols), a short hash of the original name is appended to `fallback`, so different such names stay different and the same name stays the same. A trailing `.json` or `.gcc.json` typed by the caller is removed first. Mirrors
 * `safeFileName` in the web package (same rules and cases).
 */
export function safePresetFileName(name: string | undefined, fallback = "preset"): string {
  const base = (name ?? "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .trim()
    .replace(/(\.gcc)?\.json$/i, "")
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|[-.]+$/g, "")
    .slice(0, MAX_FILE_NAME_CHARS)
    .replace(/[-.]+$/g, "");
  // Windows treats a name as the device when the part before the FIRST dot is reserved: CON, NUL.x, COM1.v2.
  const reserved = RESERVED.test(base);
  const original = name ?? "";
  const stem = base !== "" ? (reserved ? `${fallback}-${base}` : base) : original.trim() === "" ? fallback : `${fallback}-${createHash("sha256").update(original).digest("hex").slice(0, 6)}`;
  return `${stem}${EXTENSION}`;
}
