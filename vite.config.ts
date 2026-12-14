import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  // Relative base keeps manifest/icon links working from any folder or subpath.
  base: "./",
  // The Nodara UI kit imports from "@/…" (see tsconfig paths).
  resolve: { alias: { "@": "/src" } },
  plugins: [react(), tailwindcss()],
});
