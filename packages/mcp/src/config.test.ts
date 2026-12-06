import { isAbsolute, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseConfig, USAGE } from "./config";

const abs = resolve("some", "presets"); // absolute on every platform

describe("parseConfig", () => {
  it("runs with saving off when nothing is configured", () => {
    expect(parseConfig([], {})).toEqual({ kind: "run", config: { presetDir: undefined } });
  });

  it("takes the folder from --preset-dir", () => {
    expect(parseConfig(["--preset-dir", abs], {})).toEqual({ kind: "run", config: { presetDir: abs } });
    expect(parseConfig([`--preset-dir=${abs}`], {})).toEqual({ kind: "run", config: { presetDir: abs } });
  });

  it("takes the folder from GCC_PRESET_DIR", () => {
    expect(parseConfig([], { GCC_PRESET_DIR: abs })).toEqual({ kind: "run", config: { presetDir: abs } });
  });

  it("lets the argument win over the environment", () => {
    const other = resolve("other");
    expect(parseConfig(["--preset-dir", abs], { GCC_PRESET_DIR: other })).toEqual({ kind: "run", config: { presetDir: abs } });
  });

  it("treats an empty value as not set", () => {
    expect(parseConfig([], { GCC_PRESET_DIR: "  " })).toEqual({ kind: "run", config: { presetDir: undefined } });
    expect(parseConfig(["--preset-dir="], {})).toEqual({ kind: "run", config: { presetDir: undefined } });
    expect(parseConfig(["--preset-dir", "  "], {})).toEqual({ kind: "run", config: { presetDir: undefined } });
  });

  it("treats an empty --preset-dir as absent and falls back to GCC_PRESET_DIR", () => {
    for (const flag of [["--preset-dir="], ["--preset-dir", ""], ["--preset-dir", "  "]]) {
      expect(parseConfig(flag, { GCC_PRESET_DIR: abs }), flag.join(" ")).toEqual({ kind: "run", config: { presetDir: abs } });
    }
  });

  it("rejects a relative folder, naming where it came from", () => {
    const a = parseConfig(["--preset-dir", "presets"], {});
    expect(a).toMatchObject({ kind: "error" });
    expect((a as { message: string }).message).toContain("--preset-dir");
    expect((a as { message: string }).message).toContain("absolute");
    const e = parseConfig([], { GCC_PRESET_DIR: "presets" });
    expect((e as { message: string }).message).toContain("GCC_PRESET_DIR");
  });

  it("normalises the folder (no trailing separator, no ..)", () => {
    const dirty = `${abs}${resolve("/").slice(-1)}..${resolve("/").slice(-1)}presets`;
    const parsed = parseConfig(["--preset-dir", dirty], {});
    expect(parsed.kind).toBe("run");
    if (parsed.kind === "run") {
      expect(isAbsolute(parsed.config.presetDir!)).toBe(true);
      expect(parsed.config.presetDir).not.toContain("..");
    }
  });

  it("handles --help, --version and unknown options", () => {
    expect(parseConfig(["--help"], {})).toEqual({ kind: "help" });
    expect(parseConfig(["-h"], {})).toEqual({ kind: "help" });
    expect(parseConfig(["--version"], {})).toEqual({ kind: "version" });
    expect(parseConfig(["-V"], {})).toEqual({ kind: "version" });
    expect(parseConfig(["--bogus"], {})).toMatchObject({ kind: "error" });
    expect(parseConfig(["stray"], {})).toMatchObject({ kind: "error" });
    expect(parseConfig(["--preset-dir"], {})).toMatchObject({ kind: "error" });
  });

  it("documents the options in the usage text", () => {
    expect(USAGE).toContain("--preset-dir");
    expect(USAGE).toContain("GCC_PRESET_DIR");
    expect(USAGE).toContain("stdio");
  });
});
