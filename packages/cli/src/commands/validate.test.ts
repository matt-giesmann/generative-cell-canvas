import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { serializePreset, SHIPPED_PRESETS } from "@gcc/core";
import { makePreset } from "@gcc/node/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { run } from "../main";
import { createTestIo, makeTempDir } from "../testing/helpers";

let dir: string;
beforeEach(async () => {
  dir = await makeTempDir();
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const write = async (name: string, text: string) => {
  const path = join(dir, name);
  await writeFile(path, text);
  return path;
};

describe("validate", () => {
  it("prints a one-line summary for a valid file and exits 0", async () => {
    const file = await write("ok.json", serializePreset(SHIPPED_PRESETS[1]));
    const t = createTestIo();
    expect(await run(["validate", file], t.io)).toBe(0);
    expect(t.stdoutText()).toBe(`OK ${file}: Honeycomb (flat-top hex grid), hex-flat grid 16 x 14, 2 layers, 0 sliders\n`);
    expect(t.stderr()).toBe("");
  });

  it("reads standard input with -", async () => {
    const t = createTestIo({ stdin: serializePreset(makePreset({ name: undefined })) });
    expect(await run(["validate", "-"], t.io)).toBe(0);
    expect(t.stdoutText()).toBe("OK <stdin>: (unnamed), square grid 1 x 1, 1 layer, 0 sliders\n");
  });

  it("lists every schema problem with its field path on stderr and exits 1", async () => {
    const bad = { ...makePreset(), grid: { kind: "square", cols: 0, rows: 5 }, sliders: [{ name: "a b", value: 1, min: 0, max: 2, step: 1 }] };
    const file = await write("bad.json", JSON.stringify(bad));
    const t = createTestIo();
    expect(await run(["validate", file], t.io)).toBe(1);
    expect(t.stdoutText()).toBe("");
    const lines = t.stderr().split("\n");
    expect(lines[0]).toBe(`error: ${file}: 2 problems:`);
    expect(lines).toContain("  grid.cols: must be at least 1");
    expect(lines.some((l) => l.startsWith("  sliders[0].name: "))).toBe(true);
  });

  it("finds formula errors the schema cannot, with layer and property", async () => {
    const file = await write("formula.json", JSON.stringify(makePreset({ layers: [{ shape: "circle", formulas: { size: "nope(" } }] })));
    const t = createTestIo();
    expect(await run(["validate", file], t.io)).toBe(1);
    expect(t.stderr()).toMatch(new RegExp(`^error: ${file.replace(/[\\^$.*+?()[\]{}|]/g, "\\$&")}: layer 1, size: `));
  });

  it("reports a missing file, a directory and text that is not JSON", async () => {
    const missing = createTestIo();
    expect(await run(["validate", join(dir, "nope.json")], missing.io)).toBe(1);
    expect(missing.stderr()).toBe(`error: ${join(dir, "nope.json")}: no such file or directory\n`);
    const directory = createTestIo();
    expect(await run(["validate", dir], directory.io)).toBe(1);
    expect(directory.stderr()).toContain("error: ");
    const notJson = createTestIo({ stdin: "{ nope" });
    expect(await run(["validate", "-"], notJson.io)).toBe(1);
    expect(notJson.stderr()).toMatch(/^error: <stdin>: not valid JSON: /);
  });

  it("resolves relative paths against the working directory", async () => {
    await write("rel.json", serializePreset(makePreset()));
    const t = createTestIo({ cwd: dir });
    expect(await run(["validate", "rel.json"], t.io)).toBe(0);
  });

  it("--json prints one JSON document on stdout for success and failure, and nothing on stderr", async () => {
    const ok = createTestIo({ stdin: serializePreset(SHIPPED_PRESETS[3]) });
    expect(await run(["validate", "-", "--json"], ok.io)).toBe(0);
    expect(JSON.parse(ok.stdoutText())).toEqual({
      ok: true,
      file: "<stdin>",
      name: "Noise field (with sliders)",
      grid: { kind: "square", cols: 24, rows: 24 },
      layers: 1,
      sliders: 2,
      errors: [],
    });
    expect(ok.stderr()).toBe("");

    const bad = createTestIo({ stdin: "[]" });
    expect(await run(["validate", "-", "--json"], bad.io)).toBe(1);
    const doc = JSON.parse(bad.stdoutText());
    expect(doc).toMatchObject({ ok: false, file: "<stdin>", kind: "invalid" });
    expect(doc.errors.length).toBeGreaterThan(0);
    expect(bad.stderr()).toBe("");
  });
});
