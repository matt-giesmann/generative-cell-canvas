import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { Bridge } from "./bridge/bridge";
import { parseConfig, USAGE } from "./config";
import { log } from "./log";
import { createServer } from "./server";
import { installShutdown } from "./shutdown";
import { VERSION } from "./version";

/**
 * Start serving, or print help or a version, or report a bad setting. Returns the exit code to set, or `null`
 * when the server is running (the process then lives until the host closes standard input).
 */
export function main(argv: string[], env: NodeJS.ProcessEnv): number | null {
  const parsed = parseConfig(argv, env);
  switch (parsed.kind) {
    case "help":
      process.stdout.write(USAGE); // not serving: this path never carries protocol messages
      return 0;
    case "version":
      process.stdout.write(`${VERSION}\n`);
      return 0;
    case "error":
      log(`gcc-canvas-mcp: ${parsed.message}`);
      return 2;
    case "run": {
      // One bridge per process (the factory below may run more than once). It opens no port until live_connect_link asks.
      const bridge = new Bridge({ ...parsed.config.live, version: VERSION, log });
      const handle = serveStdio(() => createServer(parsed.config, { bridge }));
      installShutdown({
        stdin: process.stdin,
        proc: process,
        bridge,
        handle,
        reraise: (signal) => process.kill(process.pid, signal),
      });
      log(
        `gcc-canvas-mcp ${VERSION} ready on stdio; saving presets is ${parsed.config.presetDir ? `on (${parsed.config.presetDir})` : "off (no --preset-dir or GCC_PRESET_DIR)"}; live link is ${parsed.config.live.enabled ? "on (starts when asked)" : "off (--no-live)"}`
      );
      return null;
    }
  }
}
