import { fileURLToPath } from "node:url";
import { build } from "vite";

/** Vitest globalSetup: bundle the server into dist/mcp.js before any test runs. */
export default async function setup(): Promise<void> {
  await build({
    root: fileURLToPath(new URL("../..", import.meta.url)),
    configFile: fileURLToPath(new URL("../../vite.build.config.ts", import.meta.url)),
    logLevel: "warn",
  });
}
