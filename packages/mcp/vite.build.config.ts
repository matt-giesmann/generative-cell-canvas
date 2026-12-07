import { defineConfig } from "vite";

// One ESM file for Node 22. Core, mathjs, zod and @gcc/node are bundled from source (they export raw .ts). The
// native canvas module and the MCP SDK packages stay external and are resolved from node_modules at run time.
// The `#!/usr/bin/env node` line comes from the entry file (src/mcp.ts): do not add a `banner`.
export default defineConfig({
  ssr: { noExternal: true, external: ["@napi-rs/canvas"], target: "node" },
  build: {
    ssr: "src/mcp.ts",
    target: "node22",
    outDir: "dist",
    emptyOutDir: true,
    minify: false,
    sourcemap: false,
    rollupOptions: {
      // ssr.external takes plain names only; the SDK has several subpaths (/stdio, ...), hence a pattern here.
      // ws is a CommonJS package with optional native requires: it stays external too (a runtime dependency of this package).
      external: [/^@modelcontextprotocol\//, /^ws$/],
      output: { format: "es", entryFileNames: "mcp.js" },
    },
  },
});
