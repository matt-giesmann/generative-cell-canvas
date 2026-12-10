import { readFile, rm, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { renderSceneToSvg, serializePreset, SHIPPED_PRESETS } from "@gcc/core";
import { closeTo, decodePng, evaluateDirect, makePreset, pixelAt } from "@gcc/node/testing";
import { readPngHeader } from "@gcc/node";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { formatSize } from "../format";
import { run } from "../main";
import { createTestIo, makeTempDir } from "../testing/helpers";

let dir: string;
beforeEach(async () => {
  dir = await makeTempDir();
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

const presetFile = async (name: string, preset = makePreset()) => {
  const path = join(dir, name);
  await writeFile(path, serializePreset(preset));
  return path;
};
const exists = (path: string) => stat(path).then(() => true, () => false);

describe("render: single file", () => {
  it("renders a preset file to a PNG of the requested width", async () => {
    const file = await presetFile("a.json");
    const out = join(dir, "a.png");
    const t = createTestIo();
    expect(await run(["render", file, "-o", out, "--width", "64"], t.io)).toBe(0);
    expect(readPngHeader(await readFile(out))).toMatchObject({ width: 64, height: 64 });
    expect(t.stdoutText()).toBe(`wrote ${out} (64 x 64 px, ${formatSize((await readFile(out)).length)})\n`);
    expect(t.stderr()).toBe("");
  });

  it("creates missing output directories", async () => {
    const file = await presetFile("a.json");
    const out = join(dir, "new", "deeper", "a.png");
    expect(await run(["render", file, "-o", out, "--width", "64"], createTestIo().io)).toBe(0);
    expect(await exists(out)).toBe(true);
  });

  it("resolves relative paths against the working directory", async () => {
    await presetFile("rel.json");
    const t = createTestIo({ cwd: dir });
    expect(await run(["render", "rel.json", "-o", "out/rel.svg"], t.io)).toBe(0);
    expect(await exists(join(dir, "out", "rel.svg"))).toBe(true);
  });

  it("refuses to overwrite an existing file unless --force, before rendering", async () => {
    const file = await presetFile("a.json");
    const out = join(dir, "a.png");
    await writeFile(out, "keep me");
    const refused = createTestIo();
    expect(await run(["render", file, "-o", out, "--width", "64"], refused.io)).toBe(1);
    expect(refused.stderr()).toBe(`error: '${out}' already exists (use --force to overwrite)\n`);
    expect(await readFile(out, "utf8")).toBe("keep me");
    expect(await run(["render", file, "-o", out, "--width", "64", "--force"], createTestIo().io)).toBe(0);
    expect(readPngHeader(await readFile(out))).toMatchObject({ width: 64 });
  });

  it("refuses to overwrite its own input, even with --force", async () => {
    const file = await presetFile("a.json");
    const before = await readFile(file, "utf8");
    const t = createTestIo();
    expect(await run(["render", file, "-o", file, "--format", "png", "--force"], t.io)).toBe(2);
    expect(t.stderr()).toBe(`error: the output '${file}' is the input file; choose another output name\n`);
    expect(await readFile(file, "utf8")).toBe(before);
    // the same file written differently (relative path, other case on Windows) is still the input
    const relative = createTestIo({ cwd: dir });
    expect(await run(["render", "a.json", "-o", "./a.json", "--format", "svg", "--force"], relative.io)).toBe(2);
    expect(await readFile(file, "utf8")).toBe(before);
  });

  it("says when the output is a directory", async () => {
    const file = await presetFile("a.json");
    const t = createTestIo();
    expect(await run(["render", file, "-o", dir, "--format", "png"], t.io)).toBe(1);
    expect(t.stderr()).toBe(`error: '${dir}' is a directory; give a file name\n`);
    const forced = createTestIo();
    expect(await run(["render", file, "-o", dir, "--format", "png", "--force"], forced.io)).toBe(1);
    expect(forced.stderr()).toContain("is a directory");
  });

  it("reads a preset from standard input", async () => {
    const out = join(dir, "stdin.png");
    const t = createTestIo({ stdin: serializePreset(makePreset()) });
    expect(await run(["render", "-", "-o", out, "--width", "64"], t.io)).toBe(0);
    expect(readPngHeader(await readFile(out))).toMatchObject({ width: 64, height: 64 });
  });

  it("renders a shipped preset by slug and by full name", async () => {
    const out = join(dir, "h.svg");
    expect(await run(["render", "--preset", "honeycomb-flat", "-o", out, "--width", "200"], createTestIo().io)).toBe(0);
    const preset = SHIPPED_PRESETS[1];
    const { grid, scene } = evaluateDirect(preset);
    expect(await readFile(out, "utf8")).toBe(renderSceneToSvg(grid, scene, { width: 200, transparent: false, title: preset.name }));
    const byName = join(dir, "h2.svg");
    expect(await run(["render", "--preset", "Honeycomb (flat-top hex grid)", "-o", byName, "--width", "200"], createTestIo().io)).toBe(0);
    expect(await readFile(byName, "utf8")).toBe(await readFile(out, "utf8"));
  });

  it("reports an unknown preset name with the valid names, exit 2, and writes nothing", async () => {
    const out = join(dir, "x.png");
    const t = createTestIo();
    expect(await run(["render", "--preset", "honeycomb", "-o", out], t.io)).toBe(2);
    expect(t.stderr()).toContain("error: unknown preset 'honeycomb'. Available presets: hexagon-rings, honeycomb-flat, honeycomb-pointy, noise-field");
    expect(await exists(out)).toBe(false);
  });

  it("writes SVG to standard output with -o - and prints nothing else there", async () => {
    const file = await presetFile("a.json");
    const t = createTestIo();
    expect(await run(["render", file, "-o", "-", "--format", "svg", "--width", "100"], t.io)).toBe(0);
    expect(t.stdoutText().startsWith("<?xml")).toBe(true);
    expect(t.stdoutText()).toContain("<svg");
    expect(t.stdoutText()).not.toContain("wrote");
    const out = join(dir, "same.svg");
    await run(["render", file, "-o", out, "--width", "100"], createTestIo().io);
    expect(t.stdoutText()).toBe(await readFile(out, "utf8"));
  });

  it("writes PNG bytes to standard output with -o -, but not to a terminal", async () => {
    const file = await presetFile("a.json");
    const t = createTestIo();
    expect(await run(["render", file, "-o", "-", "--format", "png", "--width", "64"], t.io)).toBe(0);
    expect(readPngHeader(t.stdout())).toMatchObject({ width: 64, height: 64 });
    const tty = createTestIo({ stdoutIsTty: true });
    expect(await run(["render", file, "-o", "-", "--format", "png", "--width", "64"], tty.io)).toBe(1);
    expect(tty.stderr()).toContain("refusing to write a PNG to a terminal");
    expect(tty.stdout().length).toBe(0);
  });

  it("applies --transparent to PNG and SVG", async () => {
    const file = await presetFile("a.json");
    const png = join(dir, "t.png");
    await run(["render", file, "-o", png, "--width", "64", "--transparent"], createTestIo().io);
    const image = await decodePng(await readFile(png));
    expect(pixelAt(image, 0, 0)).toEqual([0, 0, 0, 0]);
    expect(closeTo(pixelAt(image, 32, 32), [255, 0, 0, 255], 2)).toBe(true);
    const svg = join(dir, "t.svg");
    await run(["render", file, "-o", svg, "--transparent"], createTestIo().io);
    expect(await readFile(svg, "utf8")).not.toContain("<rect");
  });

  it("applies --width to SVG as the nominal width", async () => {
    const file = await presetFile("a.json");
    const svg = join(dir, "w.svg");
    await run(["render", file, "-o", svg, "--width", "300"], createTestIo().io);
    expect(await readFile(svg, "utf8")).toContain('viewBox="0 0 300 300"');
  });

  it("--seed changes the noise for this render only, and the preset file is untouched", async () => {
    const noise = makePreset({
      grid: { kind: "square", cols: 4, rows: 4 },
      layers: [{ shape: "circle", formulas: { size: "0.3 + 0.6 * noise(u * 5, v * 5)" } }],
    });
    const file = await presetFile("noise.json", noise);
    const before = await readFile(file, "utf8");
    const render = async (name: string, ...extra: string[]) => {
      const out = join(dir, name);
      expect(await run(["render", file, "-o", out, "--width", "100", ...extra], createTestIo().io)).toBe(0);
      return readFile(out, "utf8");
    };
    const plain = await render("a.svg");
    expect(await render("b.svg", "--seed", "1")).toBe(plain);
    expect(await render("c.svg", "--seed", "2")).not.toBe(plain);
    expect(await readFile(file, "utf8")).toBe(before);
  });

  it("reports an invalid preset with its problems, exit 1, and writes nothing", async () => {
    const file = join(dir, "bad.json");
    await writeFile(file, JSON.stringify({ ...makePreset(), grid: { kind: "square", cols: 0, rows: 1 } }));
    const out = join(dir, "bad.png");
    const t = createTestIo();
    expect(await run(["render", file, "-o", out], t.io)).toBe(1);
    expect(t.stderr()).toBe(`error: ${file}: grid.cols: must be at least 1\n`);
    expect(await exists(out)).toBe(false);
  });

  it("reports a formula error, a missing file and invalid JSON", async () => {
    const formula = await presetFile("f.json", makePreset({ layers: [{ shape: "circle", formulas: { size: "nope(" } }] }));
    const t1 = createTestIo();
    expect(await run(["render", formula, "-o", join(dir, "f.png")], t1.io)).toBe(1);
    expect(t1.stderr()).toContain(`error: ${formula}: layer 1, size: `);
    const t2 = createTestIo();
    expect(await run(["render", join(dir, "missing.json"), "-o", join(dir, "m.png")], t2.io)).toBe(1);
    expect(t2.stderr()).toBe(`error: ${join(dir, "missing.json")}: no such file or directory\n`);
    const t3 = createTestIo({ stdin: "not json" });
    expect(await run(["render", "-", "-o", join(dir, "j.png")], t3.io)).toBe(1);
    expect(t3.stderr()).toMatch(/^error: <stdin>: not valid JSON: /);
  });

  it("refuses a PNG over the canvas limits (exit 1) and an over-budget grid with a hint", async () => {
    const file = await presetFile("a.json");
    const big = createTestIo();
    expect(await run(["render", file, "-o", join(dir, "big.png"), "--width", "20000"], big.io)).toBe(1);
    expect(big.stderr()).toContain("no side may be longer than 16384 px");
    expect(await exists(join(dir, "big.png"))).toBe(false);

    const many = await presetFile("many.json", makePreset({ grid: { kind: "square", cols: 10, rows: 10 } }));
    const limited = createTestIo();
    expect(await run(["render", many, "-o", join(dir, "many.png"), "--max-cell-layers", "50"], limited.io)).toBe(1);
    expect(limited.stderr()).toContain("Too much work: 100 cells x 1 layers = 100 cell-layers; the limit is 50");
    expect(limited.stderr()).toContain("--max-cell-layers");
    expect(await run(["render", many, "-o", join(dir, "many.png"), "--max-cell-layers", "100", "--width", "64"], createTestIo().io)).toBe(0);
  });

  it("prints warnings on stderr and still writes the file", async () => {
    const file = await presetFile("nan.json", makePreset({ grid: { kind: "square", cols: 2, rows: 2 }, layers: [{ shape: "circle", formulas: { size: "1 / 0" } }] }));
    const out = join(dir, "nan.svg");
    const t = createTestIo();
    expect(await run(["render", file, "-o", out], t.io)).toBe(0);
    expect(t.stderr()).toBe("warning: layer 1 size: 4 of 4 cells were not finite numbers; the default is used there\n");
    expect(await exists(out)).toBe(true);
  });

  it("reports a write failure", async () => {
    const file = await presetFile("a.json");
    const blocker = join(dir, "blocker");
    await writeFile(blocker, "a file, not a directory");
    const t = createTestIo();
    expect(await run(["render", file, "-o", join(blocker, "x.png"), "--width", "64"], t.io)).toBe(1);
    expect(t.stderr()).toContain(`error: cannot write '${join(blocker, "x.png")}': `);
  });
});

describe("render: the parametric shapes", () => {
  const SVG_TAG: Record<string, string> = { oval: "<ellipse ", star: "<polygon ", roundrect: "<rect x=", ring: "<path d=" };
  it.each(Object.keys(SVG_TAG))("validates and renders a preset using %s to PNG and SVG", async (shape) => {
    const preset = makePreset({
      layers: [{ shape, formulas: { size: "0.8", aspect: "2", innerRatio: "0.5", corner: "0.5", strokeWidth: "0.1", strokeAlign: "1", rotation: "0.2" } }],
    });
    const file = await presetFile(`${shape}.json`, preset);
    expect(await run(["validate", file], createTestIo().io)).toBe(0);

    const png = join(dir, `${shape}.png`);
    expect(await run(["render", file, "-o", png, "--width", "64", "--transparent"], createTestIo().io)).toBe(0);
    const img = await decodePng(await readFile(png));
    expect(img.width).toBe(64);
    let opaque = 0;
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) if (pixelAt(img, x, y)[3] > 0) opaque++;
    expect(opaque).toBeGreaterThan(100);
    expect(pixelAt(img, 0, 0)[3]).toBe(0);

    const svg = join(dir, `${shape}.svg`);
    expect(await run(["render", file, "-o", svg, "--width", "200"], createTestIo().io)).toBe(0);
    const text = await readFile(svg, "utf8");
    expect(text).toContain(`data-shape="${shape}"`);
    expect(text).toContain(SVG_TAG[shape]);
    expect(text).not.toMatch(/points=""|d=""|NaN/);
  });
});
