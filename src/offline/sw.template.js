// Vizio's service worker: the editor keeps working with no connection.
// The build (vite.config.ts, src/offline/precache.ts) fills in the two
// placeholders below and emits this file as /sw.js.
//
// What it keeps: the editor's own code, styles, typefaces and part pictures
// (PRECACHE), fetched when the worker installs, and the site's four pages.
// The large optional files (the MicroPython and MuJoCo engines, the robots'
// meshes, the overview's recordings) are kept the first time they are used.
// A page is always asked of the network first, so a new release shows as soon
// as there is a connection; the copy kept here is only for when there is none.
// Nothing but this site's own GET requests is touched: a request to an
// assistant provider or to Vizio Lab never passes through here.

const VERSION = "__VERSION__";
const PRECACHE = __PRECACHE__;
const PREFIX = "vizio-offline-";
const CACHE = PREFIX + VERSION;
const PAGES = ["/", "/app", "/guide.html", "/parts.html"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await cache.addAll(PRECACHE);
      // A page that cannot be fetched now is kept the next time it is opened.
      await Promise.all(
        PAGES.map(async (url) => {
          try {
            const response = await fetch(url, { cache: "no-cache" });
            if (response.ok && !response.redirected) await cache.put(url, response);
          } catch {
            /* offline during install: the page is kept on its next visit */
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name)));
      await self.clients.claim();
    })(),
  );
});

// The server answers with "Vary: Origin", and a page's module request carries an Origin the
// worker's own fetch at install did not: the kept copy is the same file either way.
const ANY = { ignoreVary: true };

const keep = async (key, response) => {
  if (response.status === 200 && !response.redirected) {
    const cache = await caches.open(CACHE);
    await cache.put(key, response.clone());
  }
  return response;
};

/** A page: the network's copy, or the kept one when there is no connection. */
async function page(request, url) {
  try {
    return await keep(url.pathname, await fetch(request));
  } catch (error) {
    const cache = await caches.open(CACHE);
    const kept = await cache.match(url.pathname, ANY);
    if (kept) return kept;
    throw error;
  }
}

/** A hashed file under /assets/ never changes: the kept copy, or the network's, kept from then on. */
async function asset(request) {
  const cache = await caches.open(CACHE);
  return (await cache.match(request, ANY)) ?? keep(request, await fetch(request));
}

/** Anything else of the site's (icons, the manifest): fresh when it can be, kept when it can't. */
async function fresh(request) {
  try {
    return await keep(request, await fetch(request));
  } catch (error) {
    const cache = await caches.open(CACHE);
    const kept = await cache.match(request, ANY);
    if (kept) return kept;
    throw error;
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  // A ranged request (a recording being played) gets a partial answer, which cannot be kept.
  if (request.method !== "GET" || request.headers.has("range")) return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (request.mode === "navigate") event.respondWith(page(request, url));
  else if (url.pathname.startsWith("/assets/")) event.respondWith(asset(request));
  else event.respondWith(fresh(request));
});
