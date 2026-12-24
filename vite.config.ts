import { defineConfig } from "vite";

export default defineConfig({
  base: "./",
  server: {
    host: true,
    port: 5173,
    // Accept Arena preview hosts (https://{port}-{sandboxId}.e2b.app) and any
    // other proxied host — this is a fully static SPA with no sensitive routes.
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: 4173,
    allowedHosts: true,
  },
  build: {
    target: "es2020",
    outDir: "dist",
    assetsInlineLimit: 100000000,
  },
});
