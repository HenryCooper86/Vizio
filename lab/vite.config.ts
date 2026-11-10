// The companion's bundle: Vite's SSR build of lab/src/main.ts into one ES
// module for Node 22, lab/dist/companion.mjs. The app's own modules (the
// catalog, the checks, the device models, zod) are bundled in; `ws` and
// `node-pty` stay outside, installed beside the bundle in the image, because
// node-pty is a native addon built for the image's platform.
//
// The AVR worker (lab/src/avr/worker.ts, a worker thread owning an emulated
// Uno or Nano) is a second, self-contained bundle beside it,
// lab/dist/avr-worker.mjs, with avr8js and the device models in it. It is
// built after the companion by a second build rather than as a second input,
// so neither file needs a shared chunk next to it.

import { builtinModules } from "node:module";
import { fileURLToPath } from "node:url";
import { build, defineConfig, type Plugin } from "vite";

const here = fileURLToPath(new URL(".", import.meta.url));
const outDir = fileURLToPath(new URL("./dist", import.meta.url));
const external = ["ws", "node-pty", ...builtinModules, ...builtinModules.map((m) => `node:${m}`)];

function avrWorker(): Plugin {
  return {
    name: "vizio-avr-worker",
    apply: "build",
    async closeBundle() {
      await build({
        configFile: false,
        root: here,
        publicDir: false,
        logLevel: "warn",
        ssr: { target: "node", noExternal: true },
        build: {
          ssr: fileURLToPath(new URL("./src/avr/worker.ts", import.meta.url)),
          outDir,
          emptyOutDir: false,
          target: "node22",
          minify: false,
          sourcemap: false,
          rollupOptions: {
            external: [...builtinModules, ...builtinModules.map((m) => `node:${m}`)],
            output: { entryFileNames: "avr-worker.mjs", format: "es" },
          },
        },
      });
    },
  };
}

export default defineConfig({
  root: here,
  publicDir: false,
  logLevel: "warn",
  plugins: [avrWorker()],
  ssr: {
    target: "node",
    noExternal: true,
    external: ["ws", "node-pty"],
  },
  build: {
    ssr: fileURLToPath(new URL("./src/main.ts", import.meta.url)),
    outDir,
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
