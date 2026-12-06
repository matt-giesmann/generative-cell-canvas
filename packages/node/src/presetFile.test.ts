import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { serializePreset, SHIPPED_PRESETS } from "@gcc/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makePreset } from "./testing";
import {
  describeFsError, loadPresetFile, MAX_PRESET_CHARS, parsePresetText, readPresetFileText, validatePreset, validatePresetText,
} from "./presetFile";

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "gcc-node-"));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe("parsePresetText", () => {
  it("parses a serialised preset", () => {
    const r = parsePresetText(serializePreset(SHIPPED_PRESETS[1]));
    expect(r).toEqual({ ok: true, preset: SHIPPED_PRESETS[1] });
  });

  it("ignores a leading byte order mark", () => {
    expect(parsePresetText(`\uFEFF${serializePreset(makePreset())}`).ok).toBe(true);
  });

  it("reports text that is not JSON", () => {
    const r = parsePresetText("{ nope");
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.kind).toBe("invalid");
    expect(r.errors[0]).toMatch(/^not valid JSON: /);
  });

  it("refuses text that is too large to be a preset, with the same message as a file", () => {
    const r = parsePresetText(" ".repeat(MAX_PRESET_CHARS + 1));
    expect(r).toEqual({ ok: false, kind: "invalid", errors: ["too large to be a preset (5,000,001 characters; the limit is 5,000,000)"] });
  });

  it("hints at UTF-16 input (what a UTF-8 decoder makes of it)", () => {
    const json = serializePreset(makePreset());
    const le = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(json, "utf16le")]);
    const be = Buffer.from(le);
    be.swap16();
    const noBom = Buffer.from(json, "utf16le");
    for (const bytes of [le, be, noBom]) {
      const r = parsePresetText(bytes.toString("utf8"));
      expect(!r.ok && r.errors[0]).toBe("looks like UTF-16; save the file as UTF-8");
    }
  });

  it("reports empty input", () => {
    expect(parsePresetText("  \n")).toEqual({ ok: false, kind: "invalid", errors: ["the input is empty"] });
  });

  it("reports schema errors with their field paths", () => {
    const bad = makePreset({ sliders: [{ name: "a b", value: 1, min: 0, max: 2, step: 1 }] });
    const r = parsePresetText(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.errors.some((e) => e.startsWith("sliders[0].name: "))).toBe(true);
    const missing = parsePresetText(JSON.stringify({ version: 1 }));
    expect(!missing.ok && missing.errors.some((e) => e.startsWith("grid: "))).toBe(true);
    const newer = parsePresetText(JSON.stringify({ version: 2 }));
    expect(!newer.ok && newer.errors[0]).toContain("version 2");
  });
});

describe("loadPresetFile and readPresetFileText", () => {
  it("loads a file", async () => {
    const file = join(dir, "a.json");
    await writeFile(file, serializePreset(makePreset()));
    const r = await loadPresetFile(file);
    expect(r.ok && r.preset.name).toBe("Test preset");
    const text = await readPresetFileText(file);
    expect(text.ok && text.text).toBe(serializePreset(makePreset()));
  });

  it("reports a missing file and a directory", async () => {
    expect(await loadPresetFile(join(dir, "missing.json"))).toEqual({ ok: false, kind: "io", errors: ["no such file or directory"] });
    const r = await loadPresetFile(dir);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.kind).toBe("io");
  });

  it("refuses a file that is too large to be a preset", async () => {
    const file = join(dir, "big.json");
    await writeFile(file, " ".repeat(MAX_PRESET_CHARS + 1));
    const r = await loadPresetFile(file);
    expect(!r.ok && r.errors[0]).toMatch(/^too large to be a preset/);
  });

  it("checks the size of a file before reading it", async () => {
    const file = join(dir, "huge.json");
    await writeFile(file, Buffer.alloc(MAX_PRESET_CHARS * 4 + 1, 32));
    const r = await loadPresetFile(file);
    expect(r).toEqual({ ok: false, kind: "invalid", errors: ["too large to be a preset (20,000,001 bytes; the limit is 5,000,000 characters)"] });
  });

  it("describeFsError names the common codes", () => {
    expect(describeFsError(Object.assign(new Error("x"), { code: "EACCES" }))).toBe("permission denied");
    expect(describeFsError(Object.assign(new Error("x"), { code: "EISDIR" }))).toBe("is a directory");
    expect(describeFsError(new Error("other"))).toBe("other");
  });
});

describe("validatePreset and validatePresetText", () => {
  it("accepts every shipped preset", () => {
    for (const p of SHIPPED_PRESETS) expect(validatePreset(p)).toEqual({ ok: true });
  });

  it("finds formula problems the schema cannot see", () => {
    const bad = makePreset({ layers: [{ shape: "circle", formulas: { size: "nope(" } }] });
    const r = validatePresetText(JSON.stringify(bad));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.kind).toBe("evaluate");
    expect(r.errors[0]).toMatch(/^layer 1, size: /);
  });

  it("dry-runs on a tiny grid, so a huge preset validates quickly", () => {
    const huge = makePreset({ grid: { kind: "square", cols: 1000, rows: 1000 } });
    const started = Date.now();
    expect(validatePreset(huge)).toEqual({ ok: true });
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it("returns the parsed preset when it is valid", () => {
    const r = validatePresetText(serializePreset(makePreset()));
    expect(r.ok && r.preset.name).toBe("Test preset");
  });

  it("passes schema failures through", () => {
    const r = validatePresetText("[]");
    expect(!r.ok && r.kind).toBe("invalid");
  });
});
