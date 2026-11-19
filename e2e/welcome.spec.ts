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
  await expect(page.getByRole("main")).toBeVisible();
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

test("a recording plays when scrolled to and stops when scrolled away", async ({ page }) => {
  await page.goto("/welcome.html");
  const video = page.locator('[data-case="warnings"] video');
  await video.scrollIntoViewIfNeeded();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
});

test("a case's button opens its example in the editor", async ({ page }) => {
  await page.goto("/welcome.html");
  await page.locator('[data-case="robot"] a[data-example]').click();
  await expect(page).toHaveURL(/\/app#d=/);
  await expect(page.locator(".topbar")).toBeVisible();
  // The robot arm example: a board, a servo driver, four servos and their supply.
  await expect(page.locator("[data-part]").filter({ hasText: "servo" }).first()).toBeVisible();
});

test("the numbers strip and the cases fit a phone, in Chinese too", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/welcome.html");
  await expect(page.locator("[data-stat]")).toHaveCount(4);
  await page.locator("[data-lang-btn]").click();
  await page.locator('[data-case="bench"]').scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
