import { mkdir, open, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parsePreset, serializePreset } from "@gcc/core";
import { parsePresetText } from "@gcc/node";
import { makePreset } from "@gcc/node/testing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MCP_MAX_PRESET_CHARS } from "../limits";
import { canLink, makeTempDir } from "../testing/helpers";
import { handleSave } from "./save";

// Lets one test make a write fail half way; every other call goes to the real function.
const fsHook = vi.hoisted(() => ({ writeFile: undefined as undefined | ((...a: unknown[]) => Promise<void>) }));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    writeFile: (...a: Parameters<typeof actual.writeFile>) => {
      const hook = fsHook.writeFile;
      fsHook.writeFile = undefined; // one shot
      return hook ? hook(...a) : actual.writeFile(...a);
    },
  };
});

const fileLinks = await canLink("file");
const junctions = await canLink("junction");

const asObject = (p: ReturnType<typeof makePreset>) => JSON.parse(serializePreset(p)) as Record<string, unknown>;
const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content.map((c) => c.text ?? "").join("\n");

describe("handleSave", () => {
  let root: string;
  let dir: string; // the configured preset folder, one level inside root so escapes are visible
  beforeEach(async () => {
    root = await makeTempDir();
    dir = join(root, "presets");
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("refuses to save when no folder is configured, saying how to enable it, and writes nothing", async () => {
    const r = await handleSave({ preset: asObject(makePreset()) }, { presetDir: undefined });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("--preset-dir");
    expect(text(r)).toContain("GCC_PRESET_DIR");
    expect(await readdir(root)).toEqual([]);
  });

  it("saves into the folder (created on first use) under a name made from the preset name", async () => {
    const preset = makePreset({ name: "My Dots" });
    const r = await handleSave({ preset: asObject(preset) }, { presetDir: dir });
    expect(r.isError).toBeUndefined();
    expect(await readdir(dir)).toEqual(["My-Dots.gcc.json"]);
    const saved = await readFile(join(dir, "My-Dots.gcc.json"), "utf8");
    expect(saved).toBe(serializePreset(preset));
    expect(parsePresetText(saved).ok).toBe(true);
    expect(r.structuredContent).toMatchObject({ saved: true, fileName: "My-Dots.gcc.json", path: join(dir, "My-Dots.gcc.json"), bytes: Buffer.byteLength(saved), overwritten: false, name: "My Dots" });
    expect(text(r)).toContain(join(dir, "My-Dots.gcc.json"));
  });

  it("uses fileName when given, and says when it had to change it", async () => {
    const r = await handleSave({ preset: asObject(makePreset()), fileName: "my dots v2.json" }, { presetDir: dir });
    expect(await readdir(dir)).toEqual(["my-dots-v2.gcc.json"]);
    expect(text(r)).toContain("my-dots-v2.gcc.json");
    expect(r.structuredContent).toMatchObject({ fileName: "my-dots-v2.gcc.json", requestedName: "my dots v2.json" });
  });

  it("saves a shipped preset by name", async () => {
    const r = await handleSave({ shipped: "honeycomb-flat" }, { presetDir: dir });
    expect(r.isError).toBeUndefined();
    expect(await readdir(dir)).toEqual(["Honeycomb-flat-top-hex-grid.gcc.json"]);
  });

  it("never writes outside the folder, whatever the file name or preset name is", async () => {
    const hostile = ["../../evil", "..\\..\\evil2", "../evil3.gcc.json", "a/b/c", "C:\\Windows\\evil", "/etc/evil", "..", "...x", "nul", "con.txt", "x".repeat(300)];
    for (const [i, fileName] of hostile.entries()) {
      const r = await handleSave({ preset: asObject(makePreset({ name: `p${i}` })), fileName }, { presetDir: dir });
      expect(r.isError, fileName).toBeUndefined();
    }
    // a hostile preset NAME with no fileName
    expect((await handleSave({ preset: asObject(makePreset({ name: "../../../outside" })) }, { presetDir: dir })).isError).toBeUndefined();

    expect(await readdir(root)).toEqual(["presets"]); // nothing next to the folder
    const files = await readdir(dir);
    expect(files.length).toBe(hostile.length + 1);
    for (const f of files) {
      expect(f).toMatch(/^[A-Za-z0-9._-]+\.gcc\.json$/);
      expect(resolve(dir, f).startsWith(dir)).toBe(true);
    }
  });

  it("does not overwrite by default, names the file, and leaves it unchanged", async () => {
    await handleSave({ preset: asObject(makePreset({ name: "A", seed: 1 })), fileName: "same" }, { presetDir: dir });
    const before = await readFile(join(dir, "same.gcc.json"), "utf8");
    const r = await handleSave({ preset: asObject(makePreset({ name: "B", seed: 2 })), fileName: "same" }, { presetDir: dir });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("same.gcc.json");
    expect(text(r)).toContain("overwrite");
    expect(await readFile(join(dir, "same.gcc.json"), "utf8")).toBe(before);
    expect(await readdir(dir)).toEqual(["same.gcc.json"]);
  });

  it("overwrites with overwrite: true, atomically (no temp file left)", async () => {
    await handleSave({ preset: asObject(makePreset({ name: "A", seed: 1 })), fileName: "same" }, { presetDir: dir });
    const r = await handleSave({ preset: asObject(makePreset({ name: "B", seed: 2 })), fileName: "same", overwrite: true }, { presetDir: dir });
    expect(r.isError).toBeUndefined();
    expect(r.structuredContent).toMatchObject({ overwritten: true });
    expect((parsePreset(JSON.parse(await readFile(join(dir, "same.gcc.json"), "utf8"))) as { ok: true; preset: { seed: number } }).preset.seed).toBe(2);
    expect(await readdir(dir)).toEqual(["same.gcc.json"]);
  });

  it("refuses to replace something that is not a regular file, even with overwrite", async () => {
    await mkdir(join(dir, "taken.gcc.json"), { recursive: true });
    const r = await handleSave({ preset: asObject(makePreset()), fileName: "taken", overwrite: true }, { presetDir: dir });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("not a regular file");
  });

  it.skipIf(!fileLinks)("does not follow a symlink in the target place", async () => {
    const outside = join(root, "outside.txt");
    await writeFile(outside, "keep me");
    await mkdir(dir, { recursive: true });
    await symlink(outside, join(dir, "link.gcc.json"));
    const r = await handleSave({ preset: asObject(makePreset()), fileName: "link", overwrite: true }, { presetDir: dir });
    expect(r.isError).toBe(true);
    expect(await readFile(outside, "utf8")).toBe("keep me");
  });

  it.skipIf(!junctions)("does not write through a directory junction or symlink in the target place, with or without overwrite", async () => {
    const outside = join(root, "outside-dir");
    await mkdir(outside);
    await writeFile(join(outside, "keep.txt"), "keep me");
    await mkdir(dir, { recursive: true });
    await symlink(outside, join(dir, "jd.gcc.json"), "junction");
    for (const overwrite of [false, true]) {
      const r = await handleSave({ preset: asObject(makePreset()), fileName: "jd", overwrite }, { presetDir: dir });
      expect(r.isError, String(overwrite)).toBe(true);
    }
    expect(await readdir(outside)).toEqual(["keep.txt"]);
    expect(await readdir(dir)).toEqual(["jd.gcc.json"]);
  });

  it("refuses a directory named like the target, also by the 'x.gcc.json' spelling", async () => {
    await mkdir(join(dir, "x.gcc.json"), { recursive: true });
    for (const overwrite of [false, true]) {
      const r = await handleSave({ preset: asObject(makePreset()), fileName: "x.gcc.json", overwrite }, { presetDir: dir });
      expect(r.isError, String(overwrite)).toBe(true);
    }
    expect(await readdir(join(dir, "x.gcc.json"))).toEqual([]);
  });

  it("removes the temp file when writing it fails half way (overwrite)", async () => {
    await handleSave({ preset: asObject(makePreset({ name: "A", seed: 1 })), fileName: "same" }, { presetDir: dir });
    const before = await readFile(join(dir, "same.gcc.json"), "utf8");
    fsHook.writeFile = async (path, ...rest) => {
      await writeFile(path as string, "partial"); // the temp file now exists with partial content
      void rest;
      throw Object.assign(new Error("no space left on device"), { code: "ENOSPC" });
    };
    const r = await handleSave({ preset: asObject(makePreset({ name: "B", seed: 2 })), fileName: "same", overwrite: true }, { presetDir: dir });
    expect(r.isError).toBe(true);
    expect(text(r)).toContain("same.gcc.json");
    expect(await readdir(dir)).toEqual(["same.gcc.json"]);
    expect(await readFile(join(dir, "same.gcc.json"), "utf8")).toBe(before);
  });

  it("gives names that are not usable (CJK, Cyrillic, emoji, '..') their own stable file names, so a second one does not collide", async () => {
    const names = ["日本語", "кириллица", "😀", ".."];
    const made = new Set<string>();
    for (const fileName of names) {
      const r = await handleSave({ preset: asObject(makePreset({ name: "same" })), fileName }, { presetDir: dir });
      expect(r.isError, fileName).toBeUndefined();
      made.add((r.structuredContent as { fileName: string }).fileName);
    }
    expect(made.size).toBe(names.length);
    const again = await handleSave({ preset: asObject(makePreset({ name: "same" })), fileName: "日本語" }, { presetDir: dir });
    expect(again.isError).toBe(true); // the same name maps to the same file
    expect(text(again)).toMatch(/preset-[0-9a-f]{6}.gcc.json/);
    expect(text(again)).toContain("overwrite: true");
  });

  it("round-trips save_preset names that contain an extension twice", async () => {
    const r = await handleSave({ preset: asObject(makePreset()), fileName: "x.gcc.json.gcc.json" }, { presetDir: dir });
    expect((r.structuredContent as { fileName: string }).fileName).toBe("x.gcc.json.gcc.json");
  });

  it("does not save a preset that is invalid or whose formulas do not compile", async () => {
    const schema = await handleSave({ preset: { version: 1 } }, { presetDir: dir });
    expect(schema.isError).toBe(true);
    const formula = await handleSave({ preset: asObject(makePreset({ layers: [{ shape: "circle", formulas: { size: "nope(" } }] })) }, { presetDir: dir });
    expect(formula.isError).toBe(true);
    expect(text(formula)).toContain("layer 1, size");
    expect(await readdir(root)).not.toContain("presets"); // not even the folder is created for a refused request
  });

  it("refuses a file over the size limit", async () => {
    const r = await handleSave({ preset: serializePreset(makePreset()) + " ".repeat(MCP_MAX_PRESET_CHARS) }, { presetDir: dir });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/1,000,000/);
    expect(await readdir(root)).toEqual([]);
  });

  it("handles Windows file name tricks: streams, drive letters, device names, trailing dots and spaces", async () => {
    const tricks = ["a.gcc.json:stream", "x:y", "C:evil", "aux", "COM1.v2", "LPT9", "name. . .", "name2   ", " . x", "file.gcc.json.", "CON.gcc.json"];
    for (const fileName of tricks) {
      const r = await handleSave({ preset: asObject(makePreset({ name: "t" })), fileName }, { presetDir: dir });
      expect(r.isError, fileName).toBeUndefined();
    }
    const files = await readdir(dir);
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      expect(f).toMatch(/^[A-Za-z0-9][A-Za-z0-9._-]*\.gcc\.json$/);
      expect(f).not.toMatch(/^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i);
    }
    expect(await readdir(root)).toEqual(["presets"]);
  });

  it("treats names that differ only by case as the same file on a case-insensitive file system", async () => {
    await handleSave({ preset: asObject(makePreset({ name: "A", seed: 1 })), fileName: "Same" }, { presetDir: dir });
    const second = await handleSave({ preset: asObject(makePreset({ name: "B", seed: 2 })), fileName: "SAME" }, { presetDir: dir });
    const files = await readdir(dir);
    if (second.isError) {
      // case-insensitive (Windows, default macOS): refused, original untouched
      expect(files).toEqual(["Same.gcc.json"]);
      expect((JSON.parse(await readFile(join(dir, "Same.gcc.json"), "utf8")) as { name: string }).name).toBe("A");
      const r = await handleSave({ preset: asObject(makePreset({ name: "C", seed: 3 })), fileName: "SAME", overwrite: true }, { presetDir: dir });
      expect(r.isError).toBeUndefined();
      expect(await readdir(dir)).toHaveLength(1); // replaced: no second copy, no temp file
    } else {
      expect(files.sort()).toEqual(["SAME.gcc.json", "Same.gcc.json"]);
    }
  });

  it("an overwrite while the old file is open elsewhere either succeeds or fails cleanly, never leaving a temp file", async () => {
    await handleSave({ preset: asObject(makePreset({ name: "A", seed: 1 })), fileName: "same" }, { presetDir: dir });
    const handle = await open(join(dir, "same.gcc.json"), "r");
    try {
      const r = await handleSave({ preset: asObject(makePreset({ name: "B", seed: 2 })), fileName: "same", overwrite: true }, { presetDir: dir });
      expect((await readdir(dir)).filter((f) => f.endsWith(".tmp"))).toEqual([]);
      if (r.isError) {
        expect(text(r)).toMatch(/Could not read or write a file/);
        expect(text(r)).toContain("may be open in another program");
      }
    } finally {
      await handle.close();
    }
  });

  it("reports a request problem (neither input) as an error and writes nothing", async () => {
    expect((await handleSave({}, { presetDir: dir })).isError).toBe(true);
    expect(await readdir(root)).toEqual([]);
  });

  it("reports an unusable folder as an io error", async () => {
    const file = join(root, "a-file");
    await writeFile(file, "x");
    const r = await handleSave({ preset: asObject(makePreset()) }, { presetDir: join(file, "sub") });
    expect(r.isError).toBe(true);
    expect(text(r)).toMatch(/Could not read or write a file/);
  });
});
