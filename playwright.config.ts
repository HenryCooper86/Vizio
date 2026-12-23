import { defineConfig, devices } from "@playwright/test";

// The smoke test runs against `vite preview` of dist/, the same files Nginx
// serves. Run `npm run build` first, or use `npm run smoke`.
export default defineConfig({
  testDir: "e2e",
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    viewport: { width: 1280, height: 800 },
    trace: "retain-on-failure",
    // The site's service worker keeps pages for offline use; only e2e/offline.spec.ts lets it run,
    // so no other test is answered from a cache.
    serviceWorkers: "block",
  },
  projects: [
    {
      name: "chromium",
      testMatch: /(smoke|guide|parts|studio|welcome|offline|embed|stage|features|realBoard)\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } },
    },
    {
      name: "zh",
      testMatch: /zh\.spec\.ts/,
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 }, locale: "zh-CN" },
    },
    {
      name: "phone",
      testMatch: /phone\.spec\.ts/,
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 3,
      },
    },
  ],
  webServer: {
    command: "npx vite preview --host 127.0.0.1 --port 4173 --strictPort",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: !process.env.CI,
  },
});
