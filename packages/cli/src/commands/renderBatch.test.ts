import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { serializePreset } from "@gcc/core";
import { readPngHeader } from "@gcc/node";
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

const put = async (relative: string, text = serializePreset(makePreset())) => {
  const path = join(dir, relative);
  await mkdir(join(path, ".."), { recursive: true });
  await writeFile(path, text);
  return path;
};
const names = async (relative: string) => (await readdir(join(dir, relative))).sort();

describe("render --out-dir", () => {
  it("renders every *.json in a directory, named after the input, and prints a summary", async () => {
    await put("in/a.json");
    await put("in/b.gcc.json");
    await put("in/notes.txt", "ignore me");
    const out = join(dir, "dist");
    const t = createTestIo();
    expect(await run(["render", join(dir, "in"), "--out-dir", out, "--width", "64"], t.io)).toBe(0);
    expect(await names("dist")).toEqual(["a.png", "b.png"]);
    expect(readPngHeader(await readFile(join(out, "a.png")))).toMatchObject({ width: 64 });
    expect(t.stdoutText()).toBe(
      `ok   ${join(out, "a.png")} (64 x 64 px)\nok   ${join(out, "b.png")} (64 x 64 px)\nRendered 2 of 2 files into ${out}\n`
    );
    expect(t.stderr()).toBe("");
  });

  it("renders SVG with --format svg, from a list of files", async () => {
    const a = await put("a.json");
    const b = await put("sub/b.json");
    const out = join(dir, "svgs");
    expect(await run(["render", a, b, "--out-dir", out, "--format", "svg"], createTestIo().io)).toBe(0);
    expect(await names("svgs")).toEqual(["a.svg", "b.svg"]);
    const svg = await readFile(join(out, "a.svg"), "utf8");
    expect(svg.startsWith("<?xml")).toBe(true);
    expect(svg).toContain("<svg");
  });

  it("renders shipped presets by name into the directory", async () => {
    const out = join(dir, "presets");
    const argv = ["render", "--preset", "honeycomb-flat", "--preset", "noise-field", "--out-dir", out, "--format", "svg", "--width", "200"];
    expect(await run(argv, createTestIo().io)).toBe(0);
    expect(await names("presets")).toEqual(["honeycomb-flat.svg", "noise-field.svg"]);
  });

  it("continues after a failing file, prints FAIL lines on stderr, and exits 1", async () => {
    await put("in/a.json");
    await put("in/bad.json", JSON.stringify({ version: 1 }));
    await put("in/c.json");
    const out = join(dir, "dist");
    const t = createTestIo();
    expect(await run(["render", join(dir, "in"), "--out-dir", out, "--width", "64"], t.io)).toBe(1);
    expect(await names("dist")).toEqual(["a.png", "c.png"]);
    expect(t.stdoutText()).toContain("Rendered 2 of 3 files (1 failed) into");
    expect(t.stderr()).toContain(`FAIL ${join(dir, "in", "bad.json")}: `);
    expect(t.stderr()).toMatch(/grid: /);
  });

  it("counts a missing input and an existing output as failures of that file only", async () => {
    const a = await put("a.json");
    const b = await put("b.json");
    const out = join(dir, "dist");
    await mkdir(out);
    await writeFile(join(out, "b.png"), "old");
    const t = createTestIo();
    const code = await run(["render", a, join(dir, "missing.json"), b, "--out-dir", out, "--width", "64"], t.io);
    expect(code).toBe(1);
    expect(await names("dist")).toEqual(["a.png", "b.png"]);
    expect(await readFile(join(out, "b.png"), "utf8")).toBe("old");
    expect(t.stderr()).toContain(`FAIL ${join(dir, "missing.json")}: no such file or directory`);
    expect(t.stderr()).toContain("already exists (use --force to overwrite)");
    expect(t.stdoutText()).toContain("Rendered 1 of 3 files");
    const forced = createTestIo();
    expect(await run(["render", b, "--out-dir", out, "--width", "64", "--force"], forced.io)).toBe(0);
    expect(readPngHeader(await readFile(join(out, "b.png")))).toMatchObject({ width: 64 });
  });

  it("refuses two inputs that would write the same file, before rendering anything", async () => {
    const one = await put("x/p.json");
    const two = await put("y/P.JSON");
    const out = join(dir, "dist");
    const t = createTestIo();
    expect(await run(["render", one, two, "--out-dir", out], t.io)).toBe(2);
    expect(t.stderr()).toContain("would both be written to 'P.png'");
    await expect(readdir(out)).rejects.toThrow();
  });

  it("refuses an output that would overwrite an input, before rendering anything", async () => {
    const png = await put("in/a.png", "not a preset");
    const a = await put("in/a"); // renders to in/a.png, which is the other input
    const t = createTestIo();
    expect(await run(["render", a, png, "--out-dir", join(dir, "in"), "--format", "png", "--force"], t.io)).toBe(2);
    expect(t.stderr()).toBe(`error: the output '${join(dir, "in", "a.png")}' is the input file '${png}'; choose another output directory\n`);
    expect(await readFile(png, "utf8")).toBe("not a preset");
    expect(await names("in")).toEqual(["a", "a.png"]);
  });

  it("says when an output is a directory", async () => {
    const a = await put("a.json");
    await mkdir(join(dir, "dist", "a.png"), { recursive: true });
    const t = createTestIo();
    expect(await run(["render", a, "--out-dir", join(dir, "dist")], t.io)).toBe(1);
    expect(t.stderr()).toContain("is a directory; give a file name");
  });

  it("shows the output directory in the summary with the same separators as the ok lines", async () => {
    await put("in/a.json");
    const out = join(dir, "dist");
    const t = createTestIo();
    expect(await run(["render", join(dir, "in"), "--out-dir", out.replaceAll("\\", "/"), "--width", "64"], t.io)).toBe(0);
    expect(t.stdoutText()).toContain(`Rendered 1 of 1 files into ${out}
`);
  });

  it("says a part of the output path is a file, not just \"already exists\"", async () => {
    const a = await put("a.json");
    const blocker = await put("afile.txt", "x");
    const t = createTestIo();
    expect(await run(["render", a, "-o", join(blocker, "out.png")], t.io)).toBe(1);
    expect(t.stderr()).toContain("a part of the path is not a directory");
  });

  it("fails for a directory without preset files", async () => {
    await mkdir(join(dir, "empty"));
    const t = createTestIo();
    expect(await run(["render", join(dir, "empty"), "--out-dir", join(dir, "dist")], t.io)).toBe(1);
    expect(t.stderr()).toContain("no .json files found in");
  });

  it("an unknown preset name is a usage error and nothing is rendered", async () => {
    const a = await put("a.json");
    const out = join(dir, "dist");
    const t = createTestIo();
    expect(await run(["render", a, "--preset", "nope", "--out-dir", out], t.io)).toBe(2);
    await expect(readdir(out)).rejects.toThrow();
  });
});
