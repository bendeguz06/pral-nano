/// <reference types="vitest" />
import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // Deploy under a sub-path, e.g. VITE_BASE=/pral-nano/demo/ for the personal site.
  base: loadEnv(mode, ".", "VITE_").VITE_BASE || "/",
  // fixtures/ lives one level up and is imported directly.
  server: {
    port: 5173,
    strictPort: true,
    fs: { allow: [".."] },
    // Avoid caching partial stylesheets when an editor writes in several chunks.
    watch: { awaitWriteFinish: { stabilityThreshold: 120, pollInterval: 30 } },
  },
  test: { environment: "node" },
}));
