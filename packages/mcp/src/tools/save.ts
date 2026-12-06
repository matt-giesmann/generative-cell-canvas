import { randomBytes } from "node:crypto";
import { lstat, mkdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { serializePreset } from "@gcc/core";
import { describeFsError, failure, validatePreset } from "@gcc/node";
import { MCP_MAX_PRESET_CHARS } from "../limits";
import { errorResult, failureResult, textResult, type ToolResult } from "../results";
import { safePresetFileName } from "../safeName";
import { PRESET_HINT, resolvePresetSource, type PresetSourceArgs } from "../source";

export interface SaveArgs extends PresetSourceArgs {
  /** File name without folder; sanitised. Default: from the preset's name. */
  fileName?: string;
  overwrite?: boolean;
}

export interface SaveDeps {
  /** Absolute folder from the server's configuration; undefined means saving is switched off. */
  presetDir: string | undefined;
}

export const SAVE_DISABLED_MESSAGE =
  "Saving is not configured on this server, so nothing was saved. The person running the server enables it by starting it with --preset-dir <absolute folder> or by setting the GCC_PRESET_DIR environment variable, then restarting the server.";

const n = (value: number) => value.toLocaleString("en-US");

/**
 * save_preset: write a validated preset into the one configured folder. The caller never supplies a path, only
 * a file name, which is reduced to letters, digits and `._-` (safeName.ts); an existing file is never replaced
 * unless `overwrite` is true, and then only through a temp file and a rename, and only if it is a regular file.
 */
export async function handleSave(args: SaveArgs, deps: SaveDeps): Promise<ToolResult> {
  try {
    if (deps.presetDir === undefined) return errorResult(SAVE_DISABLED_MESSAGE);
    const dir = resolve(deps.presetDir);

    const source = resolvePresetSource(args);
    if (!source.ok) return failureResult(source, PRESET_HINT);
    const checked = validatePreset(source.preset);
    if (!checked.ok) return failureResult(checked);
    const text = serializePreset(source.preset);
    if (text.length > MCP_MAX_PRESET_CHARS) {
      return failureResult(failure("limit", `the saved file would be ${n(text.length)} characters; the limit here is ${n(MCP_MAX_PRESET_CHARS)}`));
    }

    const requested = args.fileName;
    const fileName = safePresetFileName(requested ?? source.preset.name);
    const target = join(dir, fileName);
    if (dirname(resolve(target)) !== dir) {
      return errorResult("Internal error: the file name resolved outside the preset folder; nothing was saved."); // cannot happen: defence in depth
    }
    const overwrite = args.overwrite === true;
    const exists = (): ToolResult =>
      errorResult(`'${fileName}' already exists in the preset folder, so nothing was saved${requested !== undefined && requested !== fileName ? ` (the requested name '${requested}' became that file name)` : ""}. Pass overwrite: true to replace ${fileName}, or choose another fileName.`);

    try {
      await mkdir(dir, { recursive: true });
    } catch (err) {
      return failureResult(failure("io", `cannot use the preset folder '${dir}': ${describeFsError(err)}`));
    }

    let existed = false;
    let failedAtRename = false;
    try {
      const info = await lstat(target);
      existed = true;
      if (!overwrite) return exists();
      if (!info.isFile()) return errorResult(`'${fileName}' exists and is not a regular file (a folder or a link), so nothing was saved. Choose another fileName.`);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") return failureResult(failure("io", `cannot write '${fileName}': ${describeFsError(err)}`));
    }

    try {
      if (!overwrite) {
        await writeFile(target, text, { encoding: "utf8", flag: "wx" }); // fails if the file appeared since the check
      } else {
        const temp = join(dir, `.${fileName}.${randomBytes(4).toString("hex")}.tmp`);
        let renamed = false;
        try {
          await writeFile(temp, text, { encoding: "utf8", flag: "wx" });
          failedAtRename = true;
          await rename(temp, target);
          failedAtRename = false;
          renamed = true;
        } finally {
          if (!renamed) await rm(temp, { force: true }).catch(() => undefined); // a failed or half-finished write leaves no temp file
        }
      }
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code === "EEXIST") return exists();
      const busy = failedAtRename && (code === "EPERM" || code === "EACCES" || code === "EBUSY") ? " (the existing file may be open in another program; close it and try again)" : "";
      return failureResult(failure("io", `cannot write '${fileName}': ${describeFsError(err)}${busy}`));
    }

    const bytes = Buffer.byteLength(text, "utf8");
    const name = source.preset.name ?? null;
    const changed = requested !== undefined && requested !== fileName;
    return textResult(
      `Saved${name ? ` "${name}"` : ""} as ${target} (${n(bytes)} bytes${existed ? ", replaced the existing file" : ""}).${changed ? ` The requested name '${requested}' was changed to a safe file name.` : ""}`,
      { saved: true, name, fileName, ...(requested !== undefined ? { requestedName: requested } : {}), path: target, bytes, overwritten: existed }
    );
  } catch (err) {
    return errorResult(`Internal error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
