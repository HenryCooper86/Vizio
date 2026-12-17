import { test, expect, dragPin, expectReadOnlyBarOneRow, fakeClaude, openShared } from "./fixtures";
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
  await expect(page.getByRole("tabpanel", { name: "引脚表" }).locator("tbody tr")).toHaveCount(4);

  await tutorial(page).getByRole("button", { name: "下一步" }).click();
  await tutorial(page).getByRole("button", { name: "完成" }).click();
  await expect(tutorial(page)).toHaveCount(0);
});

test("pressing EN shows the English top bar and drops the Chinese offer", async ({ page }) => {
  await page.goto("/");
  await expect(tutorial(page)).toContainText("初次使用 Vizio");
  await page.getByRole("banner").getByRole("button", { name: "EN" }).click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page).toHaveTitle("Vizio — Plan your robot's wiring");
  for (const name of ["Undo", "Redo", "Designs", "Share", "Export"]) {
    await expect(page.getByRole("button", { name }).first()).toBeVisible();
  }
  await expect(page.locator('section[aria-label="Tutorial"]')).toContainText("New to Vizio?");
  await expect(page.getByText("初次使用 Vizio")).toHaveCount(0);
});

test("Drive a motor from the list, in Chinese", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await tutorial(page).getByRole("button", { name: "不用了" }).click();
  await page.getByRole("button", { name: "教程" }).click();
  await page.getByRole("dialog", { name: "教程" }).getByRole("button", { name: "驱动电机" }).click();
  await expect(tutorial(page)).toBeVisible();
  await expect(page.getByRole("textbox", { name: "设计名称" })).toHaveValue("电机练习");

  const board = await partId(page, "arduino-uno-r3");
  const battery = await partId(page, "aa-pack-6");
  const driver = await partId(page, "l298n");
  const motor = await partId(page, "tt-gear-motor");
  const wire = async (from: string, to: string, count: number) => {
    await dragPin(page, from, to);
    await expect(page.locator("[data-wire]")).toHaveCount(count);
  };
  await wire(`${battery}:plus`, `${driver}:vs`, 1);
  await wire(`${battery}:minus`, `${driver}:gnd`, 2);
  await wire(`${motor}:m1`, `${driver}:out1`, 3);
  await wire(`${motor}:m2`, `${driver}:out2`, 4);
  await wire(`${driver}:in1`, `${board}:d7`, 5);
  await wire(`${driver}:in2`, `${board}:d8`, 6);
  await wire(`${driver}:in3`, `${board}:d4`, 7);
  await wire(`${driver}:in4`, `${board}:d5`, 8);
  // The ground step rings one of the Uno's ground pins: use that one.
  const ringed = await page
    .locator("[data-tour-pin]")
    .evaluateAll((els) => els.map((e) => e.getAttribute("data-tour-pin") ?? ""));
  const ground = ringed.find((r) => r.startsWith(`${board}:`));
  if (!ground) throw new Error("the ground step rings no Uno pin");
  await wire(`${driver}:gnd`, ground, 9);
  await expect(badge(page)).toContainText("没有问题");

  await tutorial(page).getByRole("button", { name: "下一步" }).click();
  await expect(tutorial(page)).toContainText("完成了");
  await tutorial(page).getByRole("button", { name: "完成" }).click();
  await expect(tutorial(page)).toHaveCount(0);
});

for (const width of [940, 800]) {
  test(`the top bar stays one row at ${width} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    const height = await page.locator(".topbar").evaluate((e) => e.getBoundingClientRect().height);
    expect(height).toBeLessThan(70);
    await expect(page.getByRole("button", { name: "设计" })).toBeVisible();
    await expect(page.getByRole("button", { name: "分享" })).toBeVisible();
  });
}

test("the assistant in Chinese: labels, setup and an answer", async ({ page }) => {
  await fakeClaude(page, "接线没有问题。");
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const btn = page.getByRole("button", { name: "助手" });
  await expect(btn).toBeVisible();
  await btn.click();
  const panel = page.getByRole("region", { name: "助手" });
  await expect(panel).toBeVisible();
  await panel.getByLabel("密钥", { exact: true }).fill("dummy-key-not-real");
  await panel.getByRole("button", { name: "保存" }).click();
  await panel.getByRole("button", { name: "讲解我的设计" }).click();
  await expect(panel).toContainText("接线没有问题。");
  await panel.getByRole("button", { name: "关闭助手" }).click();
  await expect(btn).toBeFocused();
});

test("the top bar stays one row at every width from 760 to 1200 px", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const bar = page.locator(".topbar");
  const oneRow = await bar.evaluate((e) => e.getBoundingClientRect().height);
  expect(oneRow).toBeLessThan(70);
  // Every 20 px, plus each step's edges and 1050 px.
  const widths = new Set([959, 1039, 1050, 1119]);
  for (let w = 760; w <= 1200; w += 20) widths.add(w);
  for (const width of [...widths].sort((a, b) => a - b)) {
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => bar.evaluate((e) => e.getBoundingClientRect().height), { message: `${width} px` }).toBe(oneRow);
  }
});

test("the theme button in Chinese: each press moves to the next choice", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const btn = page.locator("[data-theme-btn]");
  await expect(btn).toHaveAttribute("title", "主题：跟随系统。点按切换为浅色。");
  await page.getByRole("button", { name: "主题：跟随系统" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await page.getByRole("button", { name: "主题：浅色" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "主题：深色" })).toBeFocused();
  await expect(page.getByRole("menu", { name: "主题" })).toHaveCount(0);
});

for (const width of [760, 960, 1119]) {
  test(`the top bar with the theme button stays one row at ${width} px in Chinese`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/");
    await expect(page.locator("[data-part]").first()).toBeVisible();
    const height = await page.locator(".topbar").evaluate((e) => e.getBoundingClientRect().height);
    expect(height).toBeLessThan(70);
    await expect(page.getByRole("button", { name: "主题：跟随系统" })).toBeVisible();
  });
}

for (const width of [760, 860, 960, 1040, 1120, 1200, 1300]) {
  test(`a shared link's top bar stays one row at ${width} px in Chinese`, async ({ page }) => {
    const shared = await openShared(page, "分享");
    await expectReadOnlyBarOneRow(shared, width, "未保存——请保存为你自己的副本来保留它。");
  });
}

test("the bottom panel's tabs and buttons are in Chinese", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const tabs = page.getByRole("tablist", { name: "底部面板" });
  await expect(tabs.getByRole("tab")).toHaveText(["引脚表", "元件清单", "电源预算", "控制台", "3D"]);
  await tabs.getByRole("tab", { name: "控制台" }).click();
  await expect(page.getByRole("region", { name: "控制台" })).toBeVisible();
  await expect(page.getByRole("button", { name: "重新开始" })).toBeVisible();
  await page.getByRole("button", { name: "收起面板" }).click();
  await expect(page.getByRole("button", { name: "展开面板" })).toHaveAttribute("aria-expanded", "false");
});
