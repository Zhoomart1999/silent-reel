/// <reference types="vitest" />
import { defineConfig } from "vitest/config";
import { resolve } from "path";
import { fileURLToPath } from "url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@core": resolve(__dirname, "src/core"),
      "@render": resolve(__dirname, "src/render"),
      "@audio": resolve(__dirname, "src/audio"),
      "@ui": resolve(__dirname, "src/ui"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["tests/setup.ts"],
    coverage: {
      provider: "v8",
      thresholds: {
        lines: 80,
        branches: 75,
      },
    },
  },
});
