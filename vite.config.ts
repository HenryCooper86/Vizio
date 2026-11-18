import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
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
  // Four pages: the app, and beside it the user guide, the parts reference and
  // the overview at /guide.html, /parts.html and /welcome.html.
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        guide: fileURLToPath(new URL("./guide.html", import.meta.url)),
        parts: fileURLToPath(new URL("./parts.html", import.meta.url)),
        welcome: fileURLToPath(new URL("./welcome.html", import.meta.url)),
      },
    },
  },
  // The console's MicroPython worker (src/sim/mpy/worker.ts) is a module
  // worker: the port's glue uses top-level await, which an iife can't hold.
  worker: { format: "es" },
  // Pre-bundled at dev start: found only when the worker first loads, it
  // would otherwise make the dev server reload the page that opened it.
  // The same for the 3D tab's three.js and MuJoCo (src/sim3d).
  optimizeDeps: {
    include: [
      "@micropython/micropython-webassembly-pyscript/micropython.mjs",
      "three",
      "three/examples/jsm/controls/OrbitControls.js",
      "@mujoco/mujoco",
    ],
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  test: {
    environment: "jsdom",
    setupFiles: "./src/test/setup.ts",
    globals: true,
    exclude: [...configDefaults.exclude, "e2e/**", ".claude/**"],
    // The UI tests at the part and wire caps take under a second here but
    // several seconds on CI's two-core runner, past vitest's 5 s default.
    testTimeout: 30_000,
  },
});
