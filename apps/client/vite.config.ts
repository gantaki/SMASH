import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { assetVersionsPlugin } from "./assetVersions.ts";

export default defineConfig({
  // Every asset gets a version, a hash of its bytes, so the CDN can let browsers keep it (assetVersions.ts, vercel.json).
  plugins: [react(), ...assetVersionsPlugin(fileURLToPath(new URL("../../assets", import.meta.url)))],
  server: { port: 5173 },
  // Repo-level assets/ is served as-is: assets/sfx/x.mp3 → /sfx/x.mp3, assets/vfx/… → /vfx/….
  publicDir: "../../assets",
  // three.js alone is ~700 kB; split into chunks once there is more than one entry point.
  build: { chunkSizeWarningLimit: 1200 },
});
