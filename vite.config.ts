import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { readFileSync } from "node:fs";

/** The Node server (server/index.ts); the dev server sends /api to it. */
const SERVER = "http://127.0.0.1:5230";

/** The version in package.json, the one version source; shown in Settings (src/appVersion.d.ts). */
const VERSION = (JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8")) as { version: string }).version;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  define: { __APP_VERSION__: JSON.stringify(VERSION) },
  server: {
    host: "127.0.0.1",
    strictPort: true,
    proxy: { "/api": { target: SERVER, changeOrigin: false } },
    watch: { ignored: ["**/dist/**", "**/release/**", "**/data/**"] },
  },
  preview: { host: "127.0.0.1", strictPort: true },
});
