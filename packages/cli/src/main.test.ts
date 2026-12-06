import { readFileSync } from "node:fs";
import { DEFAULT_MAX_CELL_LAYERS } from "@gcc/node";
import { describe, expect, it } from "vitest";
import { run } from "./main";
import { createTestIo } from "./testing/helpers";
import { VERSION } from "./version";

describe("run: top level", () => {
  it("prints the version", async () => {
    const t = createTestIo();
    expect(await run(["--version"], t.io)).toBe(0);
    expect(t.stdoutText()).toBe(`${VERSION}\n`);
  });

  it("VERSION matches package.json", () => {
    const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")) as { version: string };
    expect(VERSION).toBe(pkg.version);
  });

  it("prints help to stdout and exits 0", async () => {
    const t = createTestIo();
    expect(await run(["--help"], t.io)).toBe(0);
    const text = t.stdoutText();
    expect(text).toContain("Usage:");
    for (const word of ["render", "validate", "list", "--out-dir", "Exit codes", "gcc-canvas --help"]) {
      expect(text).toContain(word);
    }
    expect(t.stderr()).toBe("");
    const render = createTestIo();
    await run(["render", "--help"], render.io);
    for (const word of ["--transparent", "--seed", "--force", "--width", "--max-cell-layers", "--preset", "--format"]) {
      expect(render.stdoutText()).toContain(word);
    }
    expect(render.stdoutText()).toContain(`(default ${DEFAULT_MAX_CELL_LAYERS},`);
  });

  it("prints per-command help", async () => {
    for (const command of ["render", "validate", "list"]) {
      const t = createTestIo();
      expect(await run([command, "--help"], t.io)).toBe(0);
      expect(t.stdoutText()).toContain(`gcc-canvas ${command}`);
    }
  });

  it("reports usage errors on stderr with exit code 2", async () => {
    for (const argv of [[], ["paint"], ["render"], ["list", "nope"]]) {
      const t = createTestIo();
      expect(await run(argv, t.io)).toBe(2);
      expect(t.stdoutText()).toBe("");
      expect(t.stderr()).toMatch(/^error: /);
      expect(t.stderr()).toMatch(/Run 'gcc-canvas( \w+)? --help' for usage\./);
    }
  });
});
