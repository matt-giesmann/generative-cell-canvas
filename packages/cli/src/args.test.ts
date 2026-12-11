import { describe, expect, it } from "vitest";
import { parseArgv } from "./args";

const usage = (argv: string[]) => {
  const r = parseArgv(argv);
  if (r.kind !== "usage-error") throw new Error(`expected a usage error, got ${JSON.stringify(r)}`);
  return r.message;
};

describe("parseArgv: top level", () => {
  it("handles help and version", () => {
    expect(parseArgv(["--help"])).toEqual({ kind: "help" });
    expect(parseArgv(["-h"])).toEqual({ kind: "help" });
    expect(parseArgv(["help"])).toEqual({ kind: "help" });
    expect(parseArgv(["help", "render"])).toEqual({ kind: "help", command: "render" });
    expect(parseArgv(["--version"])).toEqual({ kind: "version" });
    expect(parseArgv(["-V"])).toEqual({ kind: "version" });
    expect(parseArgv(["render", "--help"])).toEqual({ kind: "help", command: "render" });
    expect(parseArgv(["list", "-h"])).toEqual({ kind: "help", command: "list" });
  });

  it("reports a missing or unknown command", () => {
    expect(usage([])).toBe("missing command (render, validate or list)");
    expect(usage(["paint"])).toBe("unknown command 'paint' (use render, validate or list)");
  });
});

describe("parseArgv: render", () => {
  it("parses a single render with every option", () => {
    expect(parseArgv(["render", "a.json", "-o", "out.PNG", "--width", "2160", "--transparent", "--seed", "7", "--force", "--max-cell-layers", "5000"])).toEqual({
      kind: "render",
      inputs: ["a.json"],
      presets: [],
      output: "out.PNG",
      outDir: undefined,
      format: "png",
      width: 2160,
      transparent: true,
      seed: 7,
      force: true,
      maxCellLayers: 5000,
    });
  });

  it("takes the format from the extension, and from --format when there is none", () => {
    expect(parseArgv(["render", "a.json", "-o", "x.svg"])).toMatchObject({ format: "svg" });
    expect(parseArgv(["render", "a.json", "-o", "-", "--format", "svg"])).toMatchObject({ output: "-", format: "svg" });
    expect(parseArgv(["render", "a.json", "-o", "image", "--format", "png"])).toMatchObject({ format: "png" });
    expect(parseArgv(["render", "a.json", "-o", "x.png", "--format", "png"])).toMatchObject({ format: "png" });
  });

  it("accepts stdin, shipped presets (repeatable) and several inputs", () => {
    expect(parseArgv(["render", "-", "-o", "x.png"])).toMatchObject({ inputs: ["-"] });
    expect(parseArgv(["render", "--preset", "honeycomb-flat", "-o", "x.svg"])).toMatchObject({ inputs: [], presets: ["honeycomb-flat"] });
    expect(parseArgv(["render", "--preset", "a", "--preset", "b", "--out-dir", "d"])).toMatchObject({ presets: ["a", "b"], outDir: "d", format: "png" });
    expect(parseArgv(["render", "a.json", "dir", "--out-dir", "d", "--format", "svg"])).toMatchObject({ inputs: ["a.json", "dir"], format: "svg" });
  });

  it("accepts a negative seed only in the = form", () => {
    expect(parseArgv(["render", "a.json", "-o", "x.png", "--seed=-5"])).toMatchObject({ seed: -5 });
    expect(parseArgv(["render", "a.json", "-o", "x.png", "--seed", "1.5e2"])).toMatchObject({ seed: 150 });
    expect(usage(["render", "a.json", "-o", "x.png", "--seed", "-5"])).toBe(
      "option '--seed' needs a value; a value that starts with a dash must be written --seed=-5"
    );
  });

  it("accepts only whole seeds in the 32-bit range (noise truncates to 32 bits)", () => {
    const message = (v: string) => usage(["render", "a.json", "-o", "x.png", `--seed=${v}`]);
    const range = "--seed must be a whole number from -2147483648 to 2147483647";
    expect(message("1.5")).toBe(`${range} (got 1.5)`);
    expect(message("4294967297")).toBe(`${range} (got 4294967297)`);
    expect(message("-2147483649")).toBe(`${range} (got -2147483649)`);
    expect(parseArgv(["render", "a.json", "-o", "x.png", "--seed=2147483647"])).toMatchObject({ seed: 2147483647 });
    expect(parseArgv(["render", "a.json", "-o", "x.png", "--seed=-2147483648"])).toMatchObject({ seed: -2147483648 });
  });

  it("rejects bad or conflicting arguments", () => {
    expect(usage(["render", "-o", "x.png"])).toBe("render needs an input: a preset file, a directory, '-' for stdin, or --preset NAME");
    expect(usage(["render", "a.json"])).toBe("render needs an output: -o FILE (.png or .svg) or --out-dir DIR");
    expect(usage(["render", "a.json", "-o", "x.png", "--out-dir", "d"])).toBe("use either -o or --out-dir, not both");
    expect(usage(["render", "a.json", "b.json", "-o", "x.png"])).toBe("-o takes exactly one input; use --out-dir to render several");
    expect(usage(["render", "-", "b.json", "--out-dir", "d"])).toBe("'-' (stdin) cannot be combined with other inputs");
    expect(usage(["render", "a.json", "-o", "x.json"])).toBe("the output file must end in .png or .svg (got 'x.json'); or give --format");
    expect(usage(["render", "a.json", "-o", "-"])).toBe("-o - (stdout) needs --format png or --format svg");
    expect(usage(["render", "a.json", "-o", "x.png", "--format", "svg"])).toBe("--format svg conflicts with the output file extension .png");
    expect(usage(["render", "a.json", "-o", "x.png", "--format", "gif"])).toBe("--format must be png or svg (got 'gif')");
    expect(usage(["render", "a.json", "-o", "x.png", "--width", "abc"])).toBe("--width must be a whole number (got 'abc')");
    expect(usage(["render", "a.json", "-o", "x.png", "--width", "0"])).toBe("--width must be from 1 to 100000 (got 0)");
    expect(usage(["render", "a.json", "-o", "x.png", "--width", "100001"])).toBe("--width must be from 1 to 100000 (got 100001)");
    expect(usage(["render", "a.json", "-o", "x.png", "--seed", "abc"])).toBe("--seed must be a number (got 'abc')");
    expect(usage(["render", "a.json", "-o", "x.png", "--max-cell-layers", "5000000"])).toBe("--max-cell-layers must be from 1 to 1500000 (got 5000000)");
    expect(usage(["render", "a.json", "-o", "x.png", "--colour", "red"])).toContain("--colour");
    expect(usage(["render", "a.json", "-o"])).toContain("-o");
  });
});

describe("parseArgv: validate", () => {
  it("takes exactly one input and an optional --json", () => {
    expect(parseArgv(["validate", "a.json"])).toEqual({ kind: "validate", input: "a.json", json: false });
    expect(parseArgv(["validate", "-", "--json"])).toEqual({ kind: "validate", input: "-", json: true });
    expect(usage(["validate"])).toBe("validate needs one preset file (or '-' for stdin)");
    expect(usage(["validate", "a.json", "b.json"])).toBe("validate takes exactly one file");
    expect(usage(["validate", "a.json", "--width", "5"])).toContain("--width");
  });
});

describe("parseArgv: list", () => {
  it("takes one topic and an optional --json", () => {
    for (const topic of ["presets", "functions", "variables", "constants", "properties", "shapes"]) {
      expect(parseArgv(["list", topic])).toEqual({ kind: "list", topic, json: false });
    }
    expect(parseArgv(["list", "shapes", "--json"])).toEqual({ kind: "list", topic: "shapes", json: true });
    expect(usage(["list"])).toBe("list needs a topic: presets, functions, variables, constants, properties or shapes");
    expect(usage(["list", "colours"])).toBe("unknown list topic 'colours' (use presets, functions, variables, constants, properties or shapes)");
    expect(usage(["list", "shapes", "functions"])).toBe("list takes exactly one topic");
  });
});
