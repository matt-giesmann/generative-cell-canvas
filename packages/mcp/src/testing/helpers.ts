import { spawn } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Client } from "@modelcontextprotocol/client";
import { getDefaultEnvironment, StdioClientTransport } from "@modelcontextprotocol/client/stdio";

/** The bundle the build step writes; the spawn tests run it with the current Node binary. */
export const MCP_PATH = fileURLToPath(new URL("../../dist/mcp.js", import.meta.url));

export async function makeTempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "gcc-mcp-"));
}

/**
 * Whether this machine lets the tests create a link of that kind: "file" is a file symlink (needs a privilege on
 * Windows), "junction" a directory junction (needs none on Windows; a plain directory symlink elsewhere). Used with
 * `it.skipIf(!ok)` so a skipped link test shows up as skipped instead of passing silently.
 */
export async function canLink(kind: "file" | "junction"): Promise<boolean> {
  const dir = await makeTempDir();
  try {
    await mkdir(join(dir, "target"));
    await writeFile(join(dir, "file.txt"), "x");
    if (kind === "junction") await symlink(join(dir, "target"), join(dir, "link"), "junction");
    else await symlink(join(dir, "file.txt"), join(dir, "link"));
    return true;
  } catch {
    return false;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export interface Connected {
  client: Client;
  /** Everything the server wrote to stderr so far. */
  stderr(): string;
  close(): Promise<void>;
}

/** Start the built server as a child process and connect an SDK client to it over stdio. */
export async function connect(opts: { args?: string[]; env?: Record<string, string>; cwd?: string } = {}): Promise<Connected> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [MCP_PATH, ...(opts.args ?? [])],
    env: { ...getDefaultEnvironment(), ...opts.env },
    cwd: opts.cwd,
    stderr: "pipe",
  });
  const chunks: string[] = [];
  transport.stderr?.on("data", (c: Buffer | string) => chunks.push(String(c)));
  const client = new Client({ name: "gcc-test-client", version: "0.0.0" });
  await client.connect(transport);
  return { client, stderr: () => chunks.join(""), close: () => client.close() };
}

export interface RawSession {
  /** Send one JSON-RPC message (a line). */
  send(message: unknown): void;
  /** Resolves with the next JSON-RPC response whose `id` matches (after reading and recording every stdout line). */
  response(id: number): Promise<Record<string, unknown>>;
  /** Every raw stdout line seen so far. */
  lines(): string[];
  stderr(): string;
  /** Close stdin and wait for the process to exit; resolves with the exit code. */
  end(): Promise<number>;
  kill(): void;
}

/** Talk to the built server with hand-written JSON-RPC lines, to inspect exactly what is on stdout. */
export function rawSession(opts: { args?: string[]; env?: Record<string, string> } = {}): RawSession {
  const child = spawn(process.execPath, [MCP_PATH, ...(opts.args ?? [])], {
    windowsHide: true,
    stdio: ["pipe", "pipe", "pipe"],
    env: { ...getDefaultEnvironment(), ...opts.env },
  });
  const lines: string[] = [];
  const err: Buffer[] = [];
  let pending = "";
  const waiting = new Map<number, (m: Record<string, unknown>) => void>();
  const seen = new Map<number, Record<string, unknown>>();
  child.stdout.on("data", (chunk: Buffer) => {
    pending += chunk.toString("utf8");
    let nl: number;
    while ((nl = pending.indexOf("\n")) >= 0) {
      const line = pending.slice(0, nl).replace(/\r$/, "");
      pending = pending.slice(nl + 1);
      if (line === "") continue;
      lines.push(line);
      try {
        const message = JSON.parse(line) as Record<string, unknown>;
        if (typeof message.id === "number") {
          seen.set(message.id, message);
          waiting.get(message.id)?.(message);
        }
      } catch {
        // not JSON: the test that looks at lines() reports it
      }
    }
  });
  child.stderr.on("data", (c: Buffer) => err.push(c));
  child.stdin.on("error", () => undefined);
  return {
    send: (message) => void child.stdin.write(`${JSON.stringify(message)}\n`),
    response: (id) =>
      new Promise((resolve) => {
        const have = seen.get(id);
        if (have) resolve(have);
        else waiting.set(id, resolve);
      }),
    lines: () => lines,
    stderr: () => Buffer.concat(err).toString("utf8"),
    end: () =>
      new Promise((resolve) => {
        child.on("close", (code) => resolve(code ?? -1));
        child.stdin.end();
      }),
    kill: () => void child.kill(),
  };
}
