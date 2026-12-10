import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

/** The Node server (server/index.ts); the dev server sends /api to it. */
const SERVER = "http://127.0.0.1:5230";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    host: "127.0.0.1",
    strictPort: true,
    proxy: { "/api": { target: SERVER, changeOrigin: false } },
    watch: { ignored: ["**/dist/**", "**/release/**", "**/data/**"] },
  },
  preview: { host: "127.0.0.1", strictPort: true },
});
