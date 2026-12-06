import { defineConfig } from "vite";

// One ESM file for Node 22. Core, mathjs, zod and @gcc/node are bundled from source; the native canvas module
// cannot be bundled and is resolved from node_modules at run time. The `#!/usr/bin/env node` line comes from
// the entry file (src/cli.ts): do not add a `banner`, the shebang would then appear twice.
export default defineConfig({
  ssr: { noExternal: true, external: ["@napi-rs/canvas"], target: "node" },
  build: {
    ssr: "src/cli.ts",
    target: "node22",
    outDir: "dist",
    emptyOutDir: true,
    minify: false,
    sourcemap: false,
    rollupOptions: { output: { format: "es", entryFileNames: "cli.js" } },
  },
});
