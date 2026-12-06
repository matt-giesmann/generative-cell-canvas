#!/usr/bin/env node
import "./stdoutGuard"; // must stay first: sends the console's output methods to standard error before anything else loads
import { main } from "./main";

for (const event of ["uncaughtException", "unhandledRejection"] as const) {
  process.on(event, (err) => {
    process.stderr.write(`gcc-canvas-mcp: ${event}: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`);
    process.exit(1);
  });
}

const code = main(process.argv.slice(2), process.env);
if (code !== null) process.exitCode = code;
