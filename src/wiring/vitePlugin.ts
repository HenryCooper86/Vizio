// The wiring guides in the build and in the dev server (R181).
//
// Build: once the site is written, the page renderer (prerender.ts) is bundled
// for Node by a second, small build into node_modules/.vizio-wiring and run on
// the output folder, so `vite build` alone gives a whole site.
// Dev: /wiring/… is rendered on request from the source, so a page can be read
// and changed without a build.

import { builtinModules } from "node:module";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { build, type Plugin } from "vite";

export function wiringPages(): Plugin[] {
  let root = process.cwd();
  let outDir = "dist";
  let site = true;
  return [
    {
      name: "wiring-pages",
      apply: "build",
      configResolved(config) {
        root = config.root;
        outDir = resolve(config.root, config.build.outDir);
        // Only the site's own build: not a bundle for Node, such as this plugin's.
        site = !config.build.ssr;
      },
      async closeBundle(error) {
        if (!site || error) return;
        const work = join(root, "node_modules", ".vizio-wiring");
        await build({
          configFile: false,
          root,
          publicDir: false,
          logLevel: "warn",
          build: {
            ssr: join(root, "src/wiring/prerender.ts"),
            outDir: work,
            emptyOutDir: true,
            target: "node22",
            minify: false,
            rollupOptions: {
              external: [...builtinModules, ...builtinModules.map((m) => `node:${m}`)],
              output: { entryFileNames: "prerender.mjs", format: "es" },
            },
          },
        });
        const { prerender } = (await import(`${pathToFileURL(join(work, "prerender.mjs")).href}?t=${Date.now()}`)) as typeof import("./prerender");
        const { files, bytes } = await prerender(outDir);
        console.log(`wiring guides: ${files} files, ${(bytes / 1e6).toFixed(1)} MB, added to the sitemap`);
      },
    },
    {
      name: "wiring-pages-dev",
      apply: "serve",
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (!req.url || !/^\/wiring(\/|$|\?)/.test(req.url)) return next();
          server
            .ssrLoadModule("/src/wiring/site.ts")
            .then((mod) => (mod as typeof import("./site")).wiringFile(req.url!, ["/src/styles.css", "/src/guide/page.css"]))
            .then((file) => {
              if (!file) return next();
              res.statusCode = 200;
              res.setHeader("Content-Type", `${file.type}; charset=utf-8`);
              res.end(file.body);
            })
            .catch(next);
        });
      },
    },
  ];
}
