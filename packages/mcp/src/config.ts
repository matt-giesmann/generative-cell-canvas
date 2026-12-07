import { isAbsolute, resolve } from "node:path";
import { parseArgs } from "node:util";

export interface LiveConfig {
  /** false with --no-live: the live_* tools stay registered but say the feature is off. */
  enabled: boolean;
  /** Where the link sends the user (`new URL(x).toString()` form). Comes from configuration, never from a tool argument. */
  webUrl: string;
  /** Listener port; 0 lets the operating system pick a free one. */
  port: number;
  /** Page origins that may connect (`new URL(x).origin` strings): the web URL's own plus any --allow-origin. */
  allowedOrigins: string[];
}

export interface Config {
  /** Absolute folder `save_preset` writes into; undefined means saving is switched off. */
  presetDir: string | undefined;
  live: LiveConfig;
}

export type ParsedConfig =
  | { kind: "run"; config: Config }
  | { kind: "help" }
  | { kind: "version" }
  | { kind: "error"; message: string };

export const DEFAULT_WEB_URL = "http://localhost:5173/";

export const USAGE = `gcc-canvas-mcp: an MCP server (stdio) for Generative Cell Canvas.

Usage: gcc-canvas-mcp [--preset-dir DIR] [--web-url URL] [--bridge-port N] [--allow-origin ORIGIN] [--no-live]

Options:
  --preset-dir DIR   Folder (absolute path) that save_preset may write .gcc.json files into.
                     Also read from the GCC_PRESET_DIR environment variable; the option wins (an empty value counts as not given).
                     Without either, save_preset refuses to save.
  --web-url URL      Address of the web app that the live link (live_connect_link) points the user at, and whose origin may connect.
                     Also GCC_WEB_URL. Default ${DEFAULT_WEB_URL}
  --bridge-port N    Port (0 to 65535) the live link listens on, on 127.0.0.1 only. Also GCC_BRIDGE_PORT.
                     Default 0: the operating system picks a free port. The listener only starts when live_connect_link is first called.
  --allow-origin ORIGIN
                     Another page origin (for example http://127.0.0.1:5173) that may connect to the live link; repeatable.
                     Also GCC_BRIDGE_ORIGINS (comma separated). No wildcards. The option wins over the variable.
  --no-live          Switch the live link off: the live_* tools answer that it is off and no port is ever opened.
  -h, --help         Show this text and exit.
  -V, --version      Show the version and exit.

The server speaks the Model Context Protocol on standard input and output and logs to standard error.
It is started by an MCP host (for example: claude mcp add gcc-canvas -- node <path>/dist/mcp.js).
`;

const err = (message: string): { kind: "error"; message: string } => ({ kind: "error", message });

/** An empty value (for example an unset variable in a host's config) counts as absent, so the other source still applies. */
function pick(arg: string | undefined, env: string | undefined, argName: string, envName: string): { value: string; source: string } | undefined {
  const a = arg?.trim();
  if (a) return { value: a, source: argName };
  const e = env?.trim();
  if (e) return { value: e, source: envName };
  return undefined;
}

function parseHttpUrl(text: string): URL | undefined {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return undefined;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return undefined;
  if (url.username || url.password) return undefined;
  return url;
}

/** A page origin: scheme, host and optional port, nothing else. Returns the normalised origin. */
function parseOrigin(text: string): string | undefined {
  if (text.includes("*")) return undefined;
  const url = parseHttpUrl(text);
  if (!url || url.pathname !== "/" || url.search || url.hash) return undefined;
  return url.origin;
}

/** Read the command line and environment. Never throws; a bad setting is `{ kind: "error" }`. */
export function parseConfig(argv: string[], env: Record<string, string | undefined>): ParsedConfig {
  let values: { "preset-dir"?: string; "web-url"?: string; "bridge-port"?: string; "allow-origin"?: string[]; "no-live"?: boolean; help?: boolean; version?: boolean };
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        "preset-dir": { type: "string" },
        "web-url": { type: "string" },
        "bridge-port": { type: "string" },
        "allow-origin": { type: "string", multiple: true },
        "no-live": { type: "boolean" },
        help: { type: "boolean", short: "h" },
        version: { type: "boolean", short: "V" },
      },
      allowPositionals: false,
      strict: true,
    }));
  } catch (e) {
    return err(`${e instanceof Error ? e.message : String(e)} (try --help)`);
  }
  if (values.help) return { kind: "help" };
  if (values.version) return { kind: "version" };

  let presetDir: string | undefined;
  const dir = pick(values["preset-dir"], env.GCC_PRESET_DIR, "--preset-dir", "GCC_PRESET_DIR");
  if (dir) {
    if (!isAbsolute(dir.value)) {
      return err(`${dir.source} must be an absolute path (got '${dir.value}'); a relative path would depend on the host's working directory`);
    }
    presetDir = resolve(dir.value);
  }

  const web = pick(values["web-url"], env.GCC_WEB_URL, "--web-url", "GCC_WEB_URL");
  const webUrl = parseHttpUrl(web?.value ?? DEFAULT_WEB_URL);
  if (!webUrl) return err(`${web!.source} must be an http or https URL without credentials (got '${web!.value}')`);

  let port = 0;
  const portSetting = pick(values["bridge-port"], env.GCC_BRIDGE_PORT, "--bridge-port", "GCC_BRIDGE_PORT");
  if (portSetting) {
    const n = /^\d{1,5}$/.test(portSetting.value) ? Number(portSetting.value) : NaN;
    if (!(n >= 0 && n <= 65535)) return err(`${portSetting.source} must be a whole number from 0 to 65535 (got '${portSetting.value}')`);
    port = n;
  }

  const argOrigins = (values["allow-origin"] ?? []).map((o) => o.trim()).filter(Boolean);
  const origins =
    argOrigins.length > 0
      ? { list: argOrigins, source: "--allow-origin" }
      : { list: (env.GCC_BRIDGE_ORIGINS ?? "").split(",").map((o) => o.trim()).filter(Boolean), source: "GCC_BRIDGE_ORIGINS" };
  const allowedOrigins = [webUrl.origin];
  for (const text of origins.list) {
    const origin = parseOrigin(text);
    if (!origin) return err(`${origins.source} must hold page origins such as http://127.0.0.1:5173 (scheme, host, optional port; no path, no wildcard); got '${text}'`);
    if (!allowedOrigins.includes(origin)) allowedOrigins.push(origin);
  }

  return { kind: "run", config: { presetDir, live: { enabled: values["no-live"] !== true, webUrl: webUrl.toString(), port, allowedOrigins } } };
}
