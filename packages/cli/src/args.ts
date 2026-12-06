import { parseArgs } from "node:util";
import { PRESET_LIMITS } from "@gcc/core";
import { checkSeed, MAX_RENDER_WIDTH, MAX_SEED, MIN_RENDER_WIDTH, MIN_SEED } from "@gcc/node";

export type CommandName = "render" | "validate" | "list";
const COMMANDS: readonly CommandName[] = ["render", "validate", "list"];

export const LIST_TOPICS = ["presets", "functions", "variables", "constants", "properties", "shapes"] as const;
export type ListTopic = (typeof LIST_TOPICS)[number];

export interface RenderArgs {
  kind: "render";
  /** Files, directories, or "-" for stdin. */
  inputs: string[];
  /** Shipped preset names (slug or full name). */
  presets: string[];
  /** Single mode: the file to write, or "-" for stdout. Exactly one of `output` and `outDir` is set. */
  output: string | undefined;
  /** Batch mode: the directory to write into. */
  outDir: string | undefined;
  format: "png" | "svg";
  width: number | undefined;
  transparent: boolean;
  seed: number | undefined;
  force: boolean;
  maxCellLayers: number | undefined;
}
export interface ValidateArgs { kind: "validate"; input: string; json: boolean }
export interface ListArgs { kind: "list"; topic: ListTopic; json: boolean }

export type ParsedArgs =
  | RenderArgs
  | ValidateArgs
  | ListArgs
  | { kind: "help"; command?: CommandName }
  | { kind: "version" }
  | { kind: "usage-error"; message: string; command?: CommandName };

type Parsed<T> = { ok: true; value: T } | { ok: false; message: string };

const WHOLE = /^\d+$/;
const NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

function parseWhole(flag: string, text: string, min: number, max: number): Parsed<number> {
  if (!WHOLE.test(text)) return { ok: false, message: `${flag} must be a whole number (got '${text}')` };
  const n = Number(text);
  if (n < min || n > max) return { ok: false, message: `${flag} must be from ${min} to ${max} (got ${n})` };
  return { ok: true, value: n };
}

function parseSeed(text: string): Parsed<number> {
  const t = text.trim();
  const n = Number(t);
  if (!NUMBER.test(t) || !Number.isFinite(n)) return { ok: false, message: `--seed must be a number (got '${text}')` };
  if (checkSeed(n)) return { ok: false, message: `--seed must be a whole number from ${MIN_SEED} to ${MAX_SEED} (got ${text})` };
  return { ok: true, value: n };
}

const usageError = (message: string, command?: CommandName): ParsedArgs => ({ kind: "usage-error", message, command });

const RENDER_OPTIONS = {
  output: { type: "string", short: "o" },
  "out-dir": { type: "string" },
  format: { type: "string" },
  width: { type: "string" },
  transparent: { type: "boolean" },
  seed: { type: "string" },
  force: { type: "boolean" },
  preset: { type: "string", multiple: true },
  "max-cell-layers": { type: "string" },
  help: { type: "boolean", short: "h" },
} as const;

function parseRender(args: string[]): ParsedArgs {
  const { values, positionals } = parseArgs({ args, options: RENDER_OPTIONS, allowPositionals: true, strict: true });
  if (values.help) return { kind: "help", command: "render" };
  const bad = (message: string) => usageError(message, "render");
  const presets = values.preset ?? [];
  const inputs = positionals;
  if (inputs.length + presets.length === 0) return bad("render needs an input: a preset file, a directory, '-' for stdin, or --preset NAME");
  if (inputs.includes("-") && inputs.length + presets.length > 1) return bad("'-' (stdin) cannot be combined with other inputs");
  const output = values.output;
  const outDir = values["out-dir"];
  if (output !== undefined && outDir !== undefined) return bad("use either -o or --out-dir, not both");
  if (output === undefined && outDir === undefined) return bad("render needs an output: -o FILE (.png or .svg) or --out-dir DIR");
  if (output !== undefined && inputs.length + presets.length > 1) return bad("-o takes exactly one input; use --out-dir to render several");

  let format: "png" | "svg" | undefined;
  if (values.format !== undefined) {
    if (values.format !== "png" && values.format !== "svg") return bad(`--format must be png or svg (got '${values.format}')`);
    format = values.format;
  }
  if (output !== undefined) {
    const match = /\.(png|svg)$/i.exec(output);
    const fromName = match ? (match[1].toLowerCase() as "png" | "svg") : undefined;
    if (fromName && format && fromName !== format) return bad(`--format ${format} conflicts with the output file extension .${fromName}`);
    format = fromName ?? format;
    if (format === undefined) {
      return bad(output === "-" ? "-o - (stdout) needs --format png or --format svg" : `the output file must end in .png or .svg (got '${output}'); or give --format`);
    }
  }

  let width: number | undefined;
  if (values.width !== undefined) {
    const w = parseWhole("--width", values.width, MIN_RENDER_WIDTH, MAX_RENDER_WIDTH);
    if (!w.ok) return bad(w.message);
    width = w.value;
  }
  let seed: number | undefined;
  if (values.seed !== undefined) {
    const s = parseSeed(values.seed);
    if (!s.ok) return bad(s.message);
    seed = s.value;
  }
  let maxCellLayers: number | undefined;
  if (values["max-cell-layers"] !== undefined) {
    const m = parseWhole("--max-cell-layers", values["max-cell-layers"], 1, PRESET_LIMITS.cellLayers);
    if (!m.ok) return bad(m.message);
    maxCellLayers = m.value;
  }
  return {
    kind: "render",
    inputs,
    presets,
    output,
    outDir,
    format: format ?? "png",
    width,
    transparent: values.transparent === true,
    seed,
    force: values.force === true,
    maxCellLayers,
  };
}

function parseValidate(args: string[]): ParsedArgs {
  const { values, positionals } = parseArgs({
    args,
    options: { json: { type: "boolean" }, help: { type: "boolean", short: "h" } },
    allowPositionals: true,
    strict: true,
  });
  if (values.help) return { kind: "help", command: "validate" };
  if (positionals.length === 0) return usageError("validate needs one preset file (or '-' for stdin)", "validate");
  if (positionals.length > 1) return usageError("validate takes exactly one file", "validate");
  return { kind: "validate", input: positionals[0], json: values.json === true };
}

function parseList(args: string[]): ParsedArgs {
  const { values, positionals } = parseArgs({
    args,
    options: { json: { type: "boolean" }, help: { type: "boolean", short: "h" } },
    allowPositionals: true,
    strict: true,
  });
  if (values.help) return { kind: "help", command: "list" };
  const topics = LIST_TOPICS.join(", ").replace(/, ([a-z]+)$/, " or $1");
  if (positionals.length === 0) return usageError(`list needs a topic: ${topics}`, "list");
  if (positionals.length > 1) return usageError("list takes exactly one topic", "list");
  const topic = positionals[0] as ListTopic;
  if (!LIST_TOPICS.includes(topic)) return usageError(`unknown list topic '${positionals[0]}' (use ${topics})`, "list");
  return { kind: "list", topic, json: values.json === true };
}

/**
 * One line from Node's parseArgs message. For `--seed -5` Node gives three lines: "Option '--seed' argument is
 * ambiguous.", "Did you forget to specify the option argument for '--seed'?" and "To specify an option argument
 * starting with a dash use '--seed=-XYZ'."; that is replaced by one shorter line with the same advice.
 */
function cleanParseMessage(message: string): string {
  const ambiguous = /^Option '(--?[\w-]+)' argument is ambiguous/.exec(message);
  if (ambiguous) return `option '${ambiguous[1]}' needs a value; a value that starts with a dash must be written ${ambiguous[1]}=-5`;
  return message.split(/\r?\n/)[0];
}

/** Turn the arguments after the program name into a command, or a usage error. Never throws for bad input. */
export function parseArgv(argv: string[]): ParsedArgs {
  const [first, ...rest] = argv;
  if (first === undefined) return usageError("missing command (render, validate or list)");
  if (first === "--help" || first === "-h") return { kind: "help" };
  if (first === "--version" || first === "-V") return { kind: "version" };
  if (first === "help") {
    const topic = COMMANDS.find((c) => c === rest[0]);
    return topic ? { kind: "help", command: topic } : { kind: "help" };
  }
  const command = COMMANDS.find((c) => c === first);
  if (!command) return usageError(`unknown command '${first}' (use render, validate or list)`);
  try {
    if (command === "render") return parseRender(rest);
    if (command === "validate") return parseValidate(rest);
    return parseList(rest);
  } catch (err) {
    const code = (err as { code?: unknown } | null)?.code;
    if (typeof code === "string" && code.startsWith("ERR_PARSE_ARGS")) {
      return usageError(cleanParseMessage((err as Error).message), command);
    }
    throw err;
  }
}
