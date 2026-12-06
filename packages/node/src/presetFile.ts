import { readFile } from "node:fs/promises";
import { parsePreset, type Preset } from "@gcc/core";
import { buildFrame } from "./frame";
import { failure, type Failure } from "./result";

/** Files longer than this (in characters) are not presets: refuse before parsing. */
export const MAX_PRESET_FILE_BYTES = 5_000_000;

export type LoadResult = { ok: true; preset: Preset } | Failure;
export type ValidateResult = { ok: true; preset: Preset } | Failure;

/** A short phrase for the file system errors people actually meet. */
export function describeFsError(err: unknown): string {
  const code = (err as NodeJS.ErrnoException | null)?.code;
  switch (code) {
    case "ENOENT": return "no such file or directory";
    case "EISDIR": return "is a directory";
    case "ENOTDIR": return "a part of the path is not a directory";
    case "EACCES":
    case "EPERM": return "permission denied";
    case "EEXIST": return "already exists";
    default: return err instanceof Error ? err.message : String(err);
  }
}

/** Parse and schema-check preset JSON text (a leading byte order mark is ignored). Never throws. */
export function parsePresetText(text: string): LoadResult {
  if (text.trim() === "") return failure("invalid", "the input is empty");
  let data: unknown;
  try {
    data = JSON.parse(text.charCodeAt(0) === 0xfeff ? text.slice(1) : text);
  } catch (err) {
    return failure("invalid", `not valid JSON: ${err instanceof Error ? err.message : String(err)}`);
  }
  const parsed = parsePreset(data);
  return parsed.ok ? parsed : failure("invalid", ...parsed.errors);
}

export type TextResult = { ok: true; text: string } | Failure;

/** Read a UTF-8 text file, refusing one that is too large to be a preset. */
export async function readPresetFileText(path: string): Promise<TextResult> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (err) {
    return failure("io", describeFsError(err));
  }
  if (text.length > MAX_PRESET_FILE_BYTES) {
    return failure("invalid", `too large to be a preset (${text.length.toLocaleString("en-US")} characters; the limit is ${MAX_PRESET_FILE_BYTES.toLocaleString("en-US")})`);
  }
  return { ok: true, text };
}

/** Read, parse and schema-check a preset file. */
export async function loadPresetFile(path: string): Promise<LoadResult> {
  const read = await readPresetFileText(path);
  return read.ok ? parsePresetText(read.text) : read;
}

/**
 * The checks `parsePreset` cannot do: evaluate the scene on a grid cut down to at most 2 x 2 cells of the same
 * kind. That compiles every formula (syntax, unknown variables and functions, bad slider names, `q`/`s` on a
 * square grid) without paying for the real grid.
 */
export function validatePreset(preset: Preset): { ok: true } | Failure {
  const small: Preset = {
    ...preset,
    grid: { kind: preset.grid.kind, cols: Math.min(preset.grid.cols, 2), rows: Math.min(preset.grid.rows, 2) },
  };
  const built = buildFrame(small, { maxCellLayers: Number.POSITIVE_INFINITY });
  return built.ok ? { ok: true } : built;
}

/** `parsePresetText` plus `validatePreset`. */
export function validatePresetText(text: string): ValidateResult {
  const parsed = parsePresetText(text);
  if (!parsed.ok) return parsed;
  const checked = validatePreset(parsed.preset);
  return checked.ok ? { ok: true, preset: parsed.preset } : checked;
}
