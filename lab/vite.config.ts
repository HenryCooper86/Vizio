// The companion's bundle: Vite's SSR build of lab/src/main.ts into one ES
// module for Node 22, lab/dist/companion.mjs. The app's own modules (the
// catalog, the checks, the device models, zod) are bundled in; `ws` and
// `node-pty` stay outside, installed beside the bundle in the image, because
// node-pty is a native addon built for the image's platform.

import { builtinModules } from "node:module";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));
const external = ["ws", "node-pty", ...builtinModules, ...builtinModules.map((m) => `node:${m}`)];

export default defineConfig({
  root: here,
  publicDir: false,
  logLevel: "warn",
  ssr: {
    target: "node",
    noExternal: true,
    external: ["ws", "node-pty"],
  },
  build: {
    ssr: fileURLToPath(new URL("./src/main.ts", import.meta.url)),
    outDir: fileURLToPath(new URL("./dist", import.meta.url)),
    emptyOutDir: true,
    target: "node22",
    minify: false,
    sourcemap: false,
    rollupOptions: {
      external,
      output: { entryFileNames: "companion.mjs", format: "es" },
    },
  },
});
