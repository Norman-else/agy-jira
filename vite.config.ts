import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";

export default defineConfig({
  root: "src/app",
  plugins: [react(), viteSingleFile()],
  build: {
    outDir: "../../dist",
    emptyOutDir: false,
    target: "es2022",
    assetsInlineLimit: 100_000_000,
    rollupOptions: {
      input: "src/app/app.html",
    },
  },
});
