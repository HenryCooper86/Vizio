import { readFile } from "node:fs/promises";
import { test, expect, dragPin } from "./fixtures";
import type { Page } from "@playwright/test";

const tutorial = (page: Page) => page.locator('section[aria-label="Tutorial"]');
const badge = (page: Page) => page.locator(".warn-badge");

async function partId(page: Page, type: string): Promise<string> {
  const prev = await page.locator("[data-part]").count();
  await page.locator(`[data-part-type="${type}"]`).click();
  // The part just added is the newest one: wait for it to appear, then take the last id.
  await expect(page.locator("[data-part]")).toHaveCount(prev + 1);
  const ids = await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part") ?? ""));
  return ids[ids.length - 1];
}

// Scenario 2's steps, shared with scenario 3.
async function doTutorial(page: Page) {
  await page.goto("/");
  await tutorial(page).getByRole("button", { name: "Start" }).click();
  await expect(tutorial(page)).toContainText("Add an Arduino Uno R3 from the parts library.");

  await expect(tutorial(page)).toContainText("Step 1 of 6");
  const uno = await partId(page, "arduino-uno-r3");
  await expect(page.locator(`[data-part="${uno}"]`)).toBeVisible();
  const sensor = await partId(page, "hc-sr04");
  expect(sensor).not.toBe(uno);
  await expect(tutorial(page)).toContainText("Step 3 of 6");
  await expect(page.locator(`[data-part="${sensor}"]`)).toBeVisible();

  await dragPin(page, `${sensor}:vcc`, `${uno}:5v`);
  await expect(page.locator("[data-wire]")).toHaveCount(1);
  await expect(tutorial(page)).toContainText("Step 4 of 6");
  await dragPin(page, `${sensor}:trig`, `${uno}:d9`);
  await expect(page.locator("[data-wire]")).toHaveCount(2);
  await dragPin(page, `${sensor}:echo`, `${uno}:d10`);
  await expect(page.locator("[data-wire]")).toHaveCount(3);
  await expect(tutorial(page)).toContainText("Step 5 of 6");
  await expect(tutorial(page)).toContainText("HC-SR04 ultrasonic sensor still needs: GND.");

  await badge(page).click();
  await expect(page.locator('section[aria-label="Warnings"]')).toContainText(
    "HC-SR04 ultrasonic sensor still needs: GND.",
  );

  await dragPin(page, `${sensor}:gnd`, `${uno}:gnd1`);
  await expect(page.locator("[data-wire]")).toHaveCount(4);
  await expect(badge(page)).toContainText("No problems");
  await expect(page.locator('section[aria-label="Pin table"] tbody tr')).toHaveCount(4);

  await tutorial(page).getByRole("button", { name: "Next" }).click();
  await tutorial(page).getByRole("button", { name: "Finish" }).click();
  await expect(tutorial(page)).toHaveCount(0);
}

test("first visit shows the example and the offer", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await expect(page.locator("[data-wire]").first()).toBeVisible();
  await expect(tutorial(page).getByRole("button", { name: "Start" })).toBeVisible();
  await page.getByRole("button", { name: "Export" }).click();
  await expect(page.locator('[role="menu"][aria-label="Export"] [role="menuitem"]')).toHaveCount(6);
});

test("the tutorial, end to end", async ({ page }) => {
  await doTutorial(page);
});

test("reload keeps the tutorial design and no offer", async ({ page }) => {
  await doTutorial(page);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Design name" })).toHaveValue("My first robot");
  await expect(page.locator("[data-wire]")).toHaveCount(4);
  await expect(tutorial(page)).toHaveCount(0);
});

test("exports download real files", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const download = async (item: string) => {
    await page.getByRole("button", { name: "Export" }).click();
    const [d] = await Promise.all([
      page.waitForEvent("download"),
      page.locator('[role="menu"][aria-label="Export"]').getByRole("menuitem", { name: item }).click(),
    ]);
    return readFile((await d.path())!);
  };

  const json = JSON.parse((await download("Design backup (JSON)")).toString("utf8"));
  expect(json.parts.length).toBeGreaterThan(0);

  const csv = (await download("Parts list (CSV)")).toString("utf8");
  expect(csv.length).toBeGreaterThan(0);
  expect(csv.split(/\r?\n/)[0].length).toBeGreaterThan(0);

  const png = await download("Diagram (PNG)");
  expect([...png.subarray(0, 8)]).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
});

test("share link opens read-only", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const count = await page.locator("[data-part]").count();

  await page.getByRole("button", { name: "Share" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("#d=");
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const shared = await context.newPage();
  await shared.goto(link);
  await expect(shared.getByText("You're viewing a shared design.")).toBeVisible();
  await expect(shared.locator("[data-part]")).toHaveCount(count);
  await expect(shared.locator('section[aria-label="Tutorial"]')).toHaveCount(0);
  await expect(shared.getByRole("button", { name: "Tutorial" })).toBeDisabled();
});

test("Show flow animates the example car's wires", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-wire]").first()).toBeVisible();
  await expect(page.locator("[data-flow]")).toHaveCount(0);
  await page.getByRole("button", { name: "Show flow" }).click();
  await expect(page.getByRole("button", { name: "Show flow" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator('[data-flow="forward"]').first()).toBeAttached();
  await expect(page.locator('[data-flow="backward"]').first()).toBeAttached();
});
