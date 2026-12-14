/// <reference types="vitest" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  // fixtures/ lives one level up and is imported directly.
  server: { port: 5173, strictPort: true, fs: { allow: [".."] } },
  test: { environment: "node" },
});
