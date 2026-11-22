import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { workerSource } from "./src/offline/precache";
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
    {
      // The service worker that keeps the editor for use with no connection:
      // src/offline/sw.template.js with this build's list of files, as /sw.js.
      name: "offline-worker",
      generateBundle(_options, bundle) {
        this.emitFile({
          type: "asset",
          fileName: "sw.js",
          source: workerSource(readFileSync(new URL("./src/offline/sw.template.js", import.meta.url), "utf8"), Object.keys(bundle)),
        });
      },
    },
  ],
  // Five pages: the app, and beside it the user guide, the parts reference, the
  // overview and the embed view at /guide.html, /parts.html, /welcome.html and
  // /embed.html.
  build: {
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL("./index.html", import.meta.url)),
        guide: fileURLToPath(new URL("./guide.html", import.meta.url)),
        parts: fileURLToPath(new URL("./parts.html", import.meta.url)),
        welcome: fileURLToPath(new URL("./welcome.html", import.meta.url)),
        embed: fileURLToPath(new URL("./embed.html", import.meta.url)),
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
