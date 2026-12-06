import { lstat, readdir, readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { serializePreset } from "@gcc/core";
import { describeFsError, failure, parsePresetText, validatePreset } from "@gcc/node";
import { MCP_MAX_LIST_INSPECT_BYTES, MCP_MAX_LISTED_FILES, MCP_MAX_PRESET_CHARS } from "../limits";
import { errorResult, failureResult, textResult, type ToolResult } from "../results";
import { isPlainPresetFileName } from "../safeName";
import type { SaveDeps } from "./save";

export const NO_FOLDER_MESSAGE =
  "No preset folder is configured on this server, so there is nothing to list or load. The person running the server enables it by starting it with --preset-dir <absolute folder> or by setting the GCC_PRESET_DIR environment variable, then restarting the server.";

/**
 * A JSON.parse message quotes the first characters of the file, which would hand the start of an arbitrary file to
 * the caller; keep the kind of problem and drop the quoted text.
 */
const noFileContent = (message: string) => (/^not valid JSON/.test(message) ? "not valid JSON" : message);

const n = (value: number) => value.toLocaleString("en-US");
const internal = (err: unknown) => errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);

interface Entry {
  fileName: string;
  bytes: number;
  valid?: boolean;
  name?: string | null;
  grid?: { kind: string; cols: number; rows: number };
  layers?: number;
  sliders?: number;
  error?: string;
  note?: string;
}

/** True when the nearest existing ancestor of `dir` is something other than a directory. */
async function ancestorIsNotDirectory(dir: string): Promise<boolean> {
  let current = dirname(dir);
  for (;;) {
    try {
      return !(await stat(current)).isDirectory();
    } catch {
      const parent = dirname(current);
      if (parent === current) return false;
      current = parent;
    }
  }
}

/** list_saved_presets: the presets in the configured folder (not recursive), sorted by file name. */
export async function handleListSaved(_args: Record<string, never>, deps: SaveDeps): Promise<ToolResult> {
  try {
    if (deps.presetDir === undefined) return errorResult(NO_FOLDER_MESSAGE);
    const dir = resolve(deps.presetDir);
    let names: string[];
    try {
      names = await readdir(dir);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") {
        // Windows reports ENOENT also when a part of the path is a file, so look at the nearest existing ancestor.
        if (await ancestorIsNotDirectory(dir)) {
          return failureResult(failure("io", `cannot use the preset folder '${dir}': a part of the path is not a directory`));
        }
        return textResult(`The preset folder ${dir} does not exist yet: nothing has been saved.`, { folder: dir, presets: [], truncated: false });
      }
      return failureResult(failure("io", `cannot read the preset folder '${dir}': ${describeFsError(err)}`));
    }
    const candidates = names.filter(isPlainPresetFileName).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
    const presets: Entry[] = [];
    let truncated = false;
    for (const fileName of candidates) {
      let info;
      try {
        info = await lstat(join(dir, fileName));
      } catch {
        continue; // removed while listing
      }
      if (!info.isFile()) continue; // folders and links are not presets
      if (presets.length >= MCP_MAX_LISTED_FILES) {
        truncated = true;
        break;
      }
      if (info.size > MCP_MAX_LIST_INSPECT_BYTES) {
        presets.push({ fileName, bytes: info.size, note: `larger than ${n(MCP_MAX_LIST_INSPECT_BYTES)} bytes, so not opened here; use load_preset to read it` });
        continue;
      }
      let content: string;
      try {
        content = await readFile(join(dir, fileName), "utf8");
      } catch (err) {
        presets.push({ fileName, bytes: info.size, valid: false, error: `cannot read: ${describeFsError(err)}` });
        continue;
      }
      const parsed = parsePresetText(content);
      if (!parsed.ok) {
        presets.push({ fileName, bytes: info.size, valid: false, error: noFileContent(parsed.errors[0]) });
        continue;
      }
      const p = parsed.preset;
      presets.push({
        fileName, bytes: info.size, valid: true, name: p.name ?? null,
        grid: { kind: p.grid.kind, cols: p.grid.cols, rows: p.grid.rows }, layers: p.layers.length, sliders: p.sliders.length,
      });
    }
    const lines = presets.map((e) =>
      e.valid === true
        ? `- ${e.fileName}: ${e.name ? `"${e.name}" ` : ""}(${e.grid!.kind} grid ${e.grid!.cols} x ${e.grid!.rows}, ${e.layers} layer${e.layers === 1 ? "" : "s"}, ${e.sliders} slider${e.sliders === 1 ? "" : "s"}, ${n(e.bytes)} bytes)`
        : e.valid === false
          ? `- ${e.fileName}: not a valid preset (${e.error})`
          : `- ${e.fileName}: ${n(e.bytes)} bytes, ${e.note}`
    );
    const head = presets.length === 0 ? `No presets in ${dir}.` : `${presets.length} saved preset${presets.length === 1 ? "" : "s"} in ${dir}. Use a file name with load_preset.`;
    const tail = truncated ? `\nThere are more files than the ${MCP_MAX_LISTED_FILES} listed here.` : "";
    return textResult(`${head}${lines.length ? `\n${lines.join("\n")}` : ""}${tail}`, { folder: dir, presets, truncated });
  } catch (err) {
    return internal(err);
  }
}

export interface LoadArgs {
  fileName: string;
}

/**
 * load_preset: read one saved preset by file name. The name must already be a plain safe name (what
 * list_saved_presets shows, with or without the extension): anything that save_preset would have to change to make
 * it safe is REFUSED rather than quietly turned into a different file, so a hostile name can never select a file.
 */
export async function handleLoad(args: LoadArgs, deps: SaveDeps): Promise<ToolResult> {
  try {
    if (deps.presetDir === undefined) return errorResult(NO_FOLDER_MESSAGE);
    const dir = resolve(deps.presetDir);
    const given = (args.fileName ?? "").trim();
    // The typed name must itself be plain (no trailing dot or space); the file name(s) it can stand for must pass
    // the SAME rule list_saved_presets uses. A name ending in .json is taken exactly (also with the extension in
    // lower case, so DOTS.GCC.JSON finds dots.gcc.json); otherwise .gcc.json and .json are tried. A name is never
    // sanitised into a different file.
    const hasExt = /\.json$/i.test(given);
    const lowered = given.replace(/(\.gcc)?\.json$/i, (ext) => ext.toLowerCase());
    const candidates = hasExt ? [...new Set([lowered, given])] : [`${given}.gcc.json`, `${given}.json`];
    if (given === "" || /[.\s]$/.test(given) || !candidates.every(isPlainPresetFileName)) {
      return errorResult(`'${given}' is not a plain preset file name. Use a name from list_saved_presets: letters, digits, '.', '_' and '-' only, no folders, no device names such as CON or NUL.`);
    }
    for (const fileName of candidates) {
      const target = join(dir, fileName);
      if (dirname(resolve(target)) !== dir) return errorResult("Internal error: the file name resolved outside the preset folder; nothing was read."); // defence in depth
      let info;
      try {
        info = await lstat(target);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException).code;
        if (code === "ENOENT" || code === "ENOTDIR") continue;
        return failureResult(failure("io", `cannot read '${fileName}': ${describeFsError(err)}`));
      }
      if (!info.isFile()) return errorResult(`'${fileName}' is not a regular file (a folder or a link), so it was not read.`);
      if (info.size > MCP_MAX_PRESET_CHARS * 4) {
        return failureResult(failure("limit", `'${fileName}' is ${n(info.size)} bytes; the limit here is ${n(MCP_MAX_PRESET_CHARS)} characters`));
      }
      let content: string;
      try {
        content = await readFile(target, "utf8");
      } catch (err) {
        return failureResult(failure("io", `cannot read '${fileName}': ${describeFsError(err)}`));
      }
      if (content.length > MCP_MAX_PRESET_CHARS) {
        return failureResult(failure("limit", `'${fileName}' is ${n(content.length)} characters; the limit here is ${n(MCP_MAX_PRESET_CHARS)}`));
      }
      const parsed = parsePresetText(content);
      if (!parsed.ok) return failureResult(failure(parsed.kind, ...parsed.errors.map((e) => `${fileName}: ${noFileContent(e)}`)));
      const checked = validatePreset(parsed.preset);
      if (!checked.ok) return failureResult(failure(checked.kind, ...checked.errors.map((e) => `${fileName}: ${e}`)));
      const json = serializePreset(parsed.preset);
      const name = parsed.preset.name ?? null;
      return textResult(`Loaded '${fileName}'${name ? ` ("${name}")` : ""}. The preset JSON:\n${json}`, {
        fileName, path: target, name, bytes: info.size, json,
      });
    }
    return errorResult(`No saved preset named '${given}' in the preset folder. Use list_saved_presets to see what is there.`);
  } catch (err) {
    return internal(err);
  }
}
