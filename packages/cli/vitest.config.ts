import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    testTimeout: 30000,
    // Build dist/cli.js once before the run so the spawn tests exercise the real bundle.
    globalSetup: ["./src/testing/buildCli.ts"],
  },
});
