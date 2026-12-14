/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // fixtures/ lives one level up and is imported directly.
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [".."] },
    // Avoid caching partial stylesheets when an editor writes in several chunks.
    watch: { awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 30 } },
  },
  test: { environment: "node" },
});
