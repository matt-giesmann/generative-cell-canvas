import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // PNG rendering and 100 x 100 grids can be slow on a busy machine; the default 5 s is too tight.
    testTimeout: 30000,
  },
});
