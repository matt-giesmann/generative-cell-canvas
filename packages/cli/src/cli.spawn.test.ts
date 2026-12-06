import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CLI_PATH, runCli } from "./testing/helpers";
import { VERSION } from "./version";

describe("the built bundle", () => {
  it("exits quietly when the reader of standard output closes the pipe early", async () => {
    const child = spawn(process.execPath, [CLI_PATH, "render", "--preset", "hexagon-rings", "-o", "-", "--format", "svg"], {
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const err: Buffer[] = [];
    child.stderr.on("data", (c: Buffer) => err.push(c));
    child.stdout.once("data", () => child.stdout.destroy()); // like `| head -c 60`
    const code = await new Promise<number>((resolve) => child.on("close", (c) => resolve(c ?? -1)));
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
