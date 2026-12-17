import { defineConfig } from "vite";

export default defineConfig({
  // Relative asset paths, so the built `dist/` can be served from any folder.
  base: "./",
  build: {
    target: "es2022",
    // three.js is one chunk of roughly 700 kB; it loads after the page shell.
    chunkSizeWarningLimit: 1000,
  },
});
