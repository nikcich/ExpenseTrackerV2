import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tsconfigPaths from "vite-tsconfig-paths";
import path from "node:path";
import fs from "node:fs";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

function emitIndexHtml(): Plugin {
  return {
    name: "web-emit-index-html",
    closeBundle() {
      const outDir = path.resolve(here, "dist-web");
      const webHtml = path.join(outDir, "web.html");
      if (fs.existsSync(webHtml)) {
        fs.renameSync(webHtml, path.join(outDir, "index.html"));
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), tsconfigPaths(), emitIndexHtml()],

  css: {
    preprocessorOptions: {
      scss: { loadPaths: [path.resolve(here, "src/styles")] },
    },
  },

  base: "./",

  define: {
    __DEMO_USE_HASH_ROUTER__: JSON.stringify(true),
    __APP_VERSION__: JSON.stringify(
      JSON.parse(fs.readFileSync(path.resolve(here, "package.json"), "utf8")).version,
    ),
  },

  server: {
    port: 1421,
    proxy: {
      "/api": { target: process.env.API_TARGET ?? "http://localhost:8080", changeOrigin: false },
    },
  },

  build: {
    outDir: "dist-web",
    emptyOutDir: true,
    chunkSizeWarningLimit: 1500,
    rollupOptions: {
      input: path.resolve(here, "web.html"),
    },
  },

  resolve: {
    alias: {
      "@tauri-apps/api/core": path.resolve(here, "src/demo/shim-core.ts"),
      "@tauri-apps/api/event": path.resolve(here, "src/demo/shim-event.ts"),
      "@tauri-apps/plugin-dialog": path.resolve(here, "src/demo/shim-dialog.ts"),
      "@tauri-apps/plugin-opener": path.resolve(here, "src/demo/shim-opener.ts"),
      "@tauri-apps/plugin-updater": path.resolve(here, "src/demo/shim-updater.ts"),
      "@tauri-apps/plugin-process": path.resolve(here, "src/demo/shim-process.ts"),
    },
  },
});
