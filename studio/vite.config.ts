import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The data layer imports the original explorer's validated parser from ../web/lib
// (read-only reuse), so the dev server may read one level up.
export default defineConfig({
  plugins: [react()],
  server: { fs: { allow: [".."] } },
  build: { outDir: "dist", chunkSizeWarningLimit: 900 },
});
