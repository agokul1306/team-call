import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
export default defineConfig(({ mode }) => ({
  base: "./",
  define: { __BUILD__: Number(process.env.GITHUB_RUN_NUMBER ?? 0) },
  plugins: mode === "demo" ? [react(), viteSingleFile()] : [react()],
  build: mode === "demo" ? { outDir: "dist-demo", copyPublicDir: false, assetsInlineLimit: 1e8 } : {},
}));
