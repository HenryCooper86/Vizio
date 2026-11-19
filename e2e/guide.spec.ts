// The user guide at /guide.html: it loads clean, its section list takes the
// reader to a section, its language and theme buttons work (and are the app's
// own stored choices), it fits a phone, and "Open editor" reaches the app.
import { test, expect } from "./fixtures";

test("the guide loads, and a section link takes the reader to its section", async ({ page }) => {
  await page.goto("/guide.html");
  await expect(page.getByRole("heading", { level: 1, name: "How to use Vizio" })).toBeVisible();
  await expect(page).toHaveTitle("How to use Vizio");
  const nav = page.getByRole("navigation", { name: "Guide sections" });
  await nav.getByRole("link", { name: "Keyboard shortcuts" }).click();
  await expect(page).toHaveURL(/#keyboard$/);
  const heading = page.getByRole("heading", { level: 2, name: "Keyboard shortcuts" });
  await expect(heading).toBeInViewport();
  // The list marks where the reader is.
  await expect(nav.locator('a[aria-current="location"]')).toHaveText("Keyboard shortcuts");
  // Every part is listed, with its glyph.
  await expect(page.locator("#parts [data-part-type] [data-part-icon]").first()).toBeVisible();
  await expect(page.locator("[data-example]").first()).toBeAttached();
});

test("a link to a section opens the guide at that section", async ({ page }) => {
  await page.goto("/guide.html#save-share-export");
  await expect(page.getByRole("heading", { level: 2, name: "Save, share and export" })).toBeInViewport();
});

test("the language button switches the guide to Chinese and back, and the app follows", async ({ page }) => {
  await page.goto("/guide.html");
  await page.getByRole("button", { name: "中文" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("如何使用 Vizio");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page).toHaveTitle("Vizio 使用指南");
  expect(await page.evaluate(() => localStorage.getItem("vizio-maker-v1:lang"))).toBe("zh");
  await page.getByRole("button", { name: "EN" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("How to use Vizio");
  expect(await page.evaluate(() => localStorage.getItem("vizio-maker-v1:lang"))).toBe("en");
});

test("the theme button sets dark, and the page wears the dark tokens", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/guide.html");
  const theme = page.locator("[data-theme-btn]");
  await theme.click(); // Match system -> Light
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await theme.click(); // Light -> Dark
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => localStorage.getItem("vizio-maker-v1:theme"))).toBe("dark");
  const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(bg).toBe("rgb(19, 26, 58)"); // --panel in the dark theme
  // A reload keeps it from the first paint.
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});

test("at phone width the guide has no sideways scroll and the section list folds", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/guide.html");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.locator("[data-example]").first()).toBeAttached();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBe(0);
  const nav = page.getByRole("navigation", { name: "Guide sections" });
  const parts = nav.getByRole("link", { name: "Parts", exact: true });
  await expect(parts).toBeHidden();
  await nav.getByText("On this page").click();
  await parts.click();
  await expect(page.getByRole("heading", { level: 2, name: "Parts" })).toBeInViewport();
  await expect(parts).toBeHidden(); // the fold closes behind the reader
  for (const lang of ["中文", "EN"]) {
    await page.getByRole("button", { name: lang }).click();
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(wide, `overflow after ${lang}`).toBe(0);
  }
});

test('"Open editor" reaches the app', async ({ page }) => {
  await page.goto("/guide.html");
  await page.getByRole("link", { name: "Open editor" }).first().click();
  await expect(page).toHaveURL(/127\.0\.0\.1:4173\/app$/);
  await expect(page.locator(".topbar")).toBeVisible();
});
