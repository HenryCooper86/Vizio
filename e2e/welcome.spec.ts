// The overview at /welcome.html: it loads clean, its buttons reach the editor
// and the guide, it speaks Chinese, and it fits a phone.
import { test, expect } from "./fixtures";

test("the overview loads, with a heading, a title and the screenshot", async ({ page }) => {
  await page.goto("/welcome.html");
  await expect(page.getByRole("heading", { level: 1, name: "Wire the robot on screen before you wire it on the bench." })).toBeVisible();
  await expect(page).toHaveTitle("Vizio: wire the robot on screen first");
  const shot = page.locator(".welcome-shot img");
  await expect(shot).toBeVisible();
  expect(await shot.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
});

test("its buttons open the editor and the guide", async ({ page }) => {
  await page.goto("/welcome.html");
  await page.getByRole("main").getByRole("link", { name: "Read the guide" }).first().click();
  await expect(page).toHaveURL(/\/guide\.html$/);
  await page.goto("/welcome.html");
  await page.getByRole("main").getByRole("link", { name: "Open the editor" }).first().click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.locator(".topbar")).toBeVisible();
});

test("a section arrives when scrolled to, and again after scrolling away and back", async ({ page }) => {
  await page.goto("/welcome.html");
  const step = page.locator("[data-route] li").first();
  await step.scrollIntoViewIfNeeded();
  await expect(step).toHaveAttribute("data-reveal", "in");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(step).toHaveAttribute("data-reveal", "");
  await step.scrollIntoViewIfNeeded();
  await expect(step).toHaveAttribute("data-reveal", "in");
});

test("the language button switches the page to Chinese", async ({ page }) => {
  await page.goto("/welcome.html");
  await page.locator("[data-lang-btn]").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("先在屏幕上接好线，再到工作台上动手。");
});

test("it fits a phone without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/welcome.html");
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
