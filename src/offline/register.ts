// Asks the browser to keep the editor for use with no connection (the
// service worker at /sw.js, built from sw.template.js). Only in a built site:
// the dev server has no worker file, and its modules must never be kept.
// A browser without service workers, or one that refuses, simply stays online-only.

export function registerOffline(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").catch(() => {
      /* working offline is a convenience: the editor runs the same without it */
    });
  });
}
