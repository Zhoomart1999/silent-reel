import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";
import { fileURLToPath } from "url";

const __dirname = fileURLToPath(new URL(".", import.meta.url));

export default defineConfig({
  base: "/silent-reel/",
  plugins: [react()],
  resolve: {
    alias: {
      "@core": resolve(__dirname, "src/core"),
      "@render": resolve(__dirname, "src/render"),
      "@audio": resolve(__dirname, "src/audio"),
      "@ui": resolve(__dirname, "src/ui"),
    },
  },
  worker: {
    format: "es",
  },
});
