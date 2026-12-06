import { isAbsolute, resolve } from "node:path";
import { parseArgs } from "node:util";

export interface Config {
  /** Absolute folder `save_preset` writes into; undefined means saving is switched off. */
  presetDir: string | undefined;
}

export type ParsedConfig =
  | { kind: "run"; config: Config }
  | { kind: "help" }
  | { kind: "version" }
  | { kind: "error"; message: string };

export const USAGE = `gcc-canvas-mcp: an MCP server (stdio) for Generative Cell Canvas.

Usage: gcc-canvas-mcp [--preset-dir DIR]

Options:
  --preset-dir DIR   Folder (absolute path) that save_preset may write .gcc.json files into.
                     Also read from the GCC_PRESET_DIR environment variable; the option wins (an empty value counts as not given).
                     Without either, save_preset refuses to save.
  -h, --help         Show this text and exit.
  -V, --version      Show the version and exit.

The server speaks the Model Context Protocol on standard input and output and logs to standard error.
It is started by an MCP host (for example: claude mcp add gcc-canvas -- node <path>/dist/mcp.js).
`;

/** Read the command line and environment. Never throws; a bad setting is `{ kind: "error" }`. */
export function parseConfig(argv: string[], env: Record<string, string | undefined>): ParsedConfig {
  let values: { "preset-dir"?: string; help?: boolean; version?: boolean };
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        "preset-dir": { type: "string" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "V" },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (err) {
    return { kind: "error", message: `${err instanceof Error ? err.message : String(err)} (try --help)` };
  }
  if (values.help) return { kind: "help" };
  if (values.version) return { kind: "version" };

  // An empty --preset-dir (for example an unset variable in a host's config) counts as absent, so the environment still applies.
  const fromArg = values["preset-dir"]?.trim() || undefined;
  const source = fromArg !== undefined ? "--preset-dir" : "GCC_PRESET_DIR";
  const raw = (fromArg !== undefined ? fromArg : env.GCC_PRESET_DIR)?.trim();
  if (!raw) return { kind: "run", config: { presetDir: undefined } };
  if (!isAbsolute(raw)) {
    return { kind: "error", message: `${source} must be an absolute path (got '${raw}'); a relative path would depend on the host's working directory` };
  }
  return { kind: "run", config: { presetDir: resolve(raw) } };
}
