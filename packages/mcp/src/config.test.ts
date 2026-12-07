import { isAbsolute, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseConfig, USAGE } from "./config";

const abs = resolve("some", "presets"); // absolute on every platform
const LIVE = { enabled: true, webUrl: "http://localhost:5173/", port: 0, allowedOrigins: ["http://localhost:5173"] };

describe("parseConfig", () => {
  it("runs with saving off when nothing is configured", () => {
    expect(parseConfig([], {})).toEqual({ kind: "run", config: { presetDir: undefined, live: LIVE } });
  });

  it("takes the folder from --preset-dir", () => {
    expect(parseConfig(["--preset-dir", abs], {})).toEqual({ kind: "run", config: { presetDir: abs, live: LIVE } });
    expect(parseConfig([`--preset-dir=${abs}`], {})).toEqual({ kind: "run", config: { presetDir: abs, live: LIVE } });
  });

  it("takes the folder from GCC_PRESET_DIR", () => {
    expect(parseConfig([], { GCC_PRESET_DIR: abs })).toEqual({ kind: "run", config: { presetDir: abs, live: LIVE } });
  });

  it("lets the argument win over the environment", () => {
    const other = resolve("other");
    expect(parseConfig(["--preset-dir", abs], { GCC_PRESET_DIR: other })).toEqual({ kind: "run", config: { presetDir: abs, live: LIVE } });
  });

  it("treats an empty value as not set", () => {
    expect(parseConfig([], { GCC_PRESET_DIR: "  " })).toEqual({ kind: "run", config: { presetDir: undefined, live: LIVE } });
    expect(parseConfig(["--preset-dir="], {})).toEqual({ kind: "run", config: { presetDir: undefined, live: LIVE } });
    expect(parseConfig(["--preset-dir", "  "], {})).toEqual({ kind: "run", config: { presetDir: undefined, live: LIVE } });
  });

  it("treats an empty --preset-dir as absent and falls back to GCC_PRESET_DIR", () => {
    for (const flag of [["--preset-dir="], ["--preset-dir", ""], ["--preset-dir", "  "]]) {
      expect(parseConfig(flag, { GCC_PRESET_DIR: abs }), flag.join(" ")).toEqual({ kind: "run", config: { presetDir: abs, live: LIVE } });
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

const live = (argv: string[], env: Record<string, string | undefined> = {}) => {
  const p = parseConfig(argv, env);
  if (p.kind !== "run") throw new Error(`expected run, got ${JSON.stringify(p)}`);
  return p.config.live;
};
const errorOf = (argv: string[], env: Record<string, string | undefined> = {}) => {
  const p = parseConfig(argv, env);
  return p.kind === "error" ? p.message : undefined;
};

describe("parseConfig: the live link", () => {
  it("defaults: on, http://localhost:5173/, port 0, that origin only", () => {
    expect(live([])).toEqual(LIVE);
  });

  it("--web-url and GCC_WEB_URL set the address and its origin; the argument wins; empty counts as unset", () => {
    expect(live(["--web-url", "http://localhost:5174/app?x=1"])).toMatchObject({ webUrl: "http://localhost:5174/app?x=1", allowedOrigins: ["http://localhost:5174"] });
    expect(live([], { GCC_WEB_URL: "https://canvas.example.test" })).toMatchObject({ webUrl: "https://canvas.example.test/", allowedOrigins: ["https://canvas.example.test"] });
    expect(live(["--web-url", "http://localhost:1/"], { GCC_WEB_URL: "http://localhost:2/" }).webUrl).toBe("http://localhost:1/");
    expect(live(["--web-url="], { GCC_WEB_URL: "http://localhost:2/" }).webUrl).toBe("http://localhost:2/");
    expect(live([], { GCC_WEB_URL: "  " })).toEqual(LIVE);
  });

  it("refuses a web URL that is not http(s), has credentials or does not parse, naming the source", () => {
    for (const bad of ["file:///c:/x", "ftp://localhost/", "javascript:alert(1)", "http://user:pw@localhost:5173/", "not a url", "localhost:5173"]) {
      expect(errorOf([`--web-url=${bad}`]), bad).toContain("--web-url");
      expect(errorOf([], { GCC_WEB_URL: bad }), bad).toContain("GCC_WEB_URL");
    }
  });

  it("--bridge-port and GCC_BRIDGE_PORT take 0 to 65535", () => {
    for (const [text, n] of [["0", 0], ["5000", 5000], ["65535", 65535]] as const) {
      expect(live(["--bridge-port", text]).port).toBe(n);
      expect(live([], { GCC_BRIDGE_PORT: text }).port).toBe(n);
    }
    expect(live(["--bridge-port", "1"], { GCC_BRIDGE_PORT: "2" }).port).toBe(1);
    expect(live(["--bridge-port="], { GCC_BRIDGE_PORT: "2" }).port).toBe(2);
  });

  it("refuses ports outside 0 to 65535 and non-integers, naming the source", () => {
    for (const bad of ["65536", "-1", "abc", "1.5", "1e3", "0x10", "5000x"]) {
      expect(errorOf([`--bridge-port=${bad}`]), bad).toContain("--bridge-port");
      expect(errorOf([], { GCC_BRIDGE_PORT: bad }), bad).toContain("GCC_BRIDGE_PORT");
    }
  });

  it("--allow-origin (repeatable) and GCC_BRIDGE_ORIGINS add normalised origins after the web URL's", () => {
    expect(live(["--allow-origin", "http://127.0.0.1:5173", "--allow-origin", "https://a.example/"]).allowedOrigins).toEqual([
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "https://a.example",
    ]);
    expect(live([], { GCC_BRIDGE_ORIGINS: "http://127.0.0.1:5173, https://b.example" }).allowedOrigins).toEqual(["http://localhost:5173", "http://127.0.0.1:5173", "https://b.example"]);
    expect(live(["--allow-origin", "http://localhost:5173"]).allowedOrigins).toEqual(["http://localhost:5173"]); // no duplicates
  });

  it("refuses allowed origins that are not origins (no wildcards, no paths), naming the source", () => {
    for (const bad of ["foo", "*", "http://*.example", "http://a.example/path", "http://a.example?x", "ws://a.example", "null"]) {
      expect(errorOf([`--allow-origin=${bad}`]), bad).toContain("--allow-origin");
      expect(errorOf([], { GCC_BRIDGE_ORIGINS: bad }), bad).toContain("GCC_BRIDGE_ORIGINS");
    }
  });

  it("--no-live switches the feature off", () => {
    expect(live(["--no-live"])).toEqual({ ...LIVE, enabled: false });
  });

  it("the usage text documents every live option", () => {
    for (const word of ["--web-url", "GCC_WEB_URL", "--bridge-port", "GCC_BRIDGE_PORT", "--allow-origin", "GCC_BRIDGE_ORIGINS", "--no-live"]) {
      expect(USAGE, word).toContain(word);
    }
  });
});
