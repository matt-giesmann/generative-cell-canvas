import { mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { serializePreset } from "@gcc/core";
import { parsePresetText } from "@gcc/node";
import { makePreset } from "@gcc/node/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MCP_MAX_LISTED_FILES, MCP_MAX_LIST_INSPECT_BYTES, MCP_MAX_PRESET_CHARS } from "../limits";
import { makeTempDir } from "../testing/helpers";
import { handleSave } from "./save";
import { handleListSaved, handleLoad } from "./saved";

const text = (r: { content: Array<{ type: string; text?: string }> }) => r.content.map((c) => c.text ?? "").join("\n");
type Entry = { fileName: string; bytes: number; valid?: boolean; name?: string; grid?: { kind: string; cols: number; rows: number }; layers?: number; sliders?: number; error?: string; note?: string };
const entries = (r: { structuredContent?: Record<string, unknown> }) => (r.structuredContent as { presets: Entry[] }).presets;

describe("saved presets", () => {
  let root: string;
  let dir: string;
  beforeEach(async () => {
    root = await makeTempDir();
    dir = join(root, "presets");
    await mkdir(dir);
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });
  const put = (name: string, preset = makePreset({ name: name.replace(/\.(gcc\.)?json$/i, "") })) => writeFile(join(dir, name), serializePreset(preset));

  describe("handleListSaved", () => {
    it("is an error with instructions when no folder is configured", async () => {
      const r = await handleListSaved({}, { presetDir: undefined });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain("--preset-dir");
      expect(text(r)).toContain("GCC_PRESET_DIR");
    });

    it("says nothing is saved yet when the folder does not exist (not an error)", async () => {
      const r = await handleListSaved({}, { presetDir: join(root, "nope") });
      expect(r.isError).toBeUndefined();
      expect(entries(r)).toEqual([]);
      expect(text(r)).toContain("does not exist yet");
    });

    it("is an error when a part of the folder's path is a file", async () => {
      const file = join(root, "a-file");
      await writeFile(file, "x");
      const r = await handleListSaved({}, { presetDir: join(file, "sub") });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain("not a directory");
    });

    it("lists .gcc.json and .json presets sorted by name with name, grid, layers, sliders and size", async () => {
      const hexy = makePreset({ name: "Hexy", grid: { kind: "hex-flat", cols: 4, rows: 3 } });
      await put("b-hex.gcc.json", hexy);
      await put("a-dots.gcc.json", makePreset({ name: "Dots" }));
      await put("plain.json", makePreset({ name: "Plain" }));
      const r = await handleListSaved({}, { presetDir: dir });
      expect(r.isError).toBeUndefined();
      const list = entries(r);
      expect(list.map((e) => e.fileName)).toEqual(["a-dots.gcc.json", "b-hex.gcc.json", "plain.json"]);
      expect(list[1]).toMatchObject({ valid: true, name: "Hexy", grid: { kind: "hex-flat", cols: 4, rows: 3 }, layers: 1, sliders: 0 });
      expect(list[1].bytes).toBe(Buffer.byteLength(serializePreset(hexy)));
      expect(text(r)).toContain("b-hex.gcc.json");
      expect(text(r)).toContain("Hexy");
    });

    it("is not recursive and ignores folders, other extensions, temp files, unsafe names and links", async () => {
      await put("good.gcc.json");
      await mkdir(join(dir, "sub"));
      await writeFile(join(dir, "sub", "inner.gcc.json"), serializePreset(makePreset()));
      await mkdir(join(dir, "folder.gcc.json"));
      await writeFile(join(dir, "notes.txt"), "x");
      await writeFile(join(dir, ".good.gcc.json.1a2b3c4d.tmp"), "x");
      await writeFile(join(dir, ".hidden.json"), serializePreset(makePreset()));
      await writeFile(join(dir, "has space.json"), serializePreset(makePreset()));
      try {
        await symlink(join(dir, "good.gcc.json"), join(dir, "link.gcc.json"));
      } catch {
        // symlinks not permitted here: the rest of the test still runs
      }
      const r = await handleListSaved({}, { presetDir: dir });
      expect(entries(r).map((e) => e.fileName)).toEqual(["good.gcc.json"]);
    });

    it("lists an invalid file as invalid, with the first problem, and does not fail", async () => {
      await writeFile(join(dir, "broken.gcc.json"), "{ not json");
      await writeFile(join(dir, "schema.gcc.json"), JSON.stringify({ version: 1, grid: { kind: "square", cols: 0, rows: 1 } }));
      const list = entries(await handleListSaved({}, { presetDir: dir }));
      expect(list.find((e) => e.fileName === "broken.gcc.json")).toMatchObject({ valid: false });
      expect(list.find((e) => e.fileName === "broken.gcc.json")!.error).toContain("not valid JSON");
      expect(list.find((e) => e.fileName === "schema.gcc.json")!.error).toContain("grid.cols");
    });

    it("does not open big files, and says so", async () => {
      await writeFile(join(dir, "big.gcc.json"), " ".repeat(MCP_MAX_LIST_INSPECT_BYTES + 1));
      const [e] = entries(await handleListSaved({}, { presetDir: dir }));
      expect(e).toMatchObject({ fileName: "big.gcc.json", bytes: MCP_MAX_LIST_INSPECT_BYTES + 1 });
      expect(e.valid).toBeUndefined();
      expect(e.note).toContain("load_preset");
    });

    it("stops at the listing limit and says there are more", async () => {
      for (let i = 0; i < MCP_MAX_LISTED_FILES + 1; i++) await writeFile(join(dir, `p${String(i).padStart(4, "0")}.gcc.json`), serializePreset(makePreset()));
      const r = await handleListSaved({}, { presetDir: dir });
      expect(entries(r)).toHaveLength(MCP_MAX_LISTED_FILES);
      expect((r.structuredContent as { truncated: boolean }).truncated).toBe(true);
      expect(text(r)).toContain("more");
    });
  });

  describe("handleLoad", () => {
    it("is an error with instructions when no folder is configured", async () => {
      const r = await handleLoad({ fileName: "x" }, { presetDir: undefined });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain("--preset-dir");
    });

    it("loads by the listed name or by the name without extension, returning the JSON as text and structured content", async () => {
      const preset = makePreset({ name: "Dots" });
      await put("dots.gcc.json", preset);
      for (const fileName of ["dots.gcc.json", "dots", "dots.GCC.JSON"]) {
        const r = await handleLoad({ fileName }, { presetDir: dir });
        expect(r.isError, fileName).toBeUndefined();
        const s = r.structuredContent as { fileName: string; name: string; json: string; path: string; bytes: number };
        expect(s).toMatchObject({ fileName: "dots.gcc.json", name: "Dots", path: join(dir, "dots.gcc.json") });
        expect(s.json).toBe(serializePreset(preset));
        expect(text(r)).toContain(s.json);
        expect(parsePresetText(s.json).ok).toBe(true);
      }
    });

    it("loads a plain .json file", async () => {
      await put("plain.json");
      expect((await handleLoad({ fileName: "plain.json" }, { presetDir: dir })).structuredContent).toMatchObject({ fileName: "plain.json" });
    });

    it("never reads outside the folder: hostile names are refused, and a real file outside is not returned", async () => {
      await writeFile(join(root, "secret.gcc.json"), serializePreset(makePreset({ name: "SECRET" })));
      await writeFile(join(root, "secret.json"), serializePreset(makePreset({ name: "SECRET" })));
      const hostile = [
        "../secret", "../secret.gcc.json", "..\\secret.gcc.json", "../../secret", "a/../../secret",
        join(root, "secret.gcc.json"), join(root, "secret"), "/etc/passwd", "C:\\Windows\\win.ini", "\\\\server\\share\\x",
        "..", ".", "", "   ", "secret.gcc.json:stream", "sub/inner", "con", "nul.txt", "x".repeat(300),
      ];
      for (const fileName of hostile) {
        const r = await handleLoad({ fileName }, { presetDir: dir });
        expect(r.isError, JSON.stringify(fileName)).toBe(true);
        expect(JSON.stringify(r), JSON.stringify(fileName)).not.toContain("SECRET");
        expect(text(r), JSON.stringify(fileName)).toContain("not a plain preset file name"); // refused by the name rule itself, not only by the folder check
      }
    });

    it("refuses Windows name tricks (trailing dots and spaces, devices, streams, drive letters) and still serves the real file by its plain name", async () => {
      await put("dots.gcc.json", makePreset({ name: "Dots" }));
      for (const fileName of ["dots.gcc.json.", "dots..", "dots. .", "aux", "COM1", "lpt1.gcc.json", "dots.gcc.json::$DATA", "dots:evil", "C:dots", "dots\u0000"]) {
        const r = await handleLoad({ fileName }, { presetDir: dir });
        expect(r.isError, JSON.stringify(fileName)).toBe(true);
      }
      expect((await handleLoad({ fileName: "  dots  " }, { presetDir: dir })).structuredContent).toMatchObject({ fileName: "dots.gcc.json" });
    });

    it("says what to do when the file is not there", async () => {
      const r = await handleLoad({ fileName: "missing" }, { presetDir: dir });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain("list_saved_presets");
      expect((await handleLoad({ fileName: "missing" }, { presetDir: join(root, "no-such-folder") })).isError).toBe(true);
    });

    it("refuses a folder and a link as not regular files", async () => {
      await mkdir(join(dir, "folder.gcc.json"));
      const folder = await handleLoad({ fileName: "folder" }, { presetDir: dir });
      expect(folder.isError).toBe(true);
      expect(text(folder)).toContain("not a regular file");
      await put("target.gcc.json");
      try {
        await symlink(join(dir, "target.gcc.json"), join(dir, "link.gcc.json"));
      } catch {
        return; // symlinks not permitted here
      }
      const link = await handleLoad({ fileName: "link" }, { presetDir: dir });
      expect(link.isError).toBe(true);
      expect(text(link)).toContain("not a regular file");
    });

    it("reports an invalid file or one with a bad formula as an error with the reasons", async () => {
      await writeFile(join(dir, "broken.gcc.json"), "{ not json");
      const broken = await handleLoad({ fileName: "broken" }, { presetDir: dir });
      expect(broken.isError).toBe(true);
      expect(text(broken)).toContain("not valid JSON");
      await put("formula.gcc.json", makePreset({ layers: [{ shape: "circle", formulas: { size: "nope(" } }] }));
      const formula = await handleLoad({ fileName: "formula" }, { presetDir: dir });
      expect(formula.isError).toBe(true);
      expect(text(formula)).toContain("layer 1, size");
    });

    it("refuses a file over the size limit without returning it", async () => {
      await writeFile(join(dir, "huge.gcc.json"), serializePreset(makePreset()) + " ".repeat(MCP_MAX_PRESET_CHARS));
      const r = await handleLoad({ fileName: "huge" }, { presetDir: dir });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain("1,000,000");
    });

    it("round-trips what save_preset wrote (same name rules)", async () => {
      const preset = makePreset({ name: "Round trip" });
      const saved = await handleSave({ preset: JSON.parse(serializePreset(preset)) as Record<string, unknown> }, { presetDir: dir });
      const { fileName } = saved.structuredContent as { fileName: string };
      expect(entries(await handleListSaved({}, { presetDir: dir })).map((e) => e.fileName)).toEqual([fileName]);
      expect((await handleLoad({ fileName }, { presetDir: dir })).structuredContent).toMatchObject({ json: serializePreset(preset) });
    });
  });
});
