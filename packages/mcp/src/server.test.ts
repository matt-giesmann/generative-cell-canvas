import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { VERSION } from "./version";

const SRC = fileURLToPath(new URL(".", import.meta.url));

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return e.name === "testing" ? [] : sourceFiles(p);
    return e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [p] : [];
  });
}

describe("package hygiene", () => {
  it("the version constant equals package.json", () => {
    const pkg = JSON.parse(readFileSync(join(SRC, "..", "package.json"), "utf8")) as { version: string };
    expect(VERSION).toBe(pkg.version);
  });

  it("no source file writes to standard output (it belongs to the protocol): no console.log/info/debug, no process.stdout", () => {
    const offenders: string[] = [];
    for (const file of sourceFiles(SRC)) {
      const text = readFileSync(file, "utf8");
      // stdoutGuard.ts rebinds console.log on purpose; main.ts prints --help and --version (never while serving)
      if (file.endsWith("stdoutGuard.ts") || file.endsWith("main.ts")) continue;
      if (/\bconsole\.(log|info|debug)\b|\bprocess\.stdout\b/.test(text)) offenders.push(file);
    }
    expect(offenders).toEqual([]);
  });

  it("no source file calls process.exit (the entry sets process.exitCode)", () => {
    // mcp.ts has the crash handlers: the one allowed process.exit
    const offenders = sourceFiles(SRC).filter((f) => !f.endsWith("mcp.ts") && /\bprocess\.exit\(/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("one module owns the listener: only bridge/bridge.ts imports ws", () => {
    const offenders = sourceFiles(SRC).filter((f) => !/[\\/]bridge[\\/]bridge\.ts$/.test(f) && /from\s+["']ws["']|require\(\s*["']ws["']\s*\)/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });

  it("the bridge folder never writes to the console or standard output (stdout is the protocol)", () => {
    const files = sourceFiles(join(SRC, "bridge"));
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter((f) => /\bconsole\.|\bprocess\.stdout\b/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
