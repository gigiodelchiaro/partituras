import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath, URL } from "node:url";

export default defineConfig({
  plugins: [vue(), tailwindcss()],
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  // Keep Verovio's ~3 MB WASM out of dev pre-bundling; it loads lazily on demand.
  optimizeDeps: { exclude: ["verovio"] },
  server: {
    port: 5173,
    // Dev: proxy API calls to the Bun server so cookies share an origin.
    proxy: {
      "/api": { target: "http://localhost:3000", changeOrigin: true },
    },
  },
});
