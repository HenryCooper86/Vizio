// Every file the wiring guides add to a build (R181), as path → content, and
// the sitemap with their addresses. The build's prerender step writes them all;
// the dev server asks for one at a time.

import { encodeShare } from "../share/share";
import type { Lang } from "../i18n/lang";
import { indexPath, pairPath, SITE, wiringOf, wiringPairs, type WiringPair } from "./pairs";
import { renderIndexPage, renderPairPage, WIRING_CSS, WIRING_CSS_PATH } from "./pages";

const LANGS: Lang[] = ["en", "zh"];
const css = () => WIRING_CSS.trimStart();

async function pairPage(pair: WiringPair, lang: Lang, stylesheets: string[], all: WiringPair[]): Promise<{ html: string; complete: boolean } | null> {
  const result = wiringOf(pair.part, pair.board, lang);
  if (!result) return null;
  // The editor opens it: /app#d=… on the site, which the dev server answers with the editor too.
  const share = await encodeShare(result.plan.design, "/app");
  return { html: renderPairPage(result, lang, { stylesheets, share }, all), complete: result.plan.complete };
}

/**
 * File path → content for every wiring page in both languages, and their
 * stylesheet. `site` is the site's own stylesheets, which the pages link first.
 */
export async function wiringSite(site: string[]): Promise<Map<string, string>> {
  const stylesheets = [...site, WIRING_CSS_PATH];
  const out = new Map<string, string>([[WIRING_CSS_PATH, css()]]);
  const all = wiringPairs();
  for (const lang of LANGS) {
    const partial = new Set<string>();
    for (const pair of all) {
      const page = await pairPage(pair, lang, stylesheets, all);
      if (!page) continue;
      if (!page.complete) partial.add(pair.slug);
      out.set(pairPath(pair.slug, lang), page.html);
    }
    out.set(`${indexPath(lang)}index.html`, renderIndexPage(all, partial, lang, { stylesheets }));
  }
  return out;
}

/**
 * One file of the wiring guides by the address a browser asks for, as a server
 * with `try_files $uri $uri.html $uri/` would answer it; null when there is
 * none. The dev server's way in, so a page can be read without a build.
 */
export async function wiringFile(url: string, site: string[]): Promise<{ type: "text/html" | "text/css"; body: string } | null> {
  const path = url.split(/[?#]/)[0];
  if (path === WIRING_CSS_PATH) return { type: "text/css", body: css() };
  const stylesheets = [...site, WIRING_CSS_PATH];
  const all = wiringPairs();
  for (const lang of LANGS) {
    const index = indexPath(lang);
    if (path === index || path === index.slice(0, -1) || path === `${index}index.html`) {
      const partial = new Set<string>();
      for (const pair of all) if (wiringOf(pair.part, pair.board, lang)?.plan.complete === false) partial.add(pair.slug);
      return { type: "text/html", body: renderIndexPage(all, partial, lang, { stylesheets }) };
    }
    const pair = all.find((p) => pairPath(p.slug, lang) === path || pairPath(p.slug, lang) === `${path}.html`);
    if (pair) {
      const page = await pairPage(pair, lang, stylesheets, all);
      return page && { type: "text/html", body: page.html };
    }
  }
  return null;
}

/** The addresses the sitemap lists: each page's, the index as its folder. */
export const sitemapPaths = (files: Iterable<string>): string[] => [...files].filter((f) => f.endsWith(".html")).map((f) => f.replace(/\/index\.html$/, "/"));

/** The sitemap with the wiring pages' addresses added before its end. */
export function withWiringPages(sitemap: string, files: Iterable<string>): string {
  const end = sitemap.lastIndexOf("</urlset>");
  if (end < 0) throw new Error("the sitemap has no </urlset>");
  const urls = sitemapPaths(files).map((path) => `  <url><loc>${SITE}${path}</loc></url>`).join("\n");
  return `${sitemap.slice(0, end).trimEnd()}\n${urls}\n${sitemap.slice(end)}`;
}
