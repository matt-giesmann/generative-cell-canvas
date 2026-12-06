import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Some tests build 100 x 100 grids or large SVGs. Under heavy machine load the default 5 s can be too tight.
    testTimeout: 30000,
  },
});
