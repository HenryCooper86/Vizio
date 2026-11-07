import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
export default defineConfig({
  plugins: [
    react(),
    {
      name: "third-party-notices",
      generateBundle() {
        this.emitFile({
          type: "asset",
          fileName: "THIRD_PARTY_NOTICES.txt",
          source: readFileSync(
            new URL("./THIRD_PARTY_NOTICES.md", import.meta.url),
            "utf8",
          ),
        });
      },
    },
  ],
  server: {
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    globals: true,
    exclude: [...configDefaults.exclude, "e2e/**"],
    // The UI tests at the part and wire caps take under a second here but
    // several seconds on CI's two-core runner, past vitest's 5 s default.
    testTimeout: 30_000,
  },
});
