// Writes the wiring guides into a built site (R181). The build's plugin
// (vitePlugin.ts) bundles this file for Node once the site is built, and calls
// it with the output folder. The pages link the stylesheets the guide page
// links, whose names carry a hash, so they are read from the built page.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { withWiringPages, wiringSite } from "./site";

/** The app's tokens and base styles, and the reference pages' shell: the two sheets of a built page a static page can use. */
export function siteStylesheets(guideHtml: string): string[] {
  const found = [...guideHtml.matchAll(/<link rel="stylesheet"[^>]*href="([^"]+)"/g)].map((m) => m[1]).filter((href) => /\/(styles|page)-[^/]+\.css$/.test(href));
  if (found.length !== 2) throw new Error(`wiring pages: expected the guide's "styles" and "page" stylesheets, found ${JSON.stringify(found)}`);
  // The tokens first, as the guide loads them.
  return found.sort((a, b) => Number(/\/page-/.test(a)) - Number(/\/page-/.test(b)));
}

export async function prerender(dist: string): Promise<{ files: number; bytes: number }> {
  const files = await wiringSite(siteStylesheets(readFileSync(join(dist, "guide.html"), "utf8")));
  let bytes = 0;
  for (const [path, content] of files) {
    const file = join(dist, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, content);
    bytes += Buffer.byteLength(content);
  }
  const sitemap = join(dist, "sitemap.xml");
  writeFileSync(sitemap, withWiringPages(readFileSync(sitemap, "utf8"), files.keys()));
  return { files: files.size, bytes };
}
