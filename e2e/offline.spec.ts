// Working with no connection: once the editor has been opened, it and the
// pages beside it open again offline (the service worker, src/offline/).
// Every other spec runs with service workers blocked (playwright.config.ts).
import { test, expect } from "./fixtures";

test.use({ serviceWorkers: "allow" });

test("the editor and the guide open again with no connection", async ({ page, context }) => {
  await page.goto("/app");
  await expect(page.locator(".topbar")).toBeVisible();
  // The worker has installed, kept its files and taken this page.
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((done) => navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }));
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await page.goto("/guide.html");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await context.setOffline(false);
});

test("the worker keeps only this build's cache", async ({ page }) => {
  await page.goto("/app");
  const names = await page.evaluate(async () => {
    await caches.open("vizio-offline-old-release");
    const registration = await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) await new Promise((done) => navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }));
    // A new worker clears older releases as it takes over: ask this one to run the same step.
    await registration.unregister();
    await navigator.serviceWorker.register("/sw.js");
    await new Promise((done) => setTimeout(done, 1500));
    return (await caches.keys()).filter((name) => name.startsWith("vizio-offline-"));
  });
  expect(names.filter((name) => name !== "vizio-offline-old-release")).toHaveLength(1);
});
