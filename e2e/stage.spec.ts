// The view modes in a real browser (rulings R174): the parts library hides
// and comes back, the presentation view shows the diagram alone and steps
// through its parts, a recording of the tab is made and saved, and the
// guide's section list can be put away.

import { test, expect } from "./fixtures";

// Chromium answers its own screen picker with this tab, so a recording can run unattended.
test.use({
  launchOptions: { args: ["--auto-accept-this-tab-capture", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"] },
});

test.beforeEach(async ({ page }) => {
  // The first-visit offer is answered, so its card is not over the workspace.
  await page.addInitScript(() => localStorage.setItem("vizio-maker-v1:tutorial", JSON.stringify({ answer: "dismissed" })));
});

test("the parts library hides to give the diagram the room, and Parts brings it back", async ({ page }) => {
  await page.goto("/");
  const diagram = page.locator("section.diagram");
  const library = page.getByRole("complementary", { name: "Parts library" });
  const wide = (await diagram.boundingBox())!.width;
  await expect(page.locator(".topbar .parts-toggle")).toBeHidden();
  await page.getByRole("button", { name: "Hide the parts library" }).click();
  await expect(library).toBeHidden();
  await expect.poll(async () => (await diagram.boundingBox())!.width).toBe(wide + 264);
  // Remembered across a reload.
  await page.reload();
  await expect(page.getByRole("complementary", { name: "Parts library" })).toBeHidden();
  const parts = page.locator(".topbar .parts-toggle");
  await expect(parts).toBeVisible();
  await parts.click();
  await expect(page.getByRole("searchbox", { name: "Search parts" })).toBeFocused();
  await expect.poll(async () => (await diagram.boundingBox())!.width).toBe(wide);
});

test("the presentation view shows the diagram alone and steps through the parts", async ({ page }) => {
  await page.goto("/");
  const design = await page.getByRole("textbox", { name: "Design name" }).inputValue();
  await page.getByRole("button", { name: "Present" }).click();
  const bar = page.getByRole("toolbar", { name: "Presentation" });
  await expect(bar).toBeVisible();
  await expect(bar).toContainText(design);
  for (const gone of [".topbar", ".library", ".bottom-panel", ".drawing-bar"]) await expect(page.locator(gone)).toBeHidden();
  // The diagram has the whole window.
  const view = page.viewportSize()!;
  await expect.poll(async () => (await page.locator("section.diagram").boundingBox())!.height).toBe(view.height);

  // The first stop is the whole design; the arrow keys go through the parts, each with its card.
  await expect(bar.locator("[data-present-step]")).toHaveText("Whole design");
  await page.keyboard.press("ArrowRight");
  await expect(bar.locator("[data-present-step]")).toContainText("1 / ");
  const first = await bar.locator(".present-step-name").textContent();
  await expect(page.locator(".selection-card .card-title")).toHaveText(first!);
  await page.keyboard.press("ArrowLeft");
  await expect(bar.locator("[data-present-step]")).toHaveText("Whole design");

  // A drag on a part moves nothing: the design is only shown here.
  const part = page.locator("svg[data-canvas] [data-part]").first();
  const before = await part.boundingBox();
  await page.mouse.move(before!.x + before!.width / 2, before!.y + 14);
  await page.mouse.down();
  await page.mouse.move(before!.x + before!.width / 2 + 120, before!.y + 90, { steps: 4 });
  await page.mouse.up();
  await page.keyboard.press("Home");

  // The pointer follows the mouse.
  await bar.getByRole("button", { name: "Pointer" }).click();
  await page.mouse.move(300, 300);
  await expect(page.locator(".present-dot")).toHaveCSS("opacity", "1");

  // The bar fades when the mouse rests and comes back when it moves.
  await page.mouse.move(400, 200);
  await expect(bar).toHaveClass(/is-idle/, { timeout: 8000 });
  await page.mouse.move(420, 220);
  await expect(bar).not.toHaveClass(/is-idle/);

  await page.keyboard.press("Escape");
  await expect(bar).toBeHidden();
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Undo" })).toBeDisabled(); // nothing was changed
});

test("a presentation link opens a shared design straight in the presentation view", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await page.getByRole("button", { name: "Present" }).click();
  const bar = page.getByRole("toolbar", { name: "Presentation" });
  await bar.getByRole("button", { name: "Copy presentation link" }).click();
  await expect(bar).toContainText("Presentation link copied");
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toContain("?present=1#d=");

  const other = await context.newPage();
  await other.goto(link);
  const theirs = other.getByRole("toolbar", { name: "Presentation" });
  await expect(theirs).toBeVisible();
  await expect(other.locator("svg[data-canvas] [data-part]").first()).toBeVisible();
  await theirs.getByRole("button", { name: /End/ }).click();
  // The ordinary shared view, and an address that would open it so again.
  await expect(other.locator(".share-banner")).toBeVisible();
  expect(new URL(other.url()).search).toBe("");
  expect(new URL(other.url()).hash).toMatch(/^#d=/);
});

test("a recording of the tab is made, previewed and saved", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Record", exact: true }).click();
  const setup = page.getByRole("dialog", { name: "Record a video" });
  await expect(setup).toContainText("Nothing is uploaded");
  await setup.getByRole("button", { name: "Start recording" }).click();
  const stop = page.getByRole("button", { name: "Stop recording" });
  await expect(stop).toBeVisible();
  await expect(setup).toBeHidden();
  await expect(stop).toContainText("0:01", { timeout: 5000 });
  await stop.click();
  const done = page.getByRole("dialog", { name: "Your recording" });
  await expect(done).toBeVisible();
  // A real video with a picture in it.
  await expect.poll(() => done.locator("video").evaluate((v: HTMLVideoElement) => v.videoWidth)).toBeGreaterThan(0);
  const [file] = await Promise.all([page.waitForEvent("download"), done.getByRole("button", { name: "Save video" }).click()]);
  expect(file.suggestedFilename()).toMatch(/-recording\.(mp4|webm)$/);
  await done.getByRole("button", { name: "Discard" }).click();
  await expect(done).toBeHidden();
  await expect(page.getByRole("button", { name: "Record", exact: true })).toBeVisible();
});

test("the guide's section list can be put away", async ({ page }) => {
  await page.goto("/guide.html");
  const nav = page.getByRole("navigation", { name: "Guide sections" });
  await expect(nav.getByRole("link", { name: "Present and record" })).toBeVisible();
  await page.getByRole("button", { name: "Hide this list" }).click();
  await expect(nav.getByRole("link")).toHaveCount(0);
  await page.reload();
  await page.getByRole("button", { name: "Show the list of sections" }).click();
  await expect(nav.getByRole("link", { name: "Start here" })).toBeVisible();
});
