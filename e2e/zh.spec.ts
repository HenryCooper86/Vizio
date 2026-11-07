import { test, expect, dragPin } from "./fixtures";
import type { Page } from "@playwright/test";

// The browser opens with locale zh-CN, so the app starts in Chinese.
const tutorial = (page: Page) => page.locator('section[aria-label="教程"]');
const badge = (page: Page) => page.locator(".warn-badge");
const SENSOR = "HC-SR04 ultrasonic sensor";

async function partId(page: Page, type: string): Promise<string> {
  const prev = await page.locator("[data-part]").count();
  await page.locator(`[data-part-type="${type}"]`).click();
  await expect(page.locator("[data-part]")).toHaveCount(prev + 1);
  const ids = await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part") ?? ""));
  return ids[ids.length - 1];
}

test("opens in Chinese with the offer in Chinese", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
  await expect(page).toHaveTitle("Vizio — 规划机器人接线");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await expect(tutorial(page)).toContainText("初次使用 Vizio？大约 2 分钟，完成你的第一次接线。");
  await expect(tutorial(page).getByRole("button", { name: "开始" })).toBeVisible();
});

test("the tutorial, end to end, in Chinese", async ({ page }) => {
  await page.goto("/");
  await tutorial(page).getByRole("button", { name: "开始" }).click();
  await expect(tutorial(page)).toContainText("第 1 步，共 6 步");
  const uno = await partId(page, "arduino-uno-r3");
  await expect(page.locator(`[data-part="${uno}"]`)).toBeVisible();
  const sensor = await partId(page, "hc-sr04");
  await expect(tutorial(page)).toContainText("第 3 步，共 6 步");

  await dragPin(page, `${sensor}:vcc`, `${uno}:5v`);
  await expect(page.locator("[data-wire]")).toHaveCount(1);
  await expect(tutorial(page)).toContainText("第 4 步，共 6 步");
  await dragPin(page, `${sensor}:trig`, `${uno}:d9`);
  await dragPin(page, `${sensor}:echo`, `${uno}:d10`);
  await expect(page.locator("[data-wire]")).toHaveCount(3);
  await expect(tutorial(page)).toContainText("第 5 步，共 6 步");
  await expect(tutorial(page)).toContainText(`${SENSOR} 还需要连接：GND。`);

  await badge(page).click();
  await expect(page.locator('section[aria-label="警告"]')).toContainText(`${SENSOR} 还需要连接：GND。`);

  await dragPin(page, `${sensor}:gnd`, `${uno}:gnd1`);
  await expect(page.locator("[data-wire]")).toHaveCount(4);
  await expect(badge(page)).toContainText("没有问题");
  await expect(page.locator('section[aria-label="引脚表"] tbody tr')).toHaveCount(4);

  await tutorial(page).getByRole("button", { name: "下一步" }).click();
  await tutorial(page).getByRole("button", { name: "完成" }).click();
  await expect(tutorial(page)).toHaveCount(0);
});

test("pressing EN shows the English top bar and drops the Chinese offer", async ({ page }) => {
  await page.goto("/");
  await expect(tutorial(page)).toContainText("初次使用 Vizio");
  await page.getByRole("group", { name: "Language / 语言" }).getByRole("button", { name: "EN" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Vizio — Plan your robot's wiring");
  for (const name of ["Undo", "Redo", "Designs", "Share", "Export"]) {
    await expect(page.getByRole("button", { name }).first()).toBeVisible();
  }
  await expect(page.locator('section[aria-label="Tutorial"]')).toContainText("New to Vizio?");
  await expect(page.getByText("初次使用 Vizio")).toHaveCount(0);
});
