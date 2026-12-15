// The overview at /welcome.html: it loads clean, its buttons reach the editor
// and the guide, it speaks Chinese, and it fits a phone.
import { test, expect } from "./fixtures";

/** The overview, once its live demonstration has arrived: it is fetched after the page's words, and a
 *  test that left the page sooner would cancel that request, which the fixture counts as a failure. */
async function open(page: import("@playwright/test").Page): Promise<void> {
  await page.goto("/welcome.html");
  await expect(page.locator(".diagram-still")).toBeVisible();
  await page.waitForLoadState("networkidle");
}

test("the overview loads, with a heading, a title and the live diagram", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1, name: "Wire the robot on screen before you wire it on the bench." })).toBeVisible();
  await expect(page).toHaveTitle("Vizio: wire the robot on screen first");
  await expect(page.locator(".diagram-still")).toBeVisible();
  await expect(page.locator("[data-badge]")).toHaveText("No problems");
});

test("a mistake made on the diagram is answered by the checks, and Put it right clears it", async ({ page }) => {
  await open(page);
  await page.getByRole("button", { name: "Put the 9 V battery on the 5V pin" }).click();
  await expect(page.locator("[data-badge]")).toContainText("1 problem");
  await expect(page.locator("[data-readout]")).toContainText("Move this wire from 5V to VIN");
  await expect(page.locator('.diagram-still [data-warning="true"]').first()).toBeVisible();
  await page.getByRole("button", { name: "Put it right" }).click();
  await expect(page.locator("[data-badge]")).toHaveText("No problems");
});

test("its buttons open the editor and the guide", async ({ page }) => {
  await open(page);
  await page.getByRole("main").getByRole("link", { name: "Read the guide" }).first().click();
  await expect(page).toHaveURL(/\/guide\.html$/);
  await expect(page.getByRole("main")).toBeVisible();
  await open(page);
  await page.getByRole("main").getByRole("link", { name: "Open the editor" }).first().click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.locator(".topbar")).toBeVisible();
  // The editor fetches more of itself after it shows; ending the test now would cancel that.
  await page.waitForLoadState("networkidle");
});

test("a section far down arrives when it is scrolled to, and again when it is scrolled back to", async ({ page }) => {
  await open(page);
  const step = page.locator("[data-route] li").first();
  await expect(step).toHaveAttribute("data-reveal", "");
  await step.scrollIntoViewIfNeeded();
  await expect(step).toHaveAttribute("data-reveal", "in");
  await expect.poll(() => step.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect(step).toHaveAttribute("data-reveal", "");
  await step.scrollIntoViewIfNeeded();
  await expect.poll(() => step.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await expect(page.locator("[data-part-link]")).toHaveCount(101);
});

test("with reduced motion the whole page is there without scrolling", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  const step = page.locator("[data-route] li").first();
  expect(await step.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
  await expect(page.locator("[data-reveal]")).toHaveCount(0);
});

test("the language button switches the page to Chinese", async ({ page }) => {
  await open(page);
  await page.locator("[data-lang-btn]").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("先在屏幕上接好线，再到工作台上动手。");
});

test("it fits a phone without scrolling sideways", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});

test("a recording plays when scrolled to and stops when scrolled away", async ({ page }) => {
  await open(page);
  const video = page.locator('[data-case="warnings"] video');
  await video.scrollIntoViewIfNeeded();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
});

test("a case's button opens its example in the editor", async ({ page }) => {
  await open(page);
  await page.locator('[data-case="robot"] a[data-example]').click();
  await expect(page).toHaveURL(/\/app#d=/);
  await expect(page.locator(".topbar")).toBeVisible();
  // The robot arm example: a board, a servo driver, four servos and their supply.
  await expect(page.locator("[data-part]").filter({ hasText: "servo" }).first()).toBeVisible();
});

test("the numbers strip and the cases fit a phone, in Chinese too", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  await expect(page.locator("[data-stat]")).toHaveCount(4);
  await page.locator("[data-lang-btn]").click();
  // A warning's words are the widest thing in the demonstration.
  await page.locator('[data-mistake="ground"]').click();
  await expect(page.locator("[data-readout] [data-rule]")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  await page.locator('[data-case="bench"]').scrollIntoViewIfNeeded();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
});
