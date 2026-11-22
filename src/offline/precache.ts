// What the service worker fetches when it installs, worked out from the
// build's own list of files: the editor's code, styles, typefaces and part
// pictures. The large optional files are left to be kept on first use (the
// engines' .wasm, the robots' meshes, the overview's recordings), so
// installing costs a few megabytes, not the seventy the whole site weighs.
// Used by the build (vite.config.ts); nothing here runs in the page.

import { createHash } from "node:crypto";

/** Extensions fetched at install. woff2 only: every browser with service workers reads it. */
const KEPT = /\.(js|css|woff2|webp)$/;

/** Files from /public the editor shows: its icons and manifest. */
export const PUBLIC_FILES = ["/favicon.svg", "/favicon.ico", "/manifest.json", "/icon-192.png"];

/** The build's files to fetch at install, as site paths, sorted so the list is the same for the same build. */
export function precacheList(fileNames: Iterable<string>): string[] {
  const assets = [...fileNames].filter((name) => name.startsWith("assets/") && KEPT.test(name)).map((name) => `/${name}`);
  return [...new Set([...assets, ...PUBLIC_FILES])].sort();
}

/** A name for this build's cache: it changes whenever the list or the worker's own code does. */
export function precacheVersion(template: string, list: string[]): string {
  return createHash("sha256").update(template).update(list.join("\n")).digest("hex").slice(0, 12);
}

/** The worker's source with its placeholders filled in. */
export function workerSource(template: string, fileNames: Iterable<string>): string {
  const list = precacheList(fileNames);
  for (const mark of ["__VERSION__", "__PRECACHE__"]) {
    if (template.split(mark).length !== 2) throw new Error(`the worker template must hold ${mark} exactly once`);
  }
  return template.replace('"__VERSION__"', JSON.stringify(precacheVersion(template, list))).replace("__PRECACHE__", JSON.stringify(list));
}
