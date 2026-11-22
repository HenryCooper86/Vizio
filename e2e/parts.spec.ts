// The parts reference at /parts.html: it loads clean, a link to a part opens
// at that part, search narrows the list, a long pin table opens from its
// disclosure, the language and links work, and it fits a phone.
import { test, expect } from "./fixtures";

test("the parts reference loads, with a heading, a title and a part with its glyph and sources", async ({ page }) => {
  await page.goto("/parts.html");
  await expect(page.getByRole("heading", { level: 1, name: "Parts reference" })).toBeVisible();
  await expect(page).toHaveTitle("Parts reference");
  await expect(page.locator("[data-hosting]")).toContainText("does not host or copy them");
  await expect(page.locator("section[data-part]").first().locator("[data-part-icon]")).toBeVisible();
  const links = page.locator("#bme280 ol[data-sources] a");
  await expect(links).toHaveCount(2);
  await expect(links.first()).toHaveAttribute("target", "_blank");
  await expect(links.first()).toHaveAttribute("rel", /noopener/);
});

test("a link to a part opens the page at that part", async ({ page }) => {
  await page.goto("/parts.html#bme280");
  await expect(page.getByRole("heading", { level: 3, name: "BME280 weather sensor" })).toBeInViewport();
});

test("search narrows the list, says when nothing matches, and clears", async ({ page }) => {
  await page.goto("/parts.html");
  const all = await page.locator("section[data-part]").count();
  expect(all).toBeGreaterThan(40);
  await page.getByRole("searchbox").fill("bme280");
  await expect(page.locator("section[data-part]")).toHaveCount(1);
  await expect(page.locator("[data-count]")).toHaveText(`1 of ${all} parts`);
  await page.getByRole("searchbox").fill("zzzz-not-a-part");
  await expect(page.locator("[data-empty]")).toContainText("No parts match");
  await page.getByRole("button", { name: "Show all parts" }).click();
  await expect(page.locator("section[data-part]")).toHaveCount(all);
});

test("a long pin table opens from its disclosure", async ({ page }) => {
  await page.goto("/parts.html#arduino-uno-r3");
  const fold = page.locator("#arduino-uno-r3 details.parts-fold");
  await expect(fold.locator("table")).toBeHidden();
  await fold.getByText(/^Show the \d+ pins$/).click();
  await expect(fold.locator("table")).toBeVisible();
  await expect(fold.locator("tbody tr").first()).toBeVisible();
  // It works from the keyboard too.
  await fold.locator("summary").focus();
  await page.keyboard.press("Enter");
  await expect(fold.locator("table")).toBeHidden();
});

test("the section list marks where the reader is", async ({ page }) => {
  await page.goto("/parts.html");
  const nav = page.getByRole("navigation", { name: "Part categories" });
  await nav.getByRole("link", { name: "Sensors" }).click();
  await expect(page).toHaveURL(/#category-sensors$/);
  await expect(page.getByRole("heading", { level: 2, name: /^Sensors/ })).toBeInViewport();
  await expect(nav.locator('a[aria-current="location"]')).toHaveText("Sensors");
});

test("the language button switches to Chinese and back", async ({ page }) => {
  await page.goto("/parts.html");
  await page.getByRole("button", { name: "中文" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("元件资料库");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page).toHaveTitle("元件资料库");
  await page.getByRole("button", { name: "EN" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Parts reference");
});

test("the links to the guide and to the app work", async ({ page }) => {
  await page.goto("/parts.html");
  await page.locator("[data-sibling]").click();
  await expect(page).toHaveURL(/\/guide\.html$/);
  await expect(page.getByRole("heading", { level: 1, name: "How to use Vizio" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.goto("/parts.html");
  await page.getByRole("link", { name: "Open editor" }).first().click();
  await expect(page).toHaveURL(/127\.0\.0\.1:4173\/app$/);
  await expect(page.locator(".topbar")).toBeVisible();
  await page.waitForLoadState("networkidle");
});

test("every catalog thumbnail decodes in the parts reference", async ({ page }) => {
  await page.goto("/parts.html");
  const previews = page.locator("img.part-thumbnail");
  await expect(previews.first()).toBeVisible();
  await previews.evaluateAll(async (images) => {
    await Promise.all(images.map(async (element) => {
      const image = element as HTMLImageElement;
      image.loading = "eager";
      await image.decode();
    }));
  });
});

test("the guide links to the parts reference, and each part to its entry", async ({ page }) => {
  await page.goto("/guide.html");
  await page.locator("[data-sibling]").click();
  await expect(page).toHaveURL(/\/parts\.html$/);
  // Let the page arrive before leaving it: a script cut off mid-load is a failed request.
  await expect(page.getByRole("heading", { level: 1, name: "Parts reference" })).toBeVisible();
  await page.waitForLoadState("networkidle");
  await page.goto("/guide.html#parts");
  await page.locator('#parts a[data-part-link][href$="#bme280"]').click();
  await expect(page).toHaveURL(/\/parts\.html#bme280$/);
  await expect(page.getByRole("heading", { level: 3, name: "BME280 weather sensor" })).toBeInViewport();
});

test("at phone width the page has no sideways scroll, with a pin table open, in both languages", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/parts.html#arduino-uno-r3");
  await page.locator("#arduino-uno-r3 details.parts-fold summary").click();
  await expect(page.locator("#arduino-uno-r3 table")).toBeVisible();
  // Open every fold: the widest tables must fit too.
  await page.evaluate(() => document.querySelectorAll("details.parts-fold").forEach((d) => ((d as HTMLDetailsElement).open = true)));
  for (const lang of ["中文", "EN"]) {
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `overflow in ${lang}`).toBe(0);
    await page.getByRole("button", { name: lang }).click();
  }
  const nav = page.getByRole("navigation", { name: "Part categories" });
  const sensors = nav.getByRole("link", { name: "Sensors" });
  await expect(sensors).toBeHidden();
  await nav.getByText("On this page").click();
  await sensors.click();
  await expect(page.getByRole("heading", { level: 2, name: /^Sensors/ })).toBeInViewport();
  await expect(sensors).toBeHidden();
});
