import { configDefaults, defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { workerSource } from "./src/offline/precache";
import { wiringPages } from "./src/wiring/vitePlugin";
// The assistant's document readers (src/assistant/documents): pdf.js and mammoth
// load only when a PDF or .docx is attached, so they are neither on a page's
// first load nor in the service worker's install-time list.
const pdfjsDir = fileURLToPath(new URL("./node_modules/pdfjs-dist/", import.meta.url));
const PDFJS_VERSION: string = JSON.parse(readFileSync(`${pdfjsDir}package.json`, "utf8")).version;
const CMAP_DIR = `assets/pdfjs-cmaps-${PDFJS_VERSION}/`;
const READER_MODULE = /node_modules[\\/](pdfjs-dist|mammoth|jszip|lop|bluebird|underscore|xmlbuilder|@xmldom)[\\/]|assistant[\\/]documents[\\/](readers|docxWorker)/;
export default defineConfig({
  define: { __PDFJS_VERSION__: JSON.stringify(PDFJS_VERSION) },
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
      // pdf.js's predefined CMaps (the CJK encodings Chinese datasheets use),
      // served beside the build's assets in a folder named for the version;
      // fetched only when a PDF that needs one is read, never precached.
      name: "pdfjs-cmaps",
      configureServer(server) {
        server.middlewares.use(`/${CMAP_DIR}`, (req, res, next) => {
          const name = decodeURIComponent((req.url ?? "").split("?")[0]).replace(/^\//, "");
          if (!/^[\w.-]+\.bcmap$/.test(name)) return next();
          res.setHeader("Content-Type", "application/octet-stream");
          res.end(readFileSync(`${pdfjsDir}cmaps/${name}`));
        });
      },
      generateBundle() {
        for (const name of readdirSync(`${pdfjsDir}cmaps`)) {
          if (!name.endsWith(".bcmap")) continue;
          this.emitFile({ type: "asset", fileName: `${CMAP_DIR}${name}`, source: readFileSync(`${pdfjsDir}cmaps/${name}`) });
        }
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
          source: workerSource(
            readFileSync(new URL("./src/offline/sw.template.js", import.meta.url), "utf8"),
            Object.keys(bundle).filter((name) => {
              // The .docx worker is emitted as a plain asset, so it is known by its name.
              if (/^assets\/docxWorker-/.test(name)) return false;
              // Likewise pdf.js's worker, which is emitted as a .js asset (see assetFileNames below).
              if (/^assets\/pdf\.worker\.min-/.test(name)) return false;
              const item = bundle[name];
              return !(item.type === "chunk" && Object.keys(item.modules).some((id) => READER_MODULE.test(id)));
            }),
          ),
        });
      },
    },
    // The wiring guides (R181): a static page per part and board under /wiring/,
    // written into the build once the site is, and rendered on request in dev.
    ...wiringPages(),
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
      // Named chunks for the big libraries (R176), so no file passes 500 kB and
      // a release that changes only Vizio's own code leaves them cached. Each
      // group is one library whose modules are only ever loaded together, so a
      // group never pulls a lazy module into a page that didn't ask for it:
      // React is on every page, zod wherever a design is read, and three.js
      // only behind the 3D tab (its core and its WebGL renderer are the two
      // files three ships, `three.core.js` and `three.module.js`).
      output: {
        // pdf.js's worker is a ready-made .mjs asset. The site is served with
        // nosniff, which refuses a script whose type the server doesn't say is
        // JavaScript, and a server may not map .mjs: so it is emitted as .js
        // (a module worker reads it the same). Everything else keeps Vite's default name.
        assetFileNames: (asset) => (/\.mjs$/.test(asset.names?.[0] ?? asset.name ?? "") ? "assets/[name]-[hash].js" : "assets/[name]-[hash][extname]"),
        codeSplitting: {
          groups: [
            // Not react-dom/server: only the exports use it, and they load it when asked.
            { name: "react", test: /node_modules[\\/](react|scheduler)[\\/]|node_modules[\\/]react-dom[\\/](?!.*server)/, priority: 3 },
            { name: "zod", test: /node_modules[\\/]zod[\\/]/, priority: 3 },
            { name: "three-core", test: /node_modules[\\/]three[\\/]build[\\/]three\.core/, priority: 3 },
            { name: "three", test: /node_modules[\\/]three[\\/]/, priority: 2 },
          ],
        },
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
