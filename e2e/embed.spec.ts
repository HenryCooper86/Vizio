// The embed view at /embed.html: a share link's design as a read-only picture
// that another page can frame.
import { test, expect } from "./fixtures";

/** The first-visit design's share link, read from the clipboard after Share. */
async function shareLink(page: import("@playwright/test").Page): Promise<string> {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Share", exact: true }).click();
  await expect(page.getByText("Link copied")).toBeVisible();
  return page.evaluate(() => navigator.clipboard.readText());
}

test("the embed view draws a shared design, with its badge and a link to the editor", async ({ page }) => {
  const link = new URL(await shareLink(page));
  await page.goto(`/embed.html${link.hash}`);
  await expect(page.locator("svg.diagram-still")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Obstacle-avoiding car");
  await expect(page.locator("[data-badge]")).toHaveText("No problems");
  await expect(page.locator("svg.diagram-still [data-part]")).toHaveCount(6);
  await expect(page.getByRole("link", { name: "Open in Vizio" })).toHaveAttribute("href", `app${link.hash}`);
  await expect(page.locator("button, input")).toHaveCount(0);
});

test("the code from Export frames the design in another page", async ({ page }) => {
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Export" }).click();
  await page.getByRole("menuitem", { name: "Embed code (HTML)" }).click();
  await expect(page.getByText("Embed code copied.")).toBeVisible();
  const code = await page.evaluate(() => navigator.clipboard.readText());
  expect(code).toMatch(/^<iframe src="http:\/\/127\.0\.0\.1:4173\/embed\.html#d=/);
  // A page of someone else's, with the code pasted into it.
  await page.goto("/THIRD_PARTY_NOTICES.txt");
  await page.setContent(`<h1>My robot build log</h1>${code}`);
  const frame = page.frameLocator("iframe");
  await expect(frame.locator("svg.diagram-still")).toBeVisible();
  await expect(frame.getByRole("link", { name: "Open in Vizio" })).toHaveAttribute("target", "_blank");
});

test("an embed address with no design says so", async ({ page }) => {
  await page.goto("/embed.html");
  await expect(page.getByRole("alert")).toContainText("its address has no design in it");
});
