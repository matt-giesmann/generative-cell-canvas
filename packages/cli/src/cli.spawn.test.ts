import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { exportSize, renderSceneToSvg, serializePreset, SHIPPED_PRESETS } from "@gcc/core";
import { listShippedPresets, readPngHeader } from "@gcc/node";
import { closeTo, decodePng, evaluateDirect, hslToRgb, makePreset, pixelAt } from "@gcc/node/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { CLI_PATH, makeTempDir, runCli } from "./testing/helpers";
import { VERSION } from "./version";

describe("the built bundle", () => {
  it("exits quietly when the reader of standard output closes the pipe early", async () => {
    // A noisy PNG several megabytes long: far more than the pipe buffer holds, so the child is still writing
    // when the reader goes away (a small image would be handed over in one piece before the reader closes).
    const child = spawn(process.execPath, [CLI_PATH, "render", "--preset", "noise-field", "-o", "-", "--format", "png", "--width", "4096"], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const err: Buffer[] = [];
    let received = 0;
    child.stderr.on("data", (c: Buffer) => err.push(c));
    child.stdout.once("data", (c: Buffer) => {
      received = c.length;
      child.stdout.destroy(); // like `| head -c 60`
    });
    const code = await new Promise<number>((resolve) => child.on("close", (c) => resolve(c ?? -1)));
    expect(received).toBeGreaterThan(0);
    expect(Buffer.concat(err).toString()).toBe("");
    expect(code).toBe(0);
  });

  it("starts with a node shebang and is a single ESM file", () => {
    const source = readFileSync(CLI_PATH, "utf8");
    expect(source.startsWith("#!/usr/bin/env node\n")).toBe(true);
    expect(source.indexOf("#!")).toBe(0);
    expect(source.lastIndexOf("#!")).toBe(0);
  });

  it("prints the version and exits 0", async () => {
    const r = await runCli(["--version"]);
    expect(r).toMatchObject({ code: 0, stderr: "" });
    expect(r.stdout.toString()).toBe(`${VERSION}\n`);
  });

  it("exits 2 with no arguments", async () => {
    const r = await runCli([]);
    expect(r.code).toBe(2);
    expect(r.stderr).toContain("missing command");
  });
});

describe("the built bundle, end to end", () => {
  let dir: string;
  beforeEach(async () => {
    dir = await makeTempDir();
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("renders every shipped preset to PNG and SVG that match the library and core", async () => {
    for (const info of listShippedPresets()) {
      const png = join(dir, `${info.slug}.png`);
      const svg = join(dir, `${info.slug}.svg`);
      const a = await runCli(["render", "--preset", info.slug, "-o", png, "--width", "160"]);
      const b = await runCli(["render", "--preset", info.slug, "-o", svg, "--width", "160"]);
      expect([a.code, b.code], `${info.slug}: ${a.stderr}${b.stderr}`).toEqual([0, 0]);

      const { grid, scene } = evaluateDirect(info.preset);
      const size = exportSize(grid, 160);
      const bytes = await readFile(png);
      expect(readPngHeader(bytes)).toMatchObject({ width: size.width, height: size.height, bitDepth: 8 });
      const image = await decodePng(bytes);
      const bg = hslToRgb(info.preset.background.hue, info.preset.background.saturation, info.preset.background.lightness);
      expect(closeTo(pixelAt(image, 0, 0), [...bg, 255], 3), `${info.slug} corner`).toBe(true);

      expect(await readFile(svg, "utf8")).toBe(renderSceneToSvg(grid, scene, { width: 160, transparent: false, title: info.preset.name }));
    }
  });

  it("is deterministic across processes (PNG and SVG bytes)", async () => {
    for (const format of ["png", "svg"]) {
      const first = join(dir, `1.${format}`);
      const second = join(dir, `2.${format}`);
      await runCli(["render", "--preset", "noise-field", "-o", first, "--width", "200"]);
      await runCli(["render", "--preset", "noise-field", "-o", second, "--width", "200"]);
      expect(Buffer.compare(await readFile(first), await readFile(second)), format).toBe(0);
    }
  });

  it("reads a preset from a pipe and writes the image to a pipe", async () => {
    const r = await runCli(["render", "-", "-o", "-", "--format", "png", "--width", "64"], { stdin: serializePreset(makePreset()) });
    expect(r.code).toBe(0);
    expect(r.stderr).toBe("");
    expect(readPngHeader(r.stdout)).toMatchObject({ width: 64, height: 64 });
    const image = await decodePng(r.stdout);
    expect(closeTo(pixelAt(image, 32, 32), [255, 0, 0, 255], 2)).toBe(true);
  });

  it("makes a transparent PNG with real alpha", async () => {
    const out = join(dir, "t.png");
    expect((await runCli(["render", "--preset", "honeycomb-pointy", "-o", out, "--width", "200", "--transparent"])).code).toBe(0);
    const image = await decodePng(await readFile(out));
    expect(pixelAt(image, 0, 0)[3]).toBe(0);
    let opaque = 0;
    for (let i = 3; i < image.data.length; i += 4) if (image.data[i] === 255) opaque++;
    expect(opaque).toBeGreaterThan(1000);
  });

  it("exit codes: 0 valid, 1 invalid, 2 usage", async () => {
    const good = join(dir, "good.json");
    const bad = join(dir, "bad.json");
    await writeFile(good, serializePreset(SHIPPED_PRESETS[0]));
    await writeFile(bad, "{}");
    expect((await runCli(["validate", good])).code).toBe(0);
    const invalid = await runCli(["validate", bad]);
    expect(invalid.code).toBe(1);
    expect(invalid.stderr).toContain("error: ");
    expect((await runCli(["validate"])).code).toBe(2);
    expect((await runCli(["render", good])).code).toBe(2);
    expect((await runCli(["render", good, "-o", join(dir, "x.png"), "--bogus"])).code).toBe(2);
    const json = await runCli(["validate", bad, "--json"]);
    expect(json.code).toBe(1);
    expect(JSON.parse(json.stdout.toString())).toMatchObject({ ok: false, file: bad });
  });

  it("lists as JSON", async () => {
    const r = await runCli(["list", "functions", "--json"]);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.stdout.toString()).length).toBeGreaterThan(10);
  });

  it("batch: continues past a bad file, exits 1, and renders the others", async () => {
    await mkdir(join(dir, "in"));
    await writeFile(join(dir, "in", "a.json"), serializePreset(makePreset()));
    await writeFile(join(dir, "in", "b.json"), "not json");
    await writeFile(join(dir, "in", "c.json"), serializePreset(makePreset()));
    const r = await runCli(["render", join(dir, "in"), "--out-dir", join(dir, "out"), "--width", "64"]);
    expect(r.code).toBe(1);
    expect(r.stdout.toString()).toContain("Rendered 2 of 3 files");
    expect(r.stderr).toContain("FAIL ");
    expect(readPngHeader(await readFile(join(dir, "out", "a.png")))).toMatchObject({ width: 64 });
    expect(readPngHeader(await readFile(join(dir, "out", "c.png")))).toMatchObject({ width: 64 });
  });

  it("works with spaces in paths and relative paths from another working directory", async () => {
    const work = join(dir, "my presets");
    await mkdir(work);
    await writeFile(join(work, "my preset.json"), serializePreset(makePreset()));
    const r = await runCli(["render", "my preset.json", "-o", "out dir/my image.png", "--width", "64"], { cwd: work });
    expect(r.code).toBe(0);
    expect(readPngHeader(await readFile(join(work, "out dir", "my image.png")))).toMatchObject({ width: 64 });
  });
});
