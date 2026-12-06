import { spawn } from "node:child_process";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Io } from "../io";

/** The bundle the build step writes; the spawn tests run it with the current Node binary. */
export const CLI_PATH = fileURLToPath(new URL("../../dist/cli.js", import.meta.url));

export async function makeTempDir(): Promise<string> {
  return mkdtemp(join(tmpdir(), "gcc-cli-"));
}

export interface TestIo {
  io: Io;
  stdout(): Buffer;
  stdoutText(): string;
  stderr(): string;
}

/** An `Io` that records what is written and serves `stdin` from memory. */
export function createTestIo(opts: { stdin?: string | Uint8Array; cwd?: string; stdoutIsTty?: boolean } = {}): TestIo {
  const out: Buffer[] = [];
  const err: string[] = [];
  const io: Io = {
    cwd: opts.cwd ?? process.cwd(),
    stdoutIsTty: opts.stdoutIsTty ?? false,
    stdin: async () => Buffer.from(opts.stdin ?? ""),
    stdout: { write: async (data) => void out.push(typeof data === "string" ? Buffer.from(data, "utf8") : Buffer.from(data)) },
    stderr: { write: async (data) => void err.push(typeof data === "string" ? data : Buffer.from(data).toString("utf8")) },
  };
  return { io, stdout: () => Buffer.concat(out), stdoutText: () => Buffer.concat(out).toString("utf8"), stderr: () => err.join("") };
}

export interface CliRun {
  code: number;
  stdout: Buffer;
  stderr: string;
}

/** Run the built CLI in a child process and collect its exit code and output. */
export function runCli(args: string[], opts: { stdin?: string | Uint8Array; cwd?: string } = {}): Promise<CliRun> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [CLI_PATH, ...args], { cwd: opts.cwd, windowsHide: true, stdio: ["pipe", "pipe", "pipe"] });
    const out: Buffer[] = [];
    const err: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => out.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => err.push(chunk));
    child.on("error", reject);
    child.on("close", (code) => resolve({ code: code ?? -1, stdout: Buffer.concat(out), stderr: Buffer.concat(err).toString("utf8") }));
    child.stdin.on("error", () => undefined);
    child.stdin.end(opts.stdin);
  });
}
