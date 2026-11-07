import { test, expect } from "./fixtures";
import type { Page } from "@playwright/test";

const noSideScroll = async (page: Page) => {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  expect(wide, "page scrolls sideways").toBe(false);
};

const dismissOffer = (page: Page) =>
  page.locator('section[aria-label="Tutorial"]').getByRole("button", { name: "No thanks" }).click();

async function addPartFromDrawer(page: Page, type: string) {
  const tile = page.locator(`[data-part-type="${type}"]`);
  await page.getByRole("button", { name: "Parts", exact: true }).click();
  await tile.click();
  // The drawer closes after an add; wait for that before the next step.
  await expect(tile).toBeHidden();
}

// Centre of the pin's circle, in page coordinates.
async function pinCentre(page: Page, pin: string) {
  const box = await page.locator(`[data-pin="${pin}"] circle`).first().boundingBox();
  if (!box) throw new Error(`pin ${pin} has no box`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

// Taps a pin and waits for the expected outcome: the first tap of a wire shows
// the hint naming that pin, the second tap adds a wire. An ambiguous tap only
// zooms in and shows a note, so re-read the pin centre and tap again.
async function tapPin(page: Page, pin: string, step: "first" | "second", label = "") {
  const zoomed = page.locator(".wire-hint").getByText("Zoomed in — tap the pin you want.");
  const wires = page.locator("[data-wire]");
  const wiresBefore = await wires.count();
  const done = async () => {
    if (step === "second") return (await wires.count()) > wiresBefore;
    const texts = await page.locator(".wire-hint").allTextContents();
    return texts.some((t) => t.includes(`· ${label} — tap the other pin`));
  };
  const viewport = () => page.locator("[data-viewport]").getAttribute("transform");
  // The zoom note stays until the next tap, so a zoom is told by the view changing.
  for (let i = 0; i < 4; i++) {
    const before = await viewport();
    const c = await pinCentre(page, pin);
    await page.touchscreen.tap(c.x, c.y);
    await expect
      .poll(async () => (await done()) || ((await viewport()) !== before && (await zoomed.isVisible())), {
        timeout: 5000,
      })
      .toBe(true);
    if (await done()) return;
  }
  throw new Error(`could not pick ${pin} on the ${step} tap: still ambiguous after 4 tries`);
}

async function setUpUnoAndSensor(page: Page) {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await dismissOffer(page);
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Designs" }).click();
  await page.getByRole("button", { name: "New design" }).click();
  await addPartFromDrawer(page, "arduino-uno-r3");
  await expect(page.locator("[data-part]")).toHaveCount(1);
  await addPartFromDrawer(page, "hc-sr04");
  await expect(page.locator("[data-part]")).toHaveCount(2);
  const ids = await page.locator("[data-part]").evaluateAll((els) => els.map((e) => e.getAttribute("data-part") ?? ""));
  return ids;
}

test("phone: the example fits with no sideways scroll", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  await noSideScroll(page);

  await page.getByRole("button", { name: "Parts", exact: true }).click();
  await expect(page.locator('[data-part-type="arduino-uno-r3"]')).toBeVisible();
  await noSideScroll(page);
  await page.getByRole("button", { name: "Close parts" }).click();
  await expect(page.locator('[data-part-type="arduino-uno-r3"]')).toBeHidden();

  await dismissOffer(page);
  await page.locator("[data-part]").first().tap();
  await expect(page.locator(".selection-card")).toBeVisible();
  await noSideScroll(page);

  await page.getByRole("button", { name: "More" }).click();
  await expect(page.getByRole("menuitem", { name: "Share" })).toBeVisible();
  await noSideScroll(page);
});

test("phone: tap one pin then another makes a wire", async ({ page }) => {
  const [uno, sensor] = await setUpUnoAndSensor(page);
  await tapPin(page, `${sensor}:vcc`, "first", "VCC");
  await expect(page.locator(".wire-hint")).toContainText("tap the other pin");
  await tapPin(page, `${uno}:5v`, "second");
  await expect(page.locator("[data-wire]")).toHaveCount(1);
  const card = page.locator(".selection-card");
  await expect(card).toContainText("VCC");
  await expect(card).toContainText("5V");
});

test("phone: the pin table is a list", async ({ page }) => {
  const [uno, sensor] = await setUpUnoAndSensor(page);
  await tapPin(page, `${sensor}:vcc`, "first", "VCC");
  await tapPin(page, `${uno}:5v`, "second");
  await expect(page.locator("[data-wire]")).toHaveCount(1);
  await page.getByRole("tab", { name: "Pin table" }).tap();
  await expect(page.locator("ul.pin-list li")).toHaveCount(1);
});

test("phone: a share link opens read-only", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/");
  await expect(page.locator("[data-part]").first()).toBeVisible();
  const count = await page.locator("[data-part]").count();
  await page.getByRole("button", { name: "More" }).click();
  await page.getByRole("menuitem", { name: "Share" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("#d=");
  const link = await page.evaluate(() => navigator.clipboard.readText());

  const shared = await context.newPage();
  await shared.goto(link);
  await expect(shared.getByText("You're viewing a shared design.")).toBeVisible();
  await expect(shared.locator("[data-part]")).toHaveCount(count);
  await noSideScroll(shared);
});
