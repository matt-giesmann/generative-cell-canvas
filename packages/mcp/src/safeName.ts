import { MAX_FILE_NAME_CHARS } from "./limits";

const EXTENSION = ".gcc.json";

/**
 * `<name>.gcc.json` with anything unsafe for a file name replaced by "-". The result contains only letters,
 * digits, ".", "_" and "-", never starts with a dot, and never contains a path separator, so joining it to a
 * folder cannot leave the folder. `fallback` is used when nothing usable is left, and as a prefix for the names
 * Windows reserves. A trailing `.json` or `.gcc.json` typed by the caller is removed first. Mirrors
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
  const reserved = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(base);
  return `${base === "" ? fallback : reserved ? `${fallback}-${base}` : base}${EXTENSION}`;
}
