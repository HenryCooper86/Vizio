// The overview at /welcome.html: it loads clean, its car answers to the plug,
// its recordings play, its links reach the editor, it speaks Chinese, and it
// fits a phone.
import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

/** The overview, once its car has arrived: it is fetched after the page's words, and a test that
 *  left the page sooner would cancel that request, which the fixture counts as a failure. */
async function open(page: Page): Promise<void> {
  await page.goto("/welcome.html");
  await expect(page.locator(".car-view")).toBeVisible();
  await page.waitForLoadState("networkidle");
}
const sideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);

test("the overview loads with its heading, its title and the car", async ({ page }) => {
  await open(page);
  await expect(page.getByRole("heading", { level: 1, name: "Wire it wrong here first." })).toBeVisible();
  await expect(page).toHaveTitle("Vizio: wire the robot on screen first");
});

test("left alone, the car shows the mistake and then the right pin, and drives", async ({ page }) => {
  await open(page);
  await expect(page.locator(".car")).toHaveAttribute("data-car", "5v", { timeout: 10_000 });
  await expect(page.locator("[data-badge]")).toContainText("1 problem");
  await expect(page.locator(".car")).toHaveAttribute("data-car", "vin", { timeout: 15_000 });
  await expect(page.locator("[data-badge]")).toHaveText("No problems");
  await expect(page.locator(".car")).toHaveClass(/is-driving/);
});

test("the plug can be dragged: into 5V the checks object, into VIN they don't, and dropped short it hangs loose", async ({ page }) => {
  await open(page);
  const plug = page.locator("[data-plug] .car-plug-end");
  const centre = async (selector: string) => {
    const b = (await page.locator(selector).boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };
  const drag = async (to: { x: number; y: number }) => {
    const b = (await plug.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x, to.y, { steps: 6 });
    await page.mouse.up();
  };
  // A press on a pin's name ends the page's own showing, so the plug stays put.
  await page.getByRole("button", { name: "Plug the battery into VIN" }).click();
  await expect(page.locator("[data-badge]")).toHaveText("No problems");
  await drag(await centre('[data-socket="5v"] rect'));
  await expect(page.locator(".car")).toHaveAttribute("data-car", "5v");
  await expect(page.locator("[data-readout]")).toContainText("Move this wire from 5V to VIN");
  // Let go over the page's own button, the plug stops at the drawing's edge, where it can be picked up again.
  await drag(await centre(".welcome-hero .welcome-btn.solid"));
  await expect(page.locator(".car")).toHaveAttribute("data-car", "loose");
  await expect(page.locator("[data-badge]")).toContainText("to finish");
  await drag(await centre('[data-socket="vin"] rect'));
  await expect(page.locator(".car")).toHaveAttribute("data-car", "vin");
});

test("its button opens the editor", async ({ page }) => {
  await open(page);
  await page.getByRole("main").getByRole("link", { name: "Open the editor" }).first().click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(page.locator(".topbar")).toBeVisible();
  // The editor fetches more of itself after it shows; ending the test now would cancel that.
  await page.waitForLoadState("networkidle");
});

test("a robot opens its own example in the editor", async ({ page }) => {
  await open(page);
  await page.locator('[data-robot="dog"] a').click();
  await expect(page).toHaveURL(/\/app#d=/);
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.locator("[data-part]").filter({ hasText: "knee" }).first()).toBeVisible();
  await page.waitForLoadState("networkidle");
});

test("a recording plays while it is on screen, and the page's one button stops everything", async ({ page }) => {
  await open(page);
  const video = page.locator('[data-clip="run"] video');
  const playing = () => video.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0);
  await video.scrollIntoViewIfNeeded();
  await expect.poll(playing).toBe(true);
  await page.evaluate(() => window.scrollTo(0, 0));
  await expect.poll(playing).toBe(false);
  await video.scrollIntoViewIfNeeded();
  await expect.poll(playing).toBe(true);
  await page.getByRole("button", { name: "Stop the motion" }).click();
  await expect.poll(playing).toBe(false);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && (a as CSSAnimation).animationName && (a as CSSAnimation).animationName !== "guide-progress").length)).toBe(0);
});

test("the four views are wiped in as the page is scrolled, and a name goes to its view", async ({ page }) => {
  await open(page);
  const ways = page.locator("[data-ways]");
  await expect(ways).toHaveAttribute("data-ways", "0");
  await page.getByRole("button", { name: "Breadboard", exact: true }).click();
  await expect(ways).toHaveAttribute("data-ways", "2");
  await page.getByRole("button", { name: "3D bench", exact: true }).click();
  await expect(ways).toHaveAttribute("data-ways", "3");
  await expect(page.locator('[data-view="bench"] img')).toBeInViewport();
});

test("with reduced motion the page is still and the car stands plugged in", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page);
  await expect(page.locator(".car")).toHaveAttribute("data-car", "vin");
  await expect(page.locator("[data-view] figcaption")).toHaveCount(4);
  expect(await page.evaluate(() => document.getAnimations().filter((a) => (a as CSSAnimation).animationName).length)).toBe(0);
});

test("the language button switches the page to Chinese", async ({ page }) => {
  await open(page);
  await page.locator("[data-lang-btn]").click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("接错线，就先错在这里。");
});

test("it fits a phone without scrolling sideways, in Chinese too, and the warning shows with the car", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await open(page);
  await page.getByRole("button", { name: "Plug the battery into 5V" }).click();
  await expect(page.locator("[data-rule]")).toBeVisible();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  await page.locator("[data-lang-btn]").click();
  await page.locator(".welcome-close").scrollIntoViewIfNeeded();
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});
